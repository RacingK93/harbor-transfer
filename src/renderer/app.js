const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const paths = {
  star: '<path d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L2.9 9.6l6.3-.9L12 3Z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  panels: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M3 9h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  shield: '<path d="m12 3 8 3v6c0 4-5 8-8 9-3-1-8-5-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
  server: '<rect x="4" y="3" width="16" height="7" rx="2"/><rect x="4" y="14" width="16" height="7" rx="2"/><path d="M8 6.5h.01M8 17.5h.01M12 6.5h5M12 17.5h5"/>',
  monitor: '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5M8 21h8"/>',
  cloud: '<path d="M7 18h11a4 4 0 0 0 .5-8A6.5 6.5 0 0 0 6 8a5 5 0 0 0 1 10Z"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3V7Z"/>',
  'folder-open': '<path d="M3 18V6h7l2 2h8v3M3 19l3-8h16l-3 8H3Z"/>',
  'folder-plus': '<path d="M3 19V5h7l2 2h9v12H3ZM12 10v6M9 13h6"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 13 2M5 16a8 8 0 0 0 13 2"/>',
  'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>', 'arrow-left': '<path d="M19 12H5m6-6-6 6 6 6"/>',
  'arrow-up': '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  home: '<path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/>',
  unplug: '<path d="m3 3 18 18M8 3v5m8-5v5M6 8h12v4a6 6 0 0 1-10 4M12 18v4"/>',
  plug: '<path d="M8 3v5m8-5v5M6 8h12v4a6 6 0 0 1-12 0V8Zm6 10v4"/>',
  transfer: '<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>', file: '<path d="M14 3H5v18h14V8l-5-5Zm0 0v6h5"/>',
  code: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4M14 5l-4 14"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m21 16-6-6L3 21"/>',
  archive: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M10 3v3h4v3h-4v3h4v5h-4v-5"/>',
  rename: '<path d="m15 4 5 5-11 11H4v-5L15 4Zm-2 2 5 5"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  check: '<path d="m5 12 4 4L19 6"/>', inbox: '<path d="M4 4h16l2 13v4H2v-4L4 4Zm-2 12h6l2 3h4l2-3h6"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>'
};
const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.file}</svg>`;
$$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const model = { sites: [], connection: null, connecting: false, jobs: [], logs: [], active: 'local', editing: null, bookmarks: [] };
const panels = Object.fromEntries(['local', 'remote'].map(side => [side, { path: '', parent: '', entries: [], selected: new Set(), hidden: false, sort: 'name', ascending: true, request: 0, anchor: null }]));
async function api(name, ...args) {
  const result = await window.harbor[name](...args);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
function toast(message, type = 'info') {
  const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = message;
  $('#toasts').append(el); setTimeout(() => el.remove(), 5500);
}
const run = fn => Promise.resolve().then(fn).catch(e => toast(e.message, 'error'));
function size(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB']; let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${i ? n.toFixed(n >= 10 ? 1 : 2) : n} ${units[i]}`;
}
const date = value => value ? new Intl.DateTimeFormat('zh-CN', { year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(value).replaceAll('/', '-') : '—';
function fileIcon(entry) {
  if (entry.isDirectory) return icon('folder', 'folder-icon');
  const ext = entry.name.split('.').pop().toLowerCase();
  if (['js', 'ts', 'json', 'py', 'html', 'css', 'xml', 'yml', 'yaml', 'sh', 'vue', 'c', 'cpp', 'java'].includes(ext)) return icon('code', 'code-icon');
  if (['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'ico'].includes(ext)) return icon('image', 'image-icon');
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext)) return icon('archive', 'archive-icon');
  return icon('file');
}
function filtered(side) {
  const p = panels[side], term = $(`#${side}-filter`).value.toLowerCase();
  return p.entries.filter(e => (p.hidden || !e.name.startsWith('.')) && e.name.toLowerCase().includes(term)).sort((a, b) => {
    const dirs = Number(b.isDirectory) - Number(a.isDirectory);
    const v = p.sort === 'name' ? a.name.localeCompare(b.name, 'zh-CN', { numeric: true }) : (a[p.sort] || 0) - (b[p.sort] || 0);
    return dirs || (p.ascending ? v : -v);
  });
}
function selectionFooter(side) {
  const p = panels[side], entries = p.entries.filter(e => p.selected.has(e.path));
  $(`#${side}-selected`).textContent = entries.length ? `已选择 ${entries.length} 项 · ${size(entries.filter(e => !e.isDirectory).reduce((n, e) => n + e.size, 0))}` : '未选择文件';
}
function renderFiles(side) {
  const p = panels[side], root = $(`#${side}-list`);
  if (side === 'remote' && !model.connection) {
    root.innerHTML = `<div class="empty-state"><div class="empty-icon">${icon('cloud')}</div><strong>你的远程空间，近在眼前</strong><p>连接服务器后，在这里浏览和管理文件<br>支持 SFTP、FTP 及 FTPS 协议</p><button class="button subtle" id="empty-connect">${icon('plus')}连接服务器</button></div>`;
    $('#empty-connect').onclick = () => openSite(); return;
  }
  const entries = filtered(side);
  const table = document.createElement('table'); table.className = 'file-table';
  table.innerHTML = `<thead><tr><th data-sort="name">文件名 ${p.sort === 'name' ? (p.ascending ? '↑' : '↓') : ''}</th><th data-sort="size">大小 ${p.sort === 'size' ? (p.ascending ? '↑' : '↓') : ''}</th><th data-sort="modified">修改时间 ${p.sort === 'modified' ? (p.ascending ? '↑' : '↓') : ''}</th></tr></thead><tbody></tbody>`;
  const tbody = table.querySelector('tbody');
  if (p.path !== p.parent) {
    const parent = document.createElement('tr'); parent.className = 'parent-row';
    parent.innerHTML = `<td><div class="file-name">${icon('folder', 'folder-icon')}<span>..</span></div></td><td>—</td><td>上一级目录</td>`;
    parent.ondblclick = () => run(() => load(side, p.parent)); tbody.append(parent);
  }
  for (const entry of entries) {
    const row = document.createElement('tr'); row.dataset.path = entry.path; row.draggable = !entry.isLink;
    if (p.selected.has(entry.path)) row.classList.add('selected');
    row.innerHTML = `<td title="${escapeHtml(entry.name)}"><div class="file-name">${fileIcon(entry)}<span>${escapeHtml(entry.name)}${entry.isLink ? ' ↗' : ''}</span></div></td><td>${entry.isDirectory ? '—' : size(entry.size)}</td><td>${date(entry.modified)}</td>`;
    row.onclick = event => {
      model.active = side;
      $(`#${side}-panel`).focus({ preventScroll: true });
      if (event.shiftKey && p.anchor && entries.some(e => e.path === p.anchor)) {
        const a = entries.findIndex(e => e.path === p.anchor), b = entries.indexOf(entry);
        if (!event.ctrlKey) p.selected.clear();
        entries.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(e => p.selected.add(e.path));
      } else if (event.ctrlKey || event.metaKey) { p.selected.has(entry.path) ? p.selected.delete(entry.path) : p.selected.add(entry.path); p.anchor = entry.path; }
      else { p.selected = new Set([entry.path]); p.anchor = entry.path; }
      root.querySelectorAll('tr[data-path]').forEach(tr => tr.classList.toggle('selected', p.selected.has(tr.dataset.path)));
      selectionFooter(side);
    };
    row.ondblclick = () => entry.isLink ? toast('符号链接暂不支持打开或传输') : entry.isDirectory ? run(() => load(side, entry.path)) : run(() => transfer(side, [entry]));
    row.oncontextmenu = event => {
      event.preventDefault(); model.active = side;
      if (!p.selected.has(entry.path)) { p.selected = new Set([entry.path]); renderFiles(side); }
      contextMenu(event, side, entry);
    };
    row.ondragstart = event => {
      if (!p.selected.has(entry.path)) { p.selected = new Set([entry.path]); selectionFooter(side); }
      event.dataTransfer.setData('application/x-harbor', JSON.stringify({ side, entries: selected(side) }));
      event.dataTransfer.effectAllowed = 'copy';
    };
    tbody.append(row);
  }
  root.replaceChildren(table);
  if (!entries.length) {
    const empty = document.createElement('div'); empty.className = 'loading'; empty.textContent = p.entries.length ? '没有匹配的文件' : '这个文件夹还是空的'; root.append(empty);
  }
  root.querySelectorAll('[data-sort]').forEach(th => { th.onclick = () => { if (p.sort === th.dataset.sort) p.ascending = !p.ascending; else { p.sort = th.dataset.sort; p.ascending = true; } renderFiles(side); }; });
  $(`#${side}-count`).textContent = `${entries.filter(e => e.isDirectory).length} 个文件夹，${entries.filter(e => !e.isDirectory).length} 个文件`;
  selectionFooter(side);
}
async function load(side, directory = panels[side].path) {
  if (side === 'remote' && !model.connection) { renderFiles(side); return; }
  const p = panels[side], request = ++p.request;
  $(`#${side}-refresh`).classList.add('spin');
  try {
    const data = await api(side === 'local' ? 'listLocal' : 'listRemote', directory);
    if (request !== p.request || (side === 'remote' && !model.connection)) return;
    if (data.path !== p.path) { p.selected.clear(); $(`#${side}-filter`).value = ''; }
    p.path = data.path; p.parent = data.parent; p.entries = data.entries;
    p.selected = new Set([...p.selected].filter(file => p.entries.some(e => e.path === file)));
    $(`#${side}-path`).value = data.path; renderFiles(side);
    if (side === 'remote') renderBookmarks();
  } finally { if (request === p.request) $(`#${side}-refresh`).classList.remove('spin'); }
}
const selected = side => panels[side].entries.filter(e => panels[side].selected.has(e.path));
function renderSites() {
  const term = $('#site-search').value.toLowerCase();
  const sites = model.sites.filter(s => `${s.name} ${s.host}`.toLowerCase().includes(term));
  $('#sites').innerHTML = sites.length ? sites.map(s => `<button class="site-item" data-id="${escapeHtml(s.id)}" title="点击连接；右键编辑"><span class="site-dot">${icon('server')}</span><span class="site-copy"><strong>${escapeHtml(s.name)}</strong><small>${escapeHtml(s.protocol.toUpperCase())} · ${escapeHtml(s.host)}</small></span><span class="site-edit" data-edit="${escapeHtml(s.id)}">⋯</span></button>`).join('') : `<div class="site-empty">${term ? '没有匹配的站点' : '还没有保存的站点<br>添加一个，随时快速连接'}${term ? '' : '<br><button id="sidebar-create">+ 添加站点</button>'}</div>`;
  $('#sidebar-create')?.addEventListener('click', () => openSite());
  $$('.site-item').forEach(el => {
    const s = model.sites.find(s => s.id === el.dataset.id);
    el.onclick = event => { if (event.target.closest('[data-edit]') || !s.hasPassword && !s.keyPath) openSite(s); else run(() => connect(s)); };
    el.oncontextmenu = event => { event.preventDefault(); openSite(s); };
  });
}
function renderConnection() {
  const c = model.connection;
  $('#connection-status').classList.toggle('connected', Boolean(c));
  $('#connection-status').innerHTML = `<i></i>${model.connecting ? '正在连接…' : c ? '安全连接已建立' : '尚未连接'}`;
  if (c?.protocol === 'ftp') $('#connection-status').innerHTML = '<i></i>FTP 已连接（未加密）';
  $('#connection-name').textContent = c ? c.name : model.connecting ? '正在建立连接…' : '连接到你的服务器';
  $('#connection-detail').textContent = c ? `${c.username}@${c.host}:${c.port}` : '选择已保存的站点，或新建一个连接开始传输';
  $('#connection-protocol').textContent = c ? c.protocol.toUpperCase() : 'SFTP / FTP';
  $('#disconnect').hidden = !c && !model.connecting;
  $('#quick-connect').hidden = Boolean(c) || model.connecting;
  $('#remote-subtitle').textContent = c ? c.host : '等待连接';
  $('#status-dot').classList.toggle('connected', Boolean(c));
  $('#status-text').textContent = model.connecting ? '正在连接服务器…' : c ? `${c.protocol.toUpperCase()} · ${c.host}` : '准备就绪';
  $('#new-connection').disabled = model.connecting;
  $('#upload').disabled = !c; $('#download').disabled = !c;
  for (const id of ['remote-mkdir', 'remote-refresh', 'remote-home', 'remote-up', 'remote-go']) $(`#${id}`).disabled = !c;
  if (!c) {
    panels.remote.request++; panels.remote.entries = []; panels.remote.selected.clear(); panels.remote.path = '';
    $('#remote-path').value = ''; $('#remote-count').textContent = '未连接'; $('#remote-selected').textContent = '安全连接，从这里开始'; renderFiles('remote');
  }
  renderBookmarks();
}
let bookmarkEditing = null;
function renderBookmarks() {
  const c = model.connection, current = model.bookmarks.find(b => b.path === panels.remote.path);
  $('#bookmarks-bar').hidden = !c;
  $('#bookmark-current').disabled = !c || !panels.remote.path;
  $('#bookmark-current').setAttribute('aria-pressed', Boolean(c && current));
  const label = current ? '编辑当前目录收藏' : '收藏当前目录';
  $('#bookmark-current').title = label; $('#bookmark-current').setAttribute('aria-label', label);
  $('#bookmark-shortcuts').replaceChildren();
  for (const bookmark of model.bookmarks) {
    const button = document.createElement('button'); button.className = 'bookmark-chip';
    button.textContent = bookmark.name; button.title = bookmark.path; button.dataset.id = bookmark.id;
    button.classList.toggle('current', bookmark.path === panels.remote.path);
    if (bookmark.path === panels.remote.path) button.setAttribute('aria-current', 'location');
    button.onclick = () => run(() => load('remote', bookmark.path));
    button.oncontextmenu = event => { event.preventDefault(); openBookmark(bookmark.path, bookmark); };
    $('#bookmark-shortcuts').append(button);
  }
  if (!model.bookmarks.length) {
    const hint = document.createElement('button'); hint.className = 'bookmark-hint'; hint.textContent = '点击路径旁的 ☆ 收藏常用目录';
    hint.onclick = () => openBookmark(); $('#bookmark-shortcuts').append(hint);
  }
  $('#bookmarks-server').textContent = c ? `${c.username}@${c.host}:${c.port} · ${c.protocol.toUpperCase()}` : '';
  const list = $('#bookmarks-list'); list.replaceChildren();
  for (const bookmark of model.bookmarks) {
    const row = document.createElement('div'); row.className = 'bookmark-row';
    const visit = document.createElement('button'); visit.className = 'bookmark-visit';
    visit.innerHTML = `${icon('folder', 'folder-icon')}<span><strong>${escapeHtml(bookmark.name)}</strong><small>${escapeHtml(bookmark.path)}</small></span>`;
    visit.title = `打开 ${bookmark.path}`;
    visit.onclick = () => { $('#bookmarks-dialog').close(); run(() => load('remote', bookmark.path)); };
    const edit = document.createElement('button'); edit.className = 'icon-button'; edit.title = `编辑 ${bookmark.name}`; edit.setAttribute('aria-label', edit.title); edit.innerHTML = icon('rename');
    edit.onclick = () => openBookmark(bookmark.path, bookmark);
    const remove = document.createElement('button'); remove.className = 'icon-button danger-text'; remove.title = `移除 ${bookmark.name}`; remove.setAttribute('aria-label', remove.title); remove.innerHTML = icon('x');
    remove.onclick = () => run(() => deleteBookmark(bookmark.id, c.bookmarkScope));
    row.append(visit, edit, remove); list.append(row);
  }
  if (!model.bookmarks.length) { const empty = document.createElement('div'); empty.className = 'loading'; empty.textContent = '还没有收藏，添加常用目录后即可快速访问。'; list.append(empty); }
}
function openBookmark(directory = panels.remote.path, bookmark = model.bookmarks.find(b => b.path === directory)) {
  if (!model.connection || !directory) return toast('请先连接服务器并打开一个目录');
  bookmarkEditing = { id: bookmark?.id, scope: model.connection.bookmarkScope };
  $('#bookmark-title').textContent = bookmark ? '编辑目录收藏' : '收藏远程目录';
  $('#bookmark-name').value = bookmark?.name || directory.split('/').filter(Boolean).pop() || '根目录';
  $('#bookmark-path').value = bookmark?.path || directory;
  $('#bookmark-delete').hidden = !bookmark; $('#bookmark-error').textContent = '';
  $('#bookmark-dialog').showModal(); $('#bookmark-name').select();
}
function applyBookmarks(scope, bookmarks) {
  if (model.connection?.bookmarkScope !== scope) return;
  model.bookmarks = bookmarks; renderBookmarks();
}
async function deleteBookmark(id, scope) {
  const bookmarks = await api('deleteBookmark', scope, id);
  applyBookmarks(scope, bookmarks); toast('已移除收藏，服务器目录不受影响', 'success');
}
$('#bookmark-current').onclick = () => openBookmark();
$('#manage-bookmarks').onclick = () => { renderBookmarks(); $('#bookmarks-dialog').showModal(); };
$('#bookmark-add').onclick = () => openBookmark();
$('#bookmark-form').onsubmit = event => {
  event.preventDefault();
  run(async () => {
    if (!bookmarkEditing) return;
    const editing = { ...bookmarkEditing }; $('#bookmark-save').disabled = true; $('#bookmark-delete').disabled = true;
    $('#bookmark-error').textContent = '';
    try {
      const bookmarks = await api('saveBookmark', editing.scope, { id: editing.id, name: $('#bookmark-name').value, path: $('#bookmark-path').value });
      applyBookmarks(editing.scope, bookmarks); $('#bookmark-dialog').close(); toast('目录收藏已保存', 'success');
    } catch (e) { $('#bookmark-error').textContent = e.message; }
    finally { $('#bookmark-save').disabled = false; $('#bookmark-delete').disabled = false; }
  });
};
$('#bookmark-delete').onclick = () => run(async () => {
  if (!bookmarkEditing?.id) return;
  await deleteBookmark(bookmarkEditing.id, bookmarkEditing.scope); $('#bookmark-dialog').close();
});
function updateProtocol() {
  const protocol = $('#site-form').elements.protocol.value;
  $$('.sftp-only').forEach(el => { el.hidden = protocol !== 'sftp'; });
  $('#ftp-warning').hidden = protocol !== 'ftp';
}
function openSite(site = null) {
  if (model.connecting) return toast('正在连接，请稍候');
  const form = $('#site-form'); form.reset(); model.editing = site?.id || null;
  if (site) for (const key of ['name', 'protocol', 'port', 'host', 'username', 'keyPath', 'remotePath']) if (site[key] != null) form.elements[key].value = site[key];
  form.elements.rememberPassword.checked = Boolean(site?.rememberPassword);
  form.elements.password.placeholder = site?.hasPassword ? '已保存密码；留空继续使用' : '输入登录密码';
  $('#site-dialog-title').textContent = site ? '编辑连接' : '新建连接';
  $('#delete-site').hidden = !site; $('#site-error').textContent = ''; updateProtocol(); $('#site-dialog').showModal();
}
function siteData() {
  const form = $('#site-form'), data = Object.fromEntries(new FormData(form));
  data.port = Number(data.port); data.rememberPassword = form.elements.rememberPassword.checked;
  if (model.editing) { data.id = model.editing; if (!data.password) delete data.password; if (!data.passphrase) delete data.passphrase; }
  if (data.protocol !== 'sftp') { data.keyPath = ''; data.passphrase = ''; }
  delete data.saveSite; return data;
}
async function connect(site) {
  const connection = await api('connect', site);
  model.connection = connection; model.bookmarks = connection.bookmarks || []; renderConnection(); await load('remote', connection.home); toast('服务器已连接', 'success');
}
$('#site-form').onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const button = $('#connect-submit'); button.disabled = true; $('#site-error').textContent = '';
    try {
      const data = siteData();
      if ($('#site-form').elements.saveSite.checked) {
        const saved = await api('saveSite', data); data.id = saved.id; model.sites = saved.sites; model.editing = saved.id; renderSites();
      }
      $('#site-dialog').close(); await connect(data);
    } catch (e) { $('#site-error').textContent = e.message; toast(e.message, 'error'); }
    finally { button.disabled = false; }
  });
};
$('#save-only').onclick = () => run(async () => {
  if (!$('#site-form').reportValidity()) return;
  try { const saved = await api('saveSite', siteData()); model.sites = saved.sites; renderSites(); $('#site-dialog').close(); toast('站点已保存', 'success'); }
  catch (e) { $('#site-error').textContent = e.message; }
});
$('#delete-site').onclick = () => run(async () => {
  const accepted = await action({ title: '删除站点', description: '仅移除此电脑保存的站点配置，不会删除服务器上的文件。', input: false });
  if (accepted === null) return;
  model.sites = await api('deleteSite', model.editing); renderSites(); $('#site-dialog').close();
});
$('#site-form').elements.protocol.onchange = () => { $('#site-form').elements.port.value = $('#site-form').elements.protocol.value === 'sftp' ? 22 : 21; updateProtocol(); };
$('#choose-key').onclick = () => run(async () => { const key = await api('chooseKey'); if (key) $('#site-form').elements.keyPath.value = key; });
let actionResolve = null;
function action({ title, description, value = '', input = true, conflict = false }) {
  if ($('#action-dialog').open) return Promise.resolve(null);
  $('#action-title').textContent = title; $('#action-description').textContent = description;
  $('#action-value').value = value; $('#action-value').hidden = !input;
  $('#conflict-label').hidden = !conflict; $('#conflict').value = 'skip';
  $('#action-dialog').showModal(); if (input) $('#action-value').select();
  return new Promise(resolve => { actionResolve = resolve; });
}
$('#action-form').onsubmit = event => {
  event.preventDefault(); const resolve = actionResolve; actionResolve = null;
  resolve?.({ value: $('#action-value').value, conflict: $('#conflict').value }); $('#action-dialog').close();
};
$('#action-dialog').addEventListener('close', () => { actionResolve?.(null); actionResolve = null; });
$$('.close-dialog').forEach(el => { el.onclick = () => el.closest('dialog').close(); });
async function transfer(side, entries = selected(side)) {
  if (!model.connection) throw new Error('请先连接服务器');
  if (!entries.length) throw new Error('请选择要传输的文件或文件夹');
  if (entries.some(e => e.isLink)) throw new Error('暂不支持传输符号链接，请选择原始文件');
  const destination = panels[side === 'local' ? 'remote' : 'local'].path;
  if (!destination) throw new Error('请先打开目标目录');
  const options = await action({ title: side === 'local' ? '上传到服务器' : '下载到本地', description: `传输 ${entries.length} 个项目到：${destination}。文件夹将递归传输，符号链接会跳过。`, input: false, conflict: true });
  if (!options) return;
  await api('enqueue', { direction: side === 'local' ? 'upload' : 'download', entries, destination, conflict: options.conflict });
  showTab('queue'); toast(`已添加 ${entries.length} 个传输任务`, 'success');
}
async function mkdir(side) {
  if (side === 'remote' && !model.connection) throw new Error('请先连接服务器');
  const result = await action({ title: '新建文件夹', description: `位置：${panels[side].path}`, value: '新建文件夹' });
  if (!result) return;
  await api('mkdir', side, panels[side].path, result.value); await load(side);
}
async function rename(side, entry = selected(side)[0]) {
  if (!entry) throw new Error('请选择一个文件');
  const result = await action({ title: '重命名', description: '请输入新的文件或文件夹名称。', value: entry.name });
  if (!result) return;
    await api('rename', side, entry.path, result.value); await load(side);
}
async function remove(side) { if (!selected(side).length) return; if (await api('remove', side, selected(side))) await load(side); }
function contextMenu(event, side, entry) {
  const menu = $('#context-menu');
  const items = [
    { text: side === 'local' ? '上传到服务器' : '下载到本地', icon: side === 'local' ? 'arrow-right' : 'arrow-left', fn: () => transfer(side) },
    ...(side === 'remote' && entry.isDirectory && !entry.isLink ? [{ text: '收藏此目录', icon: 'star', fn: () => openBookmark(entry.path) }] : []),
    { text: '重命名', icon: 'rename', fn: () => rename(side, entry) },
    { text: '复制路径', icon: 'copy', fn: () => navigator.clipboard.writeText(entry.path) },
    { text: '新建文件夹', icon: 'folder-plus', fn: () => mkdir(side) },
    ...(side === 'local' ? [{ text: '在资源管理器中显示', icon: 'folder-open', fn: () => api('reveal', entry.path) }] : []),
    { text: '删除', icon: 'trash', danger: true, fn: () => remove(side) }
  ];
  menu.innerHTML = '';
  for (const item of items) { const button = document.createElement('button'); button.innerHTML = icon(item.icon) + escapeHtml(item.text); if (item.danger) button.className = 'danger-text'; button.onclick = () => { menu.hidden = true; run(item.fn); }; menu.append(button); }
  menu.hidden = false; menu.style.left = Math.min(event.clientX, innerWidth - 195) + 'px'; menu.style.top = Math.min(event.clientY, innerHeight - menu.offsetHeight - 10) + 'px';
}
document.addEventListener('click', event => { if (!event.target.closest('#context-menu')) $('#context-menu').hidden = true; });
const statusLabels = { queued: '等待中', running: '传输中', completed: '已完成', failed: '失败', cancelled: '已取消' };
function renderQueue() {
  const jobs = model.jobs, active = jobs.filter(j => ['queued', 'running'].includes(j.status));
  $('#queue-badge').textContent = active.length;
  $('#queue-summary').textContent = active.length ? `${active.length} 个任务进行中` : '一切就绪';
  $('#cancel-all').disabled = !active.length;
  if (!jobs.length) { $('#queue-content').innerHTML = `<div class="queue-empty"><div class="queue-empty-icon">${icon('inbox')}</div><div><strong>每一次传输，都井然有序</strong><p>选择文件后点击箭头，或拖拽文件到另一侧开始传输</p></div></div>`; return; }
  $('#queue-content').innerHTML = `<table class="queue-table"><thead><tr><th>文件名</th><th>方向</th><th>传输进度</th><th>状态 / 速度</th><th>操作</th></tr></thead><tbody>${[...jobs].reverse().map(j => {
    const percent = j.status === 'completed' ? 100 : j.total ? Math.min(100, j.transferred / j.total * 100) : 0;
    return `<tr><td title="${escapeHtml(j.source)}"><div class="job-name">${icon(j.direction === 'upload' ? 'arrow-up' : 'arrow-right')}${escapeHtml(j.name)}</div>${j.error ? `<div class="job-error" title="${escapeHtml(j.error)}">${escapeHtml(j.error)}</div>` : ''}</td><td>${j.direction === 'upload' ? '上传 ↗' : '下载 ↙'}</td><td><div class="progress-track"><div class="progress-fill ${j.status}" data-percent="${percent}"></div></div><span class="progress-label">${size(j.transferred)} / ${size(j.total)}${j.skipped ? ` · 跳过 ${j.skipped} 项` : ''}</span></td><td class="job-status ${j.status}">${statusLabels[j.status]}${j.status === 'running' ? ` · ${size(j.speed)}/s` : ''}</td><td>${['queued', 'running'].includes(j.status) ? `<button class="icon-button cancel-job" data-id="${j.id}" title="取消">${icon('x')}</button>` : icon(j.status === 'completed' ? 'check' : 'x')}</td></tr>`;
  }).join('')}</tbody></table>`;
  $$('.progress-fill').forEach(el => { el.style.width = el.dataset.percent + '%'; });
  $$('.cancel-job').forEach(el => { el.onclick = () => run(() => api('cancelTransfer', el.dataset.id)); });
}
function renderLogs() {
  $('#logs-content').innerHTML = model.logs.length ? [...model.logs].reverse().map(l => `<div class="log-row"><time>${new Date(l.time).toLocaleTimeString('zh-CN', { hour12: false })}</time><span class="${l.level}">${escapeHtml(l.message)}</span></div>`).join('') : '<div class="loading">连接和传输记录将在这里显示</div>';
}
function showTab(tab) { $$('.activity-tab').forEach(el => el.classList.toggle('active', el.dataset.tab === tab)); $('#queue-content').hidden = tab !== 'queue'; $('#logs-content').hidden = tab !== 'logs'; if (tab === 'logs') $('#log-dot').textContent = ''; }
$$('.activity-tab').forEach(el => { el.onclick = () => showTab(el.dataset.tab); });
$('#cancel-all').onclick = () => run(() => api('cancelTransfer'));
$('#clear-completed').onclick = () => run(() => api('clearTransfers'));
$('#new-connection').onclick = $('#quick-connect').onclick = $('#add-site').onclick = () => openSite();
$('#workspace-nav').onclick = () => showTab('queue');
$('#disconnect').onclick = () => run(() => api('disconnect'));
$('#site-search').oninput = renderSites;
$('#upload').onclick = () => run(() => transfer('local'));
$('#download').onclick = () => run(() => transfer('remote'));
$('#local-choose').onclick = () => run(async () => { const directory = await api('chooseDirectory'); if (directory) await load('local', directory); });
$('#remote-home').onclick = () => run(() => load('remote', model.connection?.home));
for (const side of ['local', 'remote']) {
  $(`#${side}-refresh`).onclick = () => run(() => load(side));
  $(`#${side}-up`).onclick = () => run(() => load(side, panels[side].parent));
  $(`#${side}-mkdir`).onclick = () => run(() => mkdir(side));
  $(`#${side}-filter`).oninput = () => renderFiles(side);
  $(`#${side}-hidden`).onclick = () => { panels[side].hidden = !panels[side].hidden; $(`#${side}-hidden`).setAttribute('aria-pressed', panels[side].hidden); renderFiles(side); };
  $(`#${side}-go`).onclick = () => run(() => load(side, $(`#${side}-path`).value));
  $(`#${side}-path`).onkeydown = event => { if (event.key === 'Enter') run(() => load(side, event.target.value)); };
  const panel = $(`#${side}-panel`);
  panel.onfocusin = () => { model.active = side; };
  panel.ondragover = event => { if ([...event.dataTransfer.types].includes('application/x-harbor')) { event.preventDefault(); panel.classList.add('drop-target'); } };
  panel.ondragleave = event => { if (!panel.contains(event.relatedTarget)) panel.classList.remove('drop-target'); };
  panel.ondrop = event => {
    event.preventDefault(); panel.classList.remove('drop-target');
    const raw = event.dataTransfer.getData('application/x-harbor');
    if (!raw) return;
    run(async () => { const data = JSON.parse(raw); if (data.side !== side) await transfer(data.side, data.entries); });
  };
}
document.addEventListener('keydown', event => {
  if ($$('dialog').some(d => d.open) || ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
  const side = model.active;
  if (event.key === 'Escape') { $('#context-menu').hidden = true; panels[side].selected.clear(); renderFiles(side); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && event.target.closest('.explorer')) { event.preventDefault(); panels[side].selected = new Set(filtered(side).map(e => e.path)); renderFiles(side); }
  if (event.key === 'F5') { event.preventDefault(); run(() => load(side)); }
  if (event.key === 'F2') { event.preventDefault(); run(() => rename(side)); }
  if (event.key === 'Delete' && event.target.closest('.explorer')) run(() => remove(side));
  if (event.altKey && event.key === 'ArrowUp') { event.preventDefault(); run(() => load(side, panels[side].parent)); }
  if (event.key === 'Enter' && event.target.closest('.explorer')) { const entries = selected(side); if (entries.length === 1 && entries[0].isDirectory) run(() => load(side, entries[0].path)); }
});
let hostRequest;
window.harbor.on('hostKey', request => {
  hostRequest = request;
  $('#host-title').textContent = request.previous ? '警告：服务器指纹已变更' : '验证服务器身份';
  $('#host-description').textContent = request.previous ? `${request.host} 的身份与之前不一致。可能是服务器重装或连接被拦截，请先核实再信任。` : `首次连接 ${request.host}，请确认服务器的 SSH 指纹。`;
  $('#host-fingerprint').textContent = request.fingerprint; $('#host-dialog').showModal();
});
async function answerHost(accept) { if (!hostRequest) return; const id = hostRequest.id; hostRequest = null; $('#host-dialog').close(); await api('trustHost', id, accept); }
$('#host-accept').onclick = () => run(() => answerHost(true)); $('#host-reject').onclick = () => run(() => answerHost(false));
$('#host-dialog').addEventListener('cancel', event => { event.preventDefault(); run(() => answerHost(false)); });
let refreshTimer;
window.harbor.on('state', update => {
  if (update.bookmarks) model.bookmarks = update.bookmarks;
  if ('connection' in update) { model.connection = update.connection; model.connecting = update.connecting; renderConnection(); if (!model.connecting && !model.connection && $('#host-dialog').open) { hostRequest = null; $('#host-dialog').close(); } }
  if (!model.connection) for (const id of ['bookmark-dialog', 'bookmarks-dialog']) if ($(`#${id}`).open) $(`#${id}`).close();
  if (update.jobs) {
    const finished = update.jobs.some(j => ['completed', 'failed', 'cancelled'].includes(j.status) && model.jobs.some(old => old.id === j.id && ['running', 'queued'].includes(old.status)));
    model.jobs = update.jobs; renderQueue();
    if (finished) { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { run(() => load('local')); if (model.connection) run(() => load('remote')); }, 200); }
  }
});
window.harbor.on('log', entry => { model.logs.push(entry); if (model.logs.length > 500) model.logs.shift(); renderLogs(); if (entry.level === 'error' && $('#logs-content').hidden) $('#log-dot').textContent = '•'; });
run(async () => { const data = await api('initialize'); document.title = `Harbor v${data.version} · 文件传输`; $$('[data-app-version]').forEach(el => { el.textContent = `v${data.version}`; }); model.sites = data.sites; model.jobs = data.jobs; renderSites(); renderConnection(); renderQueue(); renderLogs(); await load('local', data.home); });
