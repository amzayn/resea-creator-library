const $ = id => document.getElementById(id);
const allPosts = creators.flatMap(c => c.posts.map(p => ({...p, creator: c.name})));
const platforms = new Set(allPosts.map(p => p.platform));
const pageSize = 24;
let tab = 'creators';
let page = 0;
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
for (const [label, n] of [['Creators', creators.length], ['Linked posts', allPosts.length], ['Platforms', platforms.size]]) {
  const card = el('div', undefined, 'stat');
  card.append(el('span', label), el('strong', number(n)));
  $('stats').append(card);
}
$('creator').add(new Option('All creators', ''));
for (const c of creators) $('creator').add(new Option(c.name, c.name));
function switchTab(next, name = '') {
  tab = next;
  page = 0;
  $('search').value = '';
  $('creator').value = name;
  $('platform').value = '';
  render();
}
function creatorRow(c) {
  const row = el('div', undefined, 'row');
  const identity = el('div', undefined, 'identity');
  const avatar = el('span', c.name.charAt(0).toUpperCase(), 'avatar');
  avatar.setAttribute('aria-hidden', 'true');
  identity.append(avatar, el('span', c.name));
  const profiles = el('div', undefined, 'links');
  Object.entries(c.profiles).forEach(([name, url]) => profiles.append(link(name, url)));
  const browse = el('button', number(c.posts.length) + ' posts', 'link');
  browse.setAttribute('aria-label', 'Browse posts by ' + c.name);
  browse.onclick = () => switchTab('posts', c.name);
  row.append(identity, profiles, browse);
  return row;
}
function postRow(p) {
  const row = el('div', undefined, 'row');
  row.append(el('div', p.hook || 'No caption hook available', 'hook'), el('div', p.creator), link('Open on ' + p.platform + ' ↗', p.url));
  return row;
}
function render() {
  const posts = tab === 'posts';
  const query = $('search').value.trim().toLowerCase();
  const platform = $('platform').value;
  const creator = $('creator').value;
  const items = posts
    ? allPosts.filter(p => (!creator || p.creator === creator) && (!platform || p.platform === platform) && (p.creator + ' ' + p.hook).toLowerCase().includes(query))
    : creators.filter(c => (!platform || platform in c.profiles || c.posts.some(p => p.platform === platform)) && c.name.toLowerCase().includes(query));
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  page = Math.min(page, totalPages - 1);
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  $('creator').hidden = !posts;
  $('search').placeholder = posts ? 'Search hooks or creators' : 'Search creators';
  $('search').setAttribute('aria-label', $('search').placeholder);
  $('title').textContent = posts ? 'Posts & hooks' : 'Creator directory';
  $('subtitle').textContent = posts ? (creator || 'All posts') : 'All creators';
  $('note').textContent = posts ? 'Hooks show the opening text of published captions, in the creator’s original language. Open the post to watch the video or see the original media.' : 'Select a creator’s post count to browse their posts and caption hooks.';
  $('result').textContent = number(items.length) + (posts ? ' linked posts' : ' creators');
  const list = $('list');
  list.replaceChildren();
  list.classList.toggle('posts', posts);
  const head = el('div', undefined, 'head');
  (posts ? ['Caption hook', 'Creator', 'Original post'] : ['Creator', 'Profiles', 'Library']).forEach(t => head.append(el('span', t)));
  list.append(head);
  for (const item of items.slice(page * pageSize, (page + 1) * pageSize)) list.append(posts ? postRow(item) : creatorRow(item));
  if (!items.length) list.append(el('div', 'No matches. Try another search or filter.', 'empty'));
  $('position').textContent = 'Page ' + (page + 1) + ' of ' + totalPages;
  $('prev').disabled = page === 0;
  $('next').disabled = page + 1 >= totalPages;
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => switchTab(b.dataset.tab);
for (const id of ['creator', 'platform', 'search']) $(id).addEventListener('input', () => { page = 0; render(); });
$('prev').onclick = () => { if (page) page--; render(); };
$('next').onclick = () => { page++; render(); };
render();
