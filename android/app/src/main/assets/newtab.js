'use strict';

const params = new URLSearchParams(location.search);
const theme = params.get('theme');
document.documentElement.dataset.theme = theme === 'light' || theme === 'dark'
  ? theme
  : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const byId = id => document.getElementById(id);
const searchInput = byId('newtabSearchInput');
const searchClient = typeof NativeSearchClient === 'undefined' ? null : new NativeSearchClient();
if (searchClient) {
  searchClient.setSearchEngine(params.get('engine') || 'google', params.get('customUrl'));
  const engineLabel = byId('searchEngine');
  engineLabel.textContent = searchClient.getEngineMetadata().name;
  if (searchClient.activeEngine === 'custom') engineLabel.textContent = 'Custom search';
  engineLabel.hidden = false;
}

function webUrl(value) {
  try {
    const url = new URL(value);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url;
  } catch (_) {
    return null;
  }
  return null;
}

searchInput.addEventListener('input', () => searchInput.setCustomValidity(''));
byId('newtabSearchForm').addEventListener('submit', event => {
  event.preventDefault();
  const term = searchInput.value.trim();
  if (!term) return;
  const target = searchClient && searchClient.classifyInput(term).url;
  const url = target && webUrl(target);
  if (url) {
    location.assign(url.href);
    return;
  }
  searchInput.setCustomValidity(searchClient ? 'Enter a valid web address or search term.' : 'Use the browser address bar to search.');
  searchInput.reportValidity();
});

const favoritesKey = 'staunt_favorites';
const grid = byId('favoritesGrid');
const addButton = byId('addShortcutTile');
const modal = byId('shortcutModal');
const editor = byId('shortcutForm');
const title = byId('shortcutTitle');
const nameField = byId('shortcutName');
const addressField = byId('shortcutUrl');
const errorText = byId('shortcutError');
const options = byId('shortcutOptions');
const earlierButton = byId('shortcutEarlier');
const laterButton = byId('shortcutLater');
let editingId = null;

function getShortcuts() {
  try {
    const saved = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
    return Array.isArray(saved) ? saved.filter(item => item
      && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.url === 'string' && webUrl(item.url)) : [];
  } catch (_) {
    return [];
  }
}

function saveShortcuts(shortcuts) {
  try {
    localStorage.setItem(favoritesKey, JSON.stringify(shortcuts));
    return true;
  } catch (_) {
    errorText.textContent = 'Could not save shortcuts on this device.';
    return false;
  }
}

function renderShortcuts() {
  const shortcuts = getShortcuts();
  grid.textContent = '';
  byId('emptyShortcuts').hidden = shortcuts.length > 0;
  shortcuts.forEach((item, index) => {
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'shortcut-link';
    link.href = item.url;
    const icon = document.createElement('span');
    icon.className = 'shortcut-icon';
    icon.textContent = (Array.from(item.name.trim())[0] || 'S').toUpperCase();
    icon.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('span');
    copy.className = 'shortcut-copy';
    const label = document.createElement('span');
    label.textContent = item.name;
    const host = document.createElement('span');
    host.className = 'shortcut-host';
    host.textContent = webUrl(item.url).host;
    copy.append(label, host);
    link.append(icon, copy);
    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'shortcut-manage';
    manage.textContent = '⋯';
    manage.setAttribute('aria-label', 'Manage ' + item.name);
    manage.addEventListener('click', () => openEditor(item, index, shortcuts.length));
    row.append(link, manage);
    grid.appendChild(row);
  });
}

function openEditor(item, index, total) {
  editingId = item ? item.id : null;
  title.textContent = item ? 'Edit shortcut' : 'Add shortcut';
  nameField.value = item ? item.name : '';
  addressField.value = item ? item.url : '';
  errorText.textContent = '';
  options.hidden = !item;
  earlierButton.disabled = index <= 0;
  laterButton.disabled = index >= total - 1;
  modal.showModal();
  nameField.focus();
}

function commit(shortcuts) {
  if (!saveShortcuts(shortcuts)) return;
  modal.close();
  renderShortcuts();
  addButton.focus();
}

function reorder(offset) {
  const shortcuts = getShortcuts();
  const index = shortcuts.findIndex(item => item.id === editingId);
  const next = index + offset;
  if (index < 0 || next < 0 || next >= shortcuts.length) return;
  const item = shortcuts.splice(index, 1)[0];
  shortcuts.splice(next, 0, item);
  commit(shortcuts);
}

addButton.addEventListener('click', () => openEditor(null, 0, 0));
byId('shortcutCancel').addEventListener('click', () => modal.close());
byId('shortcutRemove').addEventListener('click', () => commit(getShortcuts().filter(item => item.id !== editingId)));
earlierButton.addEventListener('click', () => reorder(-1));
laterButton.addEventListener('click', () => reorder(1));
editor.addEventListener('submit', event => {
  event.preventDefault();
  const name = nameField.value.trim();
  const value = addressField.value.trim();
  const url = webUrl(/^[^\s/:]+(?::\d+)?(?:[/?#].*)?$/.test(value) ? 'https://' + value : value);
  if (!name || !url) {
    errorText.textContent = 'Enter a name and a valid web address.';
    return;
  }
  const shortcuts = getShortcuts();
  if (shortcuts.some(item => item.id !== editingId && webUrl(item.url).href === url.href)) {
    errorText.textContent = 'That site already has a shortcut.';
    return;
  }
  const index = shortcuts.findIndex(item => item.id === editingId);
  const id = editingId || 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const item = { id, name, url: url.href };
  if (index === -1) shortcuts.push(item); else shortcuts[index] = item;
  commit(shortcuts);
});

renderShortcuts();
