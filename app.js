function publicLink(value, platform, profile = false) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  const domain = url.hostname.replace(/^www\./, '');
  const paths = {
    Instagram: {host: 'instagram.com', profile: /^\/[\w.]+$/i, post: /^\/(?:[\w.]+\/)?(?:reels?|p|tv)\/[\w-]+$/i},
    TikTok: {host: 'tiktok.com', profile: /^\/@[\w.-]+$/i, post: /^\/@[\w.-]+\/(?:video|photo)\/\d+$/i},
    YouTube: {host: 'youtube.com', profile: /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)$/i, post: /^\/(?:shorts|live)\/[\w-]{11}$/i},
  };
  const rules = Object.hasOwn(paths, platform) && paths[platform];
  if (!rules || url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  const path = url.pathname.replace(/\/+$/, '');
  if (!profile && platform === 'YouTube' && domain === 'youtu.be' && /^\/[\w-]{11}$/.test(path)) {
    return 'https://www.youtube.com/watch?v=' + path.slice(1);
  }
  if (domain !== rules.host) return null;
  if (!profile && platform === 'YouTube' && path === '/watch') {
    const id = url.searchParams.get('v');
    return /^[\w-]{11}$/.test(id || '') ? 'https://www.youtube.com/watch?v=' + id : null;
  }
  if (!(profile ? rules.profile : rules.post).test(path)) return null;
  return 'https://www.' + domain + path;
}
function postKey(platform, url) {
  const link = new URL(url);
  const id = link.searchParams.get('v') || link.pathname.split('/').filter(Boolean).at(-1);
  return platform + '/' + id;
}
function profileKey(platform, url) {
  const path = new URL(url).pathname;
  // YouTube's channel IDs are case-sensitive. Handles on these platforms are not.
  return platform + (platform === 'YouTube' && path.startsWith('/channel/') ? path : path.toLowerCase());
}
function mergeLibrary(sources) {
  const merged = [];
  const seenPosts = new Set();
  for (const item of sources) {
    if (!item || typeof item.name !== 'string') continue;
    const name = item.name.trim();
    if (!name || name.length > 160) continue;
    const profiles = {};
    for (const [platform, raw] of Object.entries(item.profiles || {})) {
      const url = publicLink(raw, platform, true);
      if (url) profiles[platform] = url;
    }
    if (!Object.keys(profiles).length && !(Array.isArray(item.posts) && item.posts.some(p => p && publicLink(p.url, p.platform)))) continue;
    const matches = merged.filter(c => c.names.has(name.toLowerCase()) || Object.entries(profiles).some(([p, u]) => c.profileKeys.has(profileKey(p, u))));
    let creator = matches[0];
    if (!creator) {
      creator = {name, profiles: {}, posts: [], names: new Set(), profileKeys: new Set()};
      merged.push(creator);
    }
    for (const alias of matches.slice(1)) {
      Object.assign(creator.profiles, alias.profiles);
      for (const key of alias.profileKeys) creator.profileKeys.add(key);
      for (const n of alias.names) creator.names.add(n);
      creator.posts.push(...alias.posts);
      merged.splice(merged.indexOf(alias), 1);
    }
    creator.names.add(name.toLowerCase());
    Object.assign(creator.profiles, profiles);
    for (const [p, u] of Object.entries(profiles)) creator.profileKeys.add(profileKey(p, u));
    if (!Array.isArray(item.posts)) continue;
    for (const post of item.posts) {
      if (!post || typeof post.platform !== 'string') continue;
      const url = publicLink(post.url, post.platform);
      if (!url) continue;
      const key = postKey(post.platform, url);
      if (seenPosts.has(key)) continue;
      seenPosts.add(key);
      creator.posts.push({platform: post.platform, url, hook: typeof post.hook === 'string' ? post.hook.trim().slice(0, 300) : ''});
    }
  }
  return merged;
}
async function startLibrary() {
  let tracked = [];
  if (/^https?:$/.test(location.protocol)) {
    try {
      const response = await fetch('./tracked-creators.json', {cache: 'no-cache', signal: AbortSignal.timeout(4000)});
      if (response.ok) {
        const result = await response.json();
        if (Array.isArray(result)) tracked = result;
      }
    } catch { /* The bundled catalog is available offline. */ }
  }
  const library = mergeLibrary([...creators, ...tracked]);
  showLibrary(library);
}
function showLibrary(library) {
  const $ = id => document.getElementById(id);
  const allPosts = library.flatMap(c => c.posts.map(p => ({...p, creator: c.name})));
  const platforms = new Set(allPosts.map(p => p.platform));
  const pageSize = 24;
  const sortOptions = {
    creators: [['name', 'Name A–Z'], ['count', 'Most linked posts']],
    posts: [['creator', 'Creator A–Z'], ['platform', 'Platform A–Z'], ['hook', 'Caption hook A–Z']],
    top: [],
  };
  // Top 20 lists come from top-posts.js. Every link is re-checked here, and the tab is hidden if the file is missing.
  const topData = typeof topPosts === 'undefined' || !topPosts ? null : topPosts;
  const topLists = {};
  for (const key of ['all', 'Instagram', 'TikTok', 'YouTube']) {
    topLists[key] = (topData && Array.isArray(topData[key]) ? topData[key] : []).map(p => {
      const url = p && publicLink(p.url, p.platform);
      if (!url || !Number.isFinite(p.views) || p.views < 0) return null;
      const text = v => typeof v === 'string' ? v.trim().slice(0, 300) : '';
      return {
        platform: p.platform, url, creator: String(p.creator || '').slice(0, 160), hook: text(p.hook), caption: text(p.caption),
        profile: publicLink(p.profile, p.platform, true), cover: /^covers\/[0-9a-f]{10}\.jpg$/.test(p.cover || '') ? p.cover : '', views: p.views,
      };
    }).filter(Boolean).slice(0, 20);
  }
  const hasTop = topLists.all.length > 0;
  const topAsOf = topData && typeof topData.asOf === 'string' ? topData.asOf.slice(0, 60) : '';
  document.querySelector('[data-tab=top]').hidden = !hasTop;
  const collator = new Intl.Collator('en', {numeric: true, sensitivity: 'base'});
  let tab;
  let page;
  const number = n => n.toLocaleString('en-US');

  function el(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }
  function link(text, url) {
    const node = el('a', text);
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  }
  for (const [label, n] of [['Creators', library.length], ['Linked posts', allPosts.length], ['Platforms', platforms.size]]) {
    const card = el('div', undefined, 'stat');
    card.append(el('span', label), el('strong', number(n)));
    $('stats').append(card);
  }
  $('creator').add(new Option('All creators', ''));
  for (const c of library) $('creator').add(new Option(c.name, c.name));

  function selectValue(id, value) {
    const select = $(id);
    select.value = value ?? '';
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }
  function readView(params) {
    const requestedTab = params.get('tab');
    tab = requestedTab === 'posts' || (requestedTab === 'top' && hasTop) ? requestedTab : 'creators';
    const posts = tab === 'posts';
    $('search-field').hidden = tab === 'top';
    $('sort-field').hidden = tab === 'top';
    const requestedPage = Number(params.get('page'));
    page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage - 1 : 0;
    $('search').value = params.get('q') || '';
    $('creator-field').hidden = !posts;
    $('hooks-field').hidden = !posts;
    $('has-hook').checked = posts && params.get('hooks') === '1';
    selectValue('creator', posts ? params.get('creator') : '');
    selectValue('platform', params.get('platform'));
    $('sort').replaceChildren(...sortOptions[tab].map(([value, text]) => new Option(text, value)));
    selectValue('sort', params.get('sort'));
    render();
  }
  function saveView(push = false) {
    const params = new URLSearchParams();
    if (tab !== 'creators') params.set('tab', tab);
    if ($('search').value.trim()) params.set('q', $('search').value.trim());
    if ($('platform').value) params.set('platform', $('platform').value);
    if ($('creator').value) params.set('creator', $('creator').value);
    if ($('has-hook').checked) params.set('hooks', '1');
    if ($('sort').selectedIndex > 0) params.set('sort', $('sort').value);
    if (page > 0) params.set('page', page + 1);
    const url = new URL(location.href);
    url.hash = params.toString();
    if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](null, '', url);
  }
  function switchTab(next, creator = '', platform = '') {
    readView(new URLSearchParams({tab: next, creator, platform}));
    saveView(true);
  }
  function matchesPlatform(p) {
    return !$('platform').value || p.platform === $('platform').value;
  }
  function creatorRow(c) {
    const row = el('div', undefined, 'row');
    const identity = el('div', undefined, 'identity');
    const avatar = el('span', c.name.charAt(0).toUpperCase(), 'avatar');
    avatar.setAttribute('aria-hidden', 'true');
    identity.append(avatar, el('span', c.name));
    const profiles = el('div', undefined, 'links');
    const platform = $('platform').value;
    for (const [name, url] of Object.entries(c.profiles)) {
      if (!platform || platform === name) profiles.append(link(name, url));
    }
    if (!profiles.childElementCount) profiles.append(el('span', 'Profile unavailable', 'platform'));
    const count = c.posts.filter(matchesPlatform).length;
    const browse = el('button', number(count) + (count === 1 ? ' post' : ' posts'), 'link');
    browse.setAttribute('aria-label', 'Browse posts by ' + c.name);
    browse.disabled = count === 0;
    browse.onclick = () => switchTab('posts', c.name, platform);
    row.append(identity, profiles, browse);
    return row;
  }
  function postRow(p) {
    const row = el('div', undefined, 'row');
    row.append(el('div', p.hook || 'No caption hook available', 'hook'), el('div', p.creator), link('Open on ' + p.platform, p.url));
    return row;
  }
  function markTab() {
    for (const b of document.querySelectorAll('[data-tab]')) {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
  }
  function renderTop() {
    const platform = $('platform').value;
    const items = topLists[platform || 'all'] || [];
    markTab();
    $('clear').hidden = !platform;
    $('title').textContent = 'Top 20 posts';
    $('subtitle').textContent = platform ? 'Most viewed on ' + platform : 'Most viewed across all platforms';
    $('note').textContent = 'Ranked by public view count at collection' + (topAsOf ? ' (' + topAsOf + ')' : '') + '. Platforms abbreviate large counts, so the biggest figures are approximate. Open a post to see its original media.';
    $('result').textContent = number(items.length) + (items.length === 1 ? ' post' : ' posts');
    const list = $('list');
    list.replaceChildren();
    list.classList.remove('posts');
    list.classList.add('ranked');
    const head = el('div', undefined, 'head');
    ['Rank / cover', 'Creator', 'Account link', 'Views'].forEach(t => head.append(el('span', t)));
    list.append(head);
    items.forEach((p, i) => {
      const row = el('div', undefined, 'row');
      const lead = el('div', undefined, 'lead');
      const cover = link('', p.url);
      cover.className = 'cover';
      cover.setAttribute('aria-label', 'Open this ' + p.platform + ' post by ' + p.creator);
      if (p.cover) {
        const img = el('img');
        img.src = p.cover;
        img.alt = '';
        img.width = 140;
        img.height = 188;
        img.addEventListener('error', () => { img.remove(); cover.textContent = 'View post ↗'; });
        cover.append(img);
      } else cover.textContent = 'View post ↗';
      lead.append(el('span', String(i + 1).padStart(2, '0'), 'rank'), cover);
      const info = el('div', undefined, 'info');
      info.append(el('div', p.creator, 'name'), el('div', p.caption || p.hook || 'No caption available', 'caption'));
      const links = el('div', undefined, 'account');
      links.append(p.profile ? link(p.platform + ' ↗', p.profile) : el('span', p.platform), link('Open post ↗', p.url));
      links.lastChild.className = 'sub';
      row.append(lead, info, links, el('div', number(p.views), 'views'));
      list.append(row);
    });
    if (!items.length) list.append(el('div', 'No ranked posts for this platform.', 'empty'));
    document.querySelector('.pager').hidden = true;
  }
  function render() {
    if (tab === 'top') { renderTop(); return; }
    document.querySelector('.pager').hidden = false;
    const posts = tab === 'posts';
    const query = $('search').value.trim().toLowerCase();
    const platform = $('platform').value;
    const creator = $('creator').value;
    const sort = $('sort').value;
    const items = posts
      ? allPosts.filter(p => (!creator || p.creator === creator) && matchesPlatform(p) && (!$('has-hook').checked || p.hook) && (p.creator + ' ' + p.hook + ' ' + p.url).toLowerCase().includes(query))
      : library.filter(c => (!platform || platform in c.profiles || c.posts.some(matchesPlatform)) && (c.name + ' ' + Object.values(c.profiles).join(' ')).toLowerCase().includes(query));
    if (posts) {
      items.sort((a, b) => {
        if (sort === 'hook' && Boolean(a.hook) !== Boolean(b.hook)) return a.hook ? -1 : 1;
        return collator.compare(a[sort], b[sort]) || collator.compare(a.creator, b.creator);
      });
    } else if (sort === 'count') {
      const counts = new Map(items.map(c => [c.name, c.posts.filter(matchesPlatform).length]));
      items.sort((a, b) => counts.get(b.name) - counts.get(a.name) || collator.compare(a.name, b.name));
    } else items.sort((a, b) => collator.compare(a.name, b.name));
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    page = Math.min(page, totalPages - 1);
    markTab();
    $('clear').hidden = !(query || creator || platform || $('has-hook').checked || $('sort').selectedIndex > 0);
    $('search').placeholder = posts ? 'Caption, creator or link' : 'Creator or handle';
    $('title').textContent = posts ? 'Posts & hooks' : 'Creator directory';
    $('subtitle').textContent = posts ? (creator || 'All posts') : 'All creators';
    $('note').textContent = posts ? 'Hooks show the opening text of available captions in the creator’s original language. Open a post to see its original media.' : 'Select a post count to browse that creator’s posts and caption hooks.';
    $('result').textContent = number(items.length) + (posts ? (items.length === 1 ? ' linked post' : ' linked posts') : (items.length === 1 ? ' creator' : ' creators'));
    const list = $('list');
    list.replaceChildren();
    list.classList.remove('ranked');
    list.classList.toggle('posts', posts);
    const head = el('div', undefined, 'head');
    (posts ? ['Caption hook', 'Creator', 'Original post'] : ['Creator', 'Profiles', 'Library']).forEach(t => head.append(el('span', t)));
    list.append(head);
    for (const item of items.slice(page * pageSize, (page + 1) * pageSize)) list.append(posts ? postRow(item) : creatorRow(item));
    if (!items.length) list.append(el('div', 'No matches. Try another search or reset the filters.', 'empty'));
    $('position').textContent = items.length ? 'Page ' + (page + 1) + ' of ' + totalPages : '0 results';
    $('prev').disabled = page === 0;
    $('next').disabled = page + 1 >= totalPages;
  }
  for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => switchTab(b.dataset.tab);
  for (const id of ['creator', 'platform', 'search', 'sort', 'has-hook']) {
    $(id).addEventListener('input', () => { page = 0; render(); saveView(); });
  }
  $('clear').onclick = () => switchTab(tab);
  function turnPage(delta) {
    page = Math.max(0, page + delta);
    render();
    saveView(true);
    $('subtitle').scrollIntoView({block: 'start'});
  }
  $('prev').onclick = () => turnPage(-1);
  $('next').onclick = () => turnPage(1);
  function restore() { readView(new URLSearchParams(location.hash.slice(1))); }
  window.addEventListener('hashchange', restore);
  restore();
}
startLibrary();
