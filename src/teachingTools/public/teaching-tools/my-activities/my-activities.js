(function () {
  'use strict';

  // Every shared game and book this teacher created: the ones this browser
  // recorded (with their delete tokens) plus, when signed in, the ones linked
  // to the teacher account. The server checks the token or the signed-in owner
  // before it reports status, results, or deletes anything.
  var SHARES_KEY = 'teacher-game-shares:v1';
  var BOOKS_KEY = 'chen-laoshi-book-generator-my-books-v1';
  var t = function (value) { return window.LibraryI18n ? window.LibraryI18n.t(value) : value; };
  var chinese = Boolean(window.LibraryI18n && window.LibraryI18n.chinese);
  var TYPES = {
    'sentence-reorder': { icon: '🧩', label: 'Sentence Reorder', tool: '/teaching-tools/sentence-reorder' },
    'hanzi-word-choice': { icon: '🀄', label: '形近字选词', tool: '/teaching-tools/hanzi-word-choice' },
    'word-sudoku': { icon: '🔢', label: 'Word Sudoku', tool: '/low-prep/word-sudoku/word-sudoku-widget.html' },
    'measure-words': { icon: '🍎', label: 'Measure Word Challenge', tool: '/teaching-tools/measure-words' },
    'pixel-art': { icon: '👾', label: chinese ? '像素画猜猜看' : 'Pixel Art Guessing', tool: '/teaching-tools/pixel-art' },
    'sentence-ladder': { icon: '🪜', label: chinese ? '扩句阶梯' : 'Sentence Ladder', tool: '/teaching-tools/sentence-ladder' },
    'word-match': { icon: '🧩', label: chinese ? '词卡配对' : 'Word Match', tool: '/teaching-tools/word-match' },
    'vocabulary-gacha': { icon: '🎲', label: chinese ? '词汇扭蛋机' : 'Vocabulary Gacha', tool: '/teaching-tools/vocabulary-gacha' },
    'chinese-typing': { icon: '⌨️', label: chinese ? '中文打字 · 练习版' : 'Chinese Typing · Practice', tool: '/teaching-tools/chinese-typing' },
    'chinese-typing-exam': { icon: '⌨️', label: chinese ? '中文打字 · 考试版' : 'Chinese Typing · Test', tool: '/teaching-tools/chinese-typing' },
    'chinese-input': { icon: '✍️', label: chinese ? '中文输入框 · 收作业' : 'Chinese Input Box · Writing', tool: '/teaching-tools/chinese-input' },
    book: { icon: '📖', label: 'Book', tool: '/teaching-tools/book-generator' }
  };
  var find = function (id) { return document.getElementById(id); };
  var activities = [];
  var accountReady = false;
  var membersOnlyView = false;
  // Signed in without an active membership: the account's own list only, with
  // link dates from the account and new links instead of status checks.
  var basicView = false;
  // Signed in with the admin login, which keeps no activities of its own.
  var adminLogin = false;

  // Free accounts (once membership limits are on): explain instead of listing.
  function showMembersOnly() {
    find('activityList').replaceChildren();
    find('accountBanner').hidden = true;
    find('activitiesEmpty').hidden = true;
    document.querySelector('.activities-filters').hidden = true;
    find('activitiesStatus').textContent = '';
    find('activitiesMembersOnly').hidden = false;
  }

  function read(key) {
    try { var value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; }
    catch (error) { return []; }
  }
  function write(key, list) { try { localStorage.setItem(key, JSON.stringify(list)); } catch (error) {} }

  function localActivities() {
    var games = read(SHARES_KEY).filter(function (item) { return item && /^[0-9a-f-]{36}$/i.test(String(item.shareId || '')) && item.deleteToken; })
      .map(function (item) { return { kind: 'game', id: item.shareId, type: TYPES[item.gameType] ? item.gameType : 'sentence-reorder', title: item.title, url: item.url, token: item.deleteToken, createdAt: item.createdAt, expiresAt: item.expiresAt }; });
    var books = read(BOOKS_KEY).filter(function (item) { return item && item.bookId && item.deleteToken; })
      .map(function (item) { return { kind: 'book', id: item.bookId, type: 'book', title: item.title, url: new URL(item.url, location.origin).href, token: item.deleteToken, createdAt: item.createdAt, expiresAt: null }; });
    var templates = window.TeacherGameTemplate ? window.TeacherGameTemplate.listLocal().map(function (item) {
      var url = new URL(item.editor, location.origin);
      url.searchParams.set('localTemplate', item.id);
      return { kind: 'game', id: item.id, type: item.gameType, title: item.title, editor: url.href, localTemplate: true, createdAt: item.createdAt };
    }) : [];
    return games.concat(books, templates).sort(function (left, right) { return String(right.createdAt || '').localeCompare(String(left.createdAt || '')); });
  }

  async function post(url, body) {
    var response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Library-Request': 'activities' }, body: JSON.stringify(body), cache: 'no-store' });
    if (!response.ok) {
      var body = await response.json().catch(function () { return {}; });
      var error = new Error(body.error || 'status');
      error.membersOnly = Boolean(body.membersOnly);
      throw error;
    }
    return response.json();
  }

  // Asks the server which links still exist, when they expire, and how many students submitted.
  async function loadStatus(list) {
    var games = list.filter(function (item) { return item.kind === 'game' && !item.editor; });
    var books = list.filter(function (item) { return item.kind === 'book'; });
    var byId = Object.create(null);
    var requests = [];
    if (games.length) requests.push(post('/api/game-shares/summary', { shares: games.map(function (item) { return { shareId: item.id, deleteToken: item.token }; }) }).then(function (result) { result.shares.forEach(function (entry) { byId[entry.shareId] = entry; }); }));
    if (books.length) requests.push(post('/api/book-generator/summary', { books: books.map(function (item) { return { bookId: item.id, deleteToken: item.token }; }) }).then(function (result) { result.books.forEach(function (entry) { byId[entry.bookId] = entry; }); }));
    await Promise.all(requests);
    list.forEach(function (item) { item.status = byId[item.id] || null; });
  }

  function day(value) { return new Date(value).toLocaleDateString(chinese ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
  function daysLeft(value) { return Math.ceil((new Date(value).getTime() - Date.now()) / 86400000); }
  function element(tag, text, className) { var node = document.createElement(tag); if (text) node.textContent = text; if (className) node.className = className; return node; }
  function button(text, className) { var node = element('button', text, className); node.type = 'button'; return node; }

  async function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    var input = document.createElement('textarea'); input.value = text; document.body.appendChild(input); input.select(); document.execCommand('copy'); input.remove();
  }

  // A new link for a saved game whose link expired (any signed-in account).
  async function relink(item, trigger) {
    var password = window.prompt(t('Choose a password for the new link (4–64 characters). Students type it to open the game.'));
    if (password === null) return;
    if (password.length < 4 || password.length > 64) { find('activitiesStatus').textContent = t('The password must be 4–64 characters.'); return; }
    trigger.disabled = true;
    try {
      var response = await fetch('/api/teacher-library/activities/game/' + encodeURIComponent(item.id) + '/relink', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Library-Request': 'activities' }, body: JSON.stringify({ password: password })
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'live' : response.status === 400 ? 'invalid' : 'failed');
      var result = await response.json();
      var oldId = item.id;
      item.id = result.id;
      item.url = location.origin + result.url;
      item.token = result.deleteToken;
      item.createdAt = result.createdAt;
      item.expiresAt = result.expiresAt;
      item.status = { exists: true, expiresAt: result.expiresAt };
      write(SHARES_KEY, read(SHARES_KEY).filter(function (entry) { return entry.shareId !== oldId; }).concat([{
        shareId: result.id, gameType: item.type, title: item.title, url: item.url, deleteToken: result.deleteToken, createdAt: result.createdAt, expiresAt: result.expiresAt
      }]));
      activities.sort(function (left, right) { return String(right.createdAt || '').localeCompare(String(left.createdAt || '')); });
      var copied = true;
      try { await copy(item.url); } catch (error) { copied = false; }
      render();
      find('activitiesStatus').textContent = copied ? t('New link created and copied.') : t('New link created.');
    } catch (error) {
      trigger.disabled = false;
      find('activitiesStatus').textContent = error.message === 'live' ? t('This link still works. Reload the page to copy it.')
        : error.message === 'invalid' ? t('This saved activity can no longer be shared. Create it again from the tool.')
        : t('A new link could not be created right now. Please try again.');
    }
  }

  function forget(item) {
    if (item.inAccount) fetch('/api/teacher-library/activities/' + item.kind + '/' + encodeURIComponent(item.id), { method: 'DELETE', headers: { 'X-Library-Request': 'activities' } }).catch(function () {});
    if (item.kind === 'game') write(SHARES_KEY, read(SHARES_KEY).filter(function (entry) { return entry.shareId !== item.id; }));
    else write(BOOKS_KEY, read(BOOKS_KEY).filter(function (entry) { return entry.bookId !== item.id; }));
    activities = activities.filter(function (entry) { return entry !== item; });
    render();
  }

  async function remove(item) {
    if (!window.confirm(t('Delete this activity? Students will no longer be able to open the link. This cannot be undone.'))) return;
    var url = item.kind === 'game' ? '/api/game-shares/' + encodeURIComponent(item.id) : '/api/book-generator/books/' + encodeURIComponent(item.id);
    try {
      var response = await fetch(url, { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'X-Library-Request': 'activities' }, body: JSON.stringify({ deleteToken: item.token }) });
      if (!response.ok && response.status !== 404) throw new Error('delete');
      forget(item);
      find('activitiesStatus').textContent = t('Activity deleted.');
    } catch (error) { find('activitiesStatus').textContent = t('This activity could not be deleted. Please try again.'); }
  }

  // Games saved in the account can be shared with other teachers (/community/share).
  function shareLink(item) {
    var link = element('a', t('Share to community'), 'small-button');
    link.href = '/community/share?game=' + encodeURIComponent(item.id) + '&title=' + encodeURIComponent(item.title || '');
    return link;
  }

  function card(item) {
    var type = item.gameLabel ? { icon: item.gameLabel.icon, label: chinese ? item.gameLabel.zh : item.gameLabel.en } : TYPES[item.type] || { icon: '🎲', label: item.type };
    var status = item.status;
    var gone = !item.editor && status && !status.exists;
    var li = element('li', '', 'activity-card' + (gone ? ' is-gone' : ''));
    li.appendChild(element('div', type.icon, 'activity-icon'));
    var body = element('div', '', 'activity-body');
    body.appendChild(element('h3', item.title || t(type.label)));
    var meta = [t(type.label)];
    if (status && status.quiz) meta.push(t('Quiz'));
    if (item.createdAt) meta.push(t('Created ') + day(item.createdAt));
    body.appendChild(element('p', meta.join(' · '), 'activity-meta'));
    var expires = status && status.expiresAt ? status.expiresAt : item.expiresAt;
    var badges = element('p', '', 'activity-badges');
    if (item.editor) {
      var storage = item.localTemplate ? (chinese ? '本机' : 'On this device') : (chinese ? '云端' : 'Cloud');
      badges.appendChild(element('span', storage, 'activity-badge'));
    }
    if (gone) badges.appendChild(element('span', t('Expired or deleted'), 'activity-badge is-gone'));
    else if (expires) {
      var left = daysLeft(expires);
      badges.appendChild(element('span', left <= 1 ? t('Expires within a day') : t('Expires in ') + left + t(' days'), 'activity-badge' + (left <= 7 ? ' is-soon' : '')));
    }
    if (!gone && status && status.otherAccount) badges.appendChild(element('span', t('Made with another login'), 'activity-badge'));
    if (status && (status.quiz || status.gallery)) badges.appendChild(element('span', status.submissions + t(' submitted'), 'activity-badge is-count'));
    if (badges.childNodes.length) body.appendChild(badges);
    li.appendChild(body);

    var actions = element('div', '', 'activity-actions');
    if (item.editor) {
      var edit = element('a', chinese ? '打开模板' : 'Open template', 'small-button is-primary');
      edit.href = item.editor;
      var removeTemplate = button(t('Remove from list'), 'small-button');
      var share = shareLink(item);
      if (item.localTemplate) {
        var shareUrl = new URL(item.editor);
        shareUrl.searchParams.set('share', '1');
        share.href = shareUrl.href;
      }
      removeTemplate.addEventListener('click', function () {
        if (!item.localTemplate) return forget(item);
        try {
          window.TeacherGameTemplate.removeLocal(item.id);
          forget(item);
        } catch (error) {
          find('activitiesStatus').textContent = chinese ? '无法删除本机模板，请重试。' : 'Could not remove the local template. Please try again.';
        }
      });
      actions.append(edit, share, removeTemplate);
    } else if (gone) {
      if (item.canRelink) {
        var again = button(t('Create new link'), 'small-button is-primary');
        again.addEventListener('click', function () { relink(item, again); });
        actions.appendChild(again);
      }
      var clear = button(t('Remove from list'), 'small-button');
      clear.addEventListener('click', function () { forget(item); });
      actions.appendChild(clear);
    } else {
      var open = element('a', t('Open'), 'small-button');
      open.href = item.url; open.target = '_blank'; open.rel = 'noopener';
      var copyButton = button(t('Copy link'), 'small-button');
      copyButton.addEventListener('click', async function () {
        try { await copy(item.url); copyButton.textContent = t('Copied'); } catch (error) { copyButton.textContent = t('Copy failed'); }
        setTimeout(function () { copyButton.textContent = t('Copy link'); }, 1600);
      });
      actions.append(open, copyButton);
      if (status && status.quiz) {
        var results = element('a', t('View results'), 'small-button is-primary');
        results.href = '/teaching-tools/my-activities/quiz-results.html?id=' + encodeURIComponent(item.id);
        actions.appendChild(results);
      }
      if (status && status.gallery) {
        var ladder = item.type === 'sentence-ladder';
        var typing = item.type === 'chinese-typing-exam';
        var writing = item.type === 'chinese-input';
        var gallery = element('a', chinese ? (typing ? '查看成绩' : ladder || writing ? '查看作业' : '查看作品') : (typing ? 'View scores' : writing ? 'View writing' : ladder ? 'View answers' : 'View drawings'), 'small-button is-primary');
        gallery.href = typing ? '/teaching-tools/chinese-typing?results=' + encodeURIComponent(item.id)
          : writing ? '/teaching-tools/chinese-input?results=' + encodeURIComponent(item.id)
          : (ladder ? '/teaching-tools/sentence-ladder' : '/teaching-tools/pixel-art') + '?gallery=' + encodeURIComponent(item.id);
        actions.appendChild(gallery);
      }
      if (item.kind === 'game' && item.inAccount && item.canRelink) actions.appendChild(shareLink(item));
      var del = button(t('Delete'), 'small-button danger');
      del.addEventListener('click', function () { remove(item); });
      actions.appendChild(del);
    }
    li.appendChild(actions);
    return li;
  }

  function render() {
    var query = find('activitySearch').value.trim().toLowerCase();
    var type = find('activityType').value;
    var shown = activities.filter(function (item) {
      return (!type || item.type === type) && (!query || String(item.title || '').toLowerCase().indexOf(query) !== -1);
    });
    find('activityList').replaceChildren.apply(find('activityList'), shown.map(card));
    find('activitiesEmpty').hidden = activities.length > 0;
    if (activities.length && !shown.length) find('activitiesStatus').textContent = t('No activities match this search.');
  }

  // Signed in: add the account's activities (from any device) to this browser's list.
  async function loadAccount() {
    var session;
    try { session = await (await fetch('/api/teacher-library/session', { credentials: 'same-origin', cache: 'no-store' })).json(); }
    catch (error) { return; }
    if (!session || !session.available) return;
    if (!session.signedIn) {
      if (session.login && session.login[0] && session.login[0].url.indexOf('/.auth/login/') === 0) {
        var url = new URL(session.login[0].url, location.origin);
        url.searchParams.set('post_login_redirect_uri', location.pathname);
        showBanner(t('Sign in to see the activities you shared on any device.'), t('Log in / Sign up'), function () { location.href = url.pathname + url.search; });
      }
      return;
    }
    if (session.cloudAvailable === false) return;
    find('activitiesEyebrow').textContent = t('Your teacher account and this browser');
    var response = await fetch('/api/teacher-library/activities', { credentials: 'same-origin', cache: 'no-store' });
    if (response.status === 403 && (await response.json().catch(function () { return {}; })).membersOnly) { membersOnlyView = !activities.some(function (item) { return item.localTemplate; }); return; }
    if (!response.ok) return;
    var account = await response.json();
    adminLogin = Boolean(account.adminLogin);
    // Not a member: only the account's own list (browser-only links need membership).
    if (account.member === false) { basicView = true; activities = activities.filter(function (item) { return item.localTemplate; }); }
    var byId = Object.create(null);
    activities.forEach(function (item) { byId[item.kind + ':' + item.id] = item; });
    account.activities.forEach(function (row) {
      var key = row.kind + ':' + row.id;
      if (byId[key]) { byId[key].inAccount = true; byId[key].canRelink = Boolean(row.canRelink); return; }
      var type = row.kind === 'book' ? 'book' : (row.editor || TYPES[row.gameType] ? row.gameType : 'sentence-reorder');
      activities.push({ kind: row.kind, id: row.id, type: type, title: row.title, url: location.origin + (row.kind === 'book' ? '/book/' : '/play/') + row.id, token: null, createdAt: row.createdAt,
        editor: row.editor, gameLabel: row.gameLabel, expiresAt: row.expiresAt || null, inAccount: true, canRelink: Boolean(row.canRelink) });
    });
    if (basicView) {
      if (!activities.length) { membersOnlyView = true; return; }
      // Link dates come from the account; an unknown date is shown without a badge.
      activities.forEach(function (item) { item.status = { exists: !item.expiresAt || new Date(item.expiresAt).getTime() > Date.now(), expiresAt: item.expiresAt }; });
      showBanner(t('Your membership has ended. Your activities are kept, and you can make a new 7-day link for any game. Members also get 180-day links, link status, and class quiz results.'),
        t('See membership plans'), function () { location.href = '/membership'; });
    }
    activities.sort(function (left, right) { return String(right.createdAt || '').localeCompare(String(left.createdAt || '')); });
    accountReady = true;
  }

  function showBanner(text, label, action) {
    var banner = find('accountBanner');
    banner.replaceChildren(element('p', text));
    var go = button(label, 'small-button is-primary');
    go.addEventListener('click', action);
    banner.appendChild(go);
    banner.hidden = false;
  }

  // Offers to link activities that exist only in this browser to the account.
  function offerClaim() {
    var banner = find('accountBanner');
    if (!accountReady) return;
    banner.hidden = true;
    var open = activities.filter(function (item) { return item.token && !item.inAccount && item.status && item.status.exists; });
    var local = open.filter(function (item) { return !item.status.otherAccount; });
    // Made in this browser while signed in with another login (such as the admin sign-in).
    var elsewhere = open.filter(function (item) { return item.status.otherAccount; });
    if (adminLogin) {
      if (open.length) showBanner(t('You are signed in with the admin login. Sign in with your teacher login to add these activities to your account.'), t('Switch login'), function () { location.href = '/.auth/logout?post_logout_redirect_uri=' + encodeURIComponent(location.pathname); });
    } else if (local.length) {
      showBanner(local.length + t(' activities on this computer are not in your account yet. Add them to see them on any device.'), t('Add to my account'), function (event) { claim(local, false, event.target); });
    } else if (elsewhere.length) {
      showBanner(elsewhere.length + t(' activities were made on this computer while you were signed in with another login (for example the admin sign-in). Move them to this account to see them here on any device. That other login will no longer list them.'),
        t('Move to this account'), function (event) { claim(elsewhere, true, event.target); });
    }
  }

  async function claim(list, move, trigger) {
    trigger.disabled = true;
    try {
      var response = await fetch('/api/teacher-library/activities/claim', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Library-Request': 'activities' },
        body: JSON.stringify({ move: move, items: list.map(function (item) { return { kind: item.kind, id: item.id, deleteToken: item.token }; }) }) });
      var result = await response.json();
      if (!response.ok) throw new Error(result.error);
      // Only the items the server accepted are in the account now; reload to see which.
      if (result.added === list.length) list.forEach(function (item) { item.inAccount = true; if (item.status) item.status.otherAccount = false; });
      find('activitiesStatus').textContent = result.added + t(move ? ' activities moved to this account.' : ' activities added to your account.') +
        (result.skipped ? ' ' + result.skipped + t(' could not be added because their links have ended or were made in another browser.') : '');
      render();
      offerClaim();
    } catch (error) {
      trigger.disabled = false;
      find('activitiesStatus').textContent = t('Your activities could not be added right now. Please try again.');
    }
  }

  async function start() {
    activities = localActivities();
    render();
    try { await loadAccount(); } catch (error) {}
    if (membersOnlyView) return showMembersOnly();
    render();
    if (!activities.length) { find('activitiesStatus').textContent = ''; return; }
    if (basicView) { find('activitiesStatus').textContent = activities.length + t(' activities.'); return; }
    try {
      await loadStatus(activities);
      find('activitiesStatus').textContent = activities.length + (accountReady ? t(' activities.') : t(' activities shared from this browser.'));
      offerClaim();
    } catch (error) {
      if (error.membersOnly) {
        activities = activities.filter(function (item) { return item.localTemplate || item.editor; });
        if (!activities.length) return showMembersOnly();
      }
      find('activitiesStatus').textContent = t('Link status could not be checked right now. Your list is still shown.');
    }
    render();
  }

  find('activitySearch').addEventListener('input', render);
  find('activityType').addEventListener('change', render);
  start();
})();
