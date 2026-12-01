import { setUiHtml, parseUiHtml } from '../ui-html.mjs';
// Tau 1.3 features, kept out of app.js:
//   tau://history and tau://bookmarks pages, site information panel, password
//   generator, network/device developer panels, localhost auto-reload, extra
//   settings rows (default browser, update channel, crash reports, tracker
//   list, clear-on-exit, import from other browsers) and accessibility helpers.
// app.js passes its helpers in through `ctx`.

export function installTau13(ctx) {
  const { state, $, $$, icon, escapeHtml, showToast, uiLocale, createTab, getActiveTab, navigateTab, saveUserState, renderBookmarksBar, syncChromeToActiveTab, openSettingsTab, renderTabSettingsSurface, faviconImg, siteHost, normalizeQlUrl, isInternalUrl } = ctx;
  const us = () => state.userState;
  const rerenderActiveSettings = () => { const t = getActiveTab(); if (t && ctx.getInternalRoute(t.url) === 'settings') renderTabSettingsSurface(t); };

  /* ==================== HISTORY PAGE ==================== */
  let historyQuery = '';
  const selectedHistory = new Set();

  function dayLabel(d) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 86400000);
    if (diff === 0) return '오늘';
    if (diff === 1) return '어제';
    return new Date(d).toLocaleDateString(uiLocale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
  }

  function renderHistoryPage(tab) {
    const q = historyQuery.trim().toLowerCase();
    const all = (us().history || []).filter((h) => h && h.url);
    const items = q ? all.filter((h) => `${h.title} ${h.url}`.toLowerCase().includes(q)) : all;
    const groups = new Map();
    for (const h of items) {
      const key = dayLabel(h.visitedAt || Date.now());
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(h);
    }
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface tau-page">
        <header class="tau-page-head">
          <div><h1>방문 기록</h1><p>${all.length ? `방문 기록 ${all.length}개 · 이 컴퓨터에 암호화되어 저장됩니다` : '아직 방문 기록이 없습니다.'}</p></div>
          <div class="tau-page-actions">
            <button class="chip-btn" id="hist-del-selected" ${selectedHistory.size ? '' : 'disabled'}>선택 삭제 (${selectedHistory.size})</button>
            <button class="chip-btn danger" id="hist-clear-all" ${all.length ? '' : 'disabled'}>전체 삭제</button>
          </div>
        </header>
        <label class="tau-search">${icon('search')}<input id="hist-search" type="search" placeholder="방문 기록 검색" value="${escapeHtml(historyQuery)}" aria-label="방문 기록 검색" /></label>
        ${items.length ? [...groups.entries()].map(([label, list]) => `
          <section class="tau-group" aria-label="${escapeHtml(label)}">
            <h2>${escapeHtml(label)}</h2>
            ${list.map((h) => {
              const id = escapeHtml(h.url + '|' + (h.visitedAt || ''));
              const time = h.visitedAt ? new Date(h.visitedAt).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
              return `<div class="tau-row" data-hist-url="${escapeHtml(h.url)}">
                <input type="checkbox" class="tau-check" data-hist-id="${id}" ${selectedHistory.has(h.url + '|' + (h.visitedAt || '')) ? 'checked' : ''} aria-label="선택" />
                <span class="tau-time">${escapeHtml(time)}</span>
                <span class="tau-fav">${faviconImg(h.url)}</span>
                <button class="tau-link" data-open="${escapeHtml(h.url)}" data-no-translate><strong>${escapeHtml(h.title || h.url)}</strong><span>${escapeHtml(siteHost(h.url))}</span></button>
                <button class="icon-btn xs" data-hist-del="${id}" title="이 기록 삭제" aria-label="이 기록 삭제">${icon('close')}</button>
              </div>`;
            }).join('')}
          </section>`).join('') : (q ? '<p class="tau-empty">검색 결과가 없습니다.</p>' : '')}
      </div>`);

    const root = tab.slotEl;
    const search = root.querySelector('#hist-search');
    search.addEventListener('input', () => { historyQuery = search.value; renderHistoryPage(tab); const s2 = tab.slotEl.querySelector('#hist-search'); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); });
    for (const b of root.querySelectorAll('[data-open]')) {
      b.addEventListener('click', () => navigateTab(tab.id, b.dataset.open));
      b.addEventListener('auxclick', (e) => { if (e.button === 1) createTab({ url: b.dataset.open, activate: false }); });
    }
    for (const c of root.querySelectorAll('[data-hist-id]')) {
      c.addEventListener('change', () => { if (c.checked) selectedHistory.add(c.dataset.histId); else selectedHistory.delete(c.dataset.histId); renderHistoryPage(tab); });
    }
    const removeIds = (ids) => {
      us().history = (us().history || []).filter((h) => !ids.has(h.url + '|' + (h.visitedAt || '')));
      saveUserState(true);
      selectedHistory.clear();
      renderHistoryPage(tab);
    };
    for (const b of root.querySelectorAll('[data-hist-del]')) b.addEventListener('click', () => removeIds(new Set([b.dataset.histDel])));
    root.querySelector('#hist-del-selected')?.addEventListener('click', () => removeIds(new Set(selectedHistory)));
    root.querySelector('#hist-clear-all')?.addEventListener('click', () => {
      us().history = [];
      saveUserState(true);
      selectedHistory.clear();
      renderHistoryPage(tab);
      showToast('방문 기록을 모두 지웠습니다.');
    });
  }
  ctx.registerInternalPage('history', { title: () => '방문 기록', render: renderHistoryPage });

  /* ==================== BOOKMARK MANAGER ==================== */
  let bmFolder = '*';
  let bmQuery = '';
  let bmEditing = null;

  const bookmarks = () => (us().bookmarks = us().bookmarks || []);
  const folders = () => {
    const set = new Set(us().bookmarkFolders || []);
    for (const b of bookmarks()) if (b.folder) set.add(b.folder);
    return [...set].sort((a, b) => a.localeCompare(b));
  };
  const saveBookmarks = () => { saveUserState(true); renderBookmarksBar(); syncChromeToActiveTab(); };

  function exportBookmarksHtml() {
    const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const byFolder = new Map([['', []]]);
    for (const b of bookmarks()) { const f = b.folder || ''; if (!byFolder.has(f)) byFolder.set(f, []); byFolder.get(f).push(b); }
    const line = (b) => `    <DT><A HREF="${esc(b.url)}">${esc(b.title || b.url)}</A>`;
    let html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Tau Bookmarks</H1>\n<DL><p>\n';
    for (const [f, list] of byFolder) {
      if (f) html += `  <DT><H3>${esc(f)}</H3>\n  <DL><p>\n${list.map(line).join('\n')}\n  </DL><p>\n`;
      else html += `${list.map(line).join('\n')}\n`;
    }
    html += '</DL><p>\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = 'tau-bookmarks.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function importBookmarksHtml(text) {
    const doc = parseUiHtml(text);
    const existing = new Set(bookmarks().map((b) => normalizeQlUrl(b.url)));
    let added = 0;
    for (const a of doc.querySelectorAll('a[href]')) {
      const url = a.getAttribute('href');
      if (!/^https?:\/\//i.test(url) || existing.has(normalizeQlUrl(url))) continue;
      // Folder = nearest preceding <H3> of the enclosing <DL>.
      let folder = '';
      const dl = a.closest('dl');
      const h3 = dl?.previousElementSibling?.matches?.('h3') ? dl.previousElementSibling : dl?.parentElement?.querySelector(':scope > h3');
      if (h3 && !/bookmarks bar|북마크바|toolbar/i.test(h3.textContent)) folder = h3.textContent.trim().slice(0, 60);
      bookmarks().push({ title: (a.textContent || url).trim().slice(0, 200), url, folder });
      existing.add(normalizeQlUrl(url));
      added += 1;
      if (bookmarks().length >= 2000) break;
    }
    saveBookmarks();
    return added;
  }

  function renderBookmarksPage(tab) {
    const q = bmQuery.trim().toLowerCase();
    const fl = folders();
    const list = bookmarks().filter((b) => (bmFolder === '*' || (b.folder || '') === bmFolder) && (!q || `${b.title} ${b.url}`.toLowerCase().includes(q)));
    const folderBtn = (id, label, count) => `<button class="bm-folder ${bmFolder === id ? 'active' : ''}" data-folder="${escapeHtml(id)}">${icon(id === '*' ? 'bookmark' : 'folder')}<span ${id === '*' || id === '' ? '' : 'data-no-translate'}>${escapeHtml(label)}</span><em>${count}</em></button>`;
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface tau-page">
        <header class="tau-page-head">
          <div><h1>북마크</h1><p>북마크 ${bookmarks().length}개 · 폴더 ${fl.length}개</p></div>
          <div class="tau-page-actions">
            <button class="chip-btn" id="bm-import">${icon('download')}<span>HTML 가져오기</span></button>
            <button class="chip-btn" id="bm-export">${icon('save')}<span>HTML 내보내기</span></button>
            <input type="file" id="bm-file" accept=".html,.htm,text/html" hidden />
          </div>
        </header>
        <div class="bm-layout">
          <nav class="bm-folders" aria-label="폴더">
            ${folderBtn('*', '모든 북마크', bookmarks().length)}
            ${folderBtn('', '폴더 없음', bookmarks().filter((b) => !b.folder).length)}
            ${fl.map((f) => folderBtn(f, f, bookmarks().filter((b) => b.folder === f).length)).join('')}
            <form class="bm-new-folder" id="bm-new-folder"><input class="text-input" id="bm-new-folder-name" placeholder="새 폴더 이름" aria-label="새 폴더 이름" /><button class="chip-btn" type="submit">추가</button></form>
            ${bmFolder !== '*' && bmFolder !== '' ? '<button class="chip-btn danger" id="bm-del-folder">이 폴더 삭제</button>' : ''}
          </nav>
          <div class="bm-main">
            <label class="tau-search">${icon('search')}<input id="bm-search" type="search" placeholder="북마크 검색" value="${escapeHtml(bmQuery)}" aria-label="북마크 검색" /></label>
            ${list.length ? list.map((b) => {
              const i = bookmarks().indexOf(b);
              if (bmEditing === i) {
                return `<form class="tau-row bm-edit" data-bm-form="${i}">
                  <input class="text-input" name="title" value="${escapeHtml(b.title || '')}" aria-label="이름" />
                  <input class="text-input" name="url" value="${escapeHtml(b.url)}" aria-label="주소" />
                  <button class="apple-pill-btn primary" type="submit">저장</button><button class="chip-btn" type="button" data-bm-cancel>취소</button>
                </form>`;
              }
              return `<div class="tau-row">
                <span class="tau-fav">${faviconImg(b.url)}</span>
                <button class="tau-link" data-open="${escapeHtml(b.url)}" data-no-translate><strong>${escapeHtml(b.title || b.url)}</strong><span>${escapeHtml(b.url)}</span></button>
                <select class="select-input compact" data-bm-move="${i}" aria-label="폴더 이동">
                  <option value="" ${!b.folder ? 'selected' : ''}>폴더 없음</option>
                  ${fl.map((f) => `<option value="${escapeHtml(f)}" ${b.folder === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
                </select>
                <button class="icon-btn xs" data-bm-up="${i}" title="위로" aria-label="위로">▲</button>
                <button class="icon-btn xs" data-bm-edit="${i}" title="편집" aria-label="편집">${icon('settings')}</button>
                <button class="icon-btn xs" data-bm-del="${i}" title="삭제" aria-label="삭제">${icon('trash')}</button>
              </div>`;
            }).join('') : `<p class="tau-empty">${q ? '검색 결과가 없습니다.' : '이 폴더에 북마크가 없습니다. 주소창의 북마크 버튼으로 추가하세요.'}</p>`}
          </div>
        </div>
      </div>`);

    const root = tab.slotEl;
    const search = root.querySelector('#bm-search');
    search.addEventListener('input', () => { bmQuery = search.value; renderBookmarksPage(tab); const s2 = tab.slotEl.querySelector('#bm-search'); s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); });
    for (const b of root.querySelectorAll('[data-folder]')) b.addEventListener('click', () => { bmFolder = b.dataset.folder; bmEditing = null; renderBookmarksPage(tab); });
    for (const b of root.querySelectorAll('[data-open]')) {
      b.addEventListener('click', () => navigateTab(tab.id, b.dataset.open));
      b.addEventListener('auxclick', (e) => { if (e.button === 1) createTab({ url: b.dataset.open, activate: false }); });
    }
    for (const s of root.querySelectorAll('[data-bm-move]')) s.addEventListener('change', () => { bookmarks()[Number(s.dataset.bmMove)].folder = s.value; saveBookmarks(); renderBookmarksPage(tab); });
    for (const b of root.querySelectorAll('[data-bm-up]')) b.addEventListener('click', () => {
      const i = Number(b.dataset.bmUp);
      if (i <= 0) return;
      const arr = bookmarks();
      [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      saveBookmarks();
      renderBookmarksPage(tab);
    });
    for (const b of root.querySelectorAll('[data-bm-edit]')) b.addEventListener('click', () => { bmEditing = Number(b.dataset.bmEdit); renderBookmarksPage(tab); });
    for (const b of root.querySelectorAll('[data-bm-del]')) b.addEventListener('click', () => { bookmarks().splice(Number(b.dataset.bmDel), 1); saveBookmarks(); renderBookmarksPage(tab); showToast('북마크를 삭제했습니다.'); });
    for (const f of root.querySelectorAll('[data-bm-form]')) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const url = f.elements.url.value.trim();
        if (!/^https?:\/\//i.test(url)) { showToast('http:// 또는 https:// 주소를 입력하세요.', true); return; }
        const b = bookmarks()[Number(f.dataset.bmForm)];
        b.title = f.elements.title.value.trim() || url;
        b.url = url;
        bmEditing = null;
        saveBookmarks();
        renderBookmarksPage(tab);
      });
      f.querySelector('[data-bm-cancel]').addEventListener('click', () => { bmEditing = null; renderBookmarksPage(tab); });
      f.elements.title.focus();
    }
    root.querySelector('#bm-new-folder').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = root.querySelector('#bm-new-folder-name').value.trim().slice(0, 60);
      if (!name) return;
      us().bookmarkFolders = [...new Set([...(us().bookmarkFolders || []), name])];
      bmFolder = name;
      saveUserState(true);
      renderBookmarksPage(tab);
    });
    root.querySelector('#bm-del-folder')?.addEventListener('click', () => {
      for (const b of bookmarks()) if (b.folder === bmFolder) b.folder = '';
      us().bookmarkFolders = (us().bookmarkFolders || []).filter((f) => f !== bmFolder);
      bmFolder = '*';
      saveBookmarks();
      renderBookmarksPage(tab);
      showToast('폴더를 삭제했습니다. 북마크는 "폴더 없음"으로 옮겼습니다.');
    });
    root.querySelector('#bm-export').addEventListener('click', exportBookmarksHtml);
    root.querySelector('#bm-import').addEventListener('click', () => root.querySelector('#bm-file').click());
    root.querySelector('#bm-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const added = importBookmarksHtml(await file.text());
      renderBookmarksPage(tab);
      showToast(`북마크 ${added}개를 가져왔습니다.`);
    });
  }
  ctx.registerInternalPage('bookmarks', { title: () => '북마크', render: renderBookmarksPage });

  /* ==================== SITE INFORMATION (shield popover) ==================== */
  const PERM_LABEL = { camera: '카메라', microphone: '마이크', geolocation: '위치', notifications: '알림', 'clipboard-read': '클립보드 읽기' };

  async function renderSiteInfo() {
    const pop = $('#security-popover');
    if (!pop || pop.classList.contains('hidden')) return;
    let box = pop.querySelector('#site-info-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'site-info-box';
      box.className = 'site-info-box';
      pop.querySelector('.popover-header')?.after(box);
    }
    const tab = getActiveTab();
    if (!tab || tab.isVault || isInternalUrl(tab.url) || !/^https?:/i.test(tab.url || '')) {
      setUiHtml(box, '');
      box.hidden = true;
      return;
    }
    box.hidden = false;
    setUiHtml(box, `<div class="si-row muted">사이트 정보를 확인하는 중...</div>`);
    const info = await window.veynx.site.info(tab.url, tab.webContentsId).catch(() => null);
    if (!info?.ok) { box.hidden = true; return; }
    const clearList = us().clearOnExit || [];
    const onExit = clearList.includes(info.origin);
    const perms = Object.entries(info.permissions || {});
    const until = info.cert?.validTo ? new Date(info.cert.validTo).toLocaleDateString(uiLocale()) : '';
    setUiHtml(box, `
      <div class="si-conn ${info.secure ? 'ok' : 'warn'}">
        ${icon(info.secure ? 'lock' : 'eyeOff')}
        <div><strong>${info.secure ? '연결이 안전합니다' : '안전하지 않은 연결 (http)'}</strong>
        <span>${info.secure ? (info.cert ? `인증서: ${escapeHtml(info.cert.issuer || '알 수 없음')} · ${escapeHtml(until)}까지` : '인증서 정보를 가져오지 못했습니다') : '이 사이트에 입력하는 정보는 다른 사람이 볼 수 있습니다.'}</span></div>
      </div>
      <div class="si-row"><span>쿠키</span><b>${info.cookies}</b></div>
      ${perms.length ? `<div class="si-row"><span>권한</span><b>${perms.map(([k, v]) => `${escapeHtml(PERM_LABEL[k] || k)} ${v === 'allow' ? '허용' : '차단'}`).join(' · ')}</b></div>` : ''}
      <label class="si-row si-toggle"><span>Tau를 닫을 때 이 사이트 데이터 삭제</span><input type="checkbox" id="si-clear-exit" ${onExit ? 'checked' : ''} /></label>
      <div class="si-actions">
        <button class="chip-btn" id="si-clear-now">쿠키·데이터 지금 삭제</button>
        <button class="chip-btn" id="si-perms">사이트 권한</button>
      </div>`);
    box.querySelector('#si-clear-exit').addEventListener('change', (e) => {
      const set = new Set(us().clearOnExit || []);
      if (e.target.checked) set.add(info.origin); else set.delete(info.origin);
      us().clearOnExit = [...set];
      saveUserState(true);
      showToast(e.target.checked ? '종료할 때 이 사이트 데이터를 삭제합니다.' : '종료 시 삭제를 해제했습니다.');
    });
    box.querySelector('#si-clear-now').addEventListener('click', async () => {
      await window.veynx.site.clearData(info.origin, tab.webContentsId);
      showToast('이 사이트의 쿠키와 데이터를 삭제했습니다.');
      renderSiteInfo();
    });
    box.querySelector('#si-perms').addEventListener('click', () => { ctx.closeAllFloatingPopovers(); openSettingsTab('permissions'); });
  }
  $('#btn-security-shield')?.addEventListener('click', () => setTimeout(renderSiteInfo, 0));

  /* ==================== PASSWORD GENERATOR ==================== */
  function generatePassword(length = 20, symbols = true) {
    const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789'];
    if (symbols) sets.push('!@#$%^&*-_=+?');
    const all = sets.join('');
    const rand = (n) => { const a = new Uint32Array(1); const lim = Math.floor(0x100000000 / n) * n; do { crypto.getRandomValues(a); } while (a[0] >= lim); return a[0] % n; };
    const out = sets.map((s) => s[rand(s.length)]); // at least one of each kind
    while (out.length < length) out.push(all[rand(all.length)]);
    for (let i = out.length - 1; i > 0; i--) { const j = rand(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out.join('');
  }

  async function fillGeneratedPassword() {
    const tab = getActiveTab();
    if (!tab?.webContentsId || tab.isVault) { showToast('웹페이지 탭에서 사용할 수 있습니다.', true); return; }
    const pw = generatePassword(20, true);
    const code = `(() => {
      const pw = ${JSON.stringify(pw)};
      const fields = [...document.querySelectorAll('input[type=password]')].filter((f) => !f.disabled && f.offsetParent !== null);
      const targets = fields.filter((f) => /new-password/i.test(f.autocomplete || '') || !f.value);
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (const f of (targets.length ? targets : fields)) { set.call(f, pw); f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); }
      return (targets.length ? targets : fields).length;
    })()`;
    const res = await window.veynx.wc.executeJs(tab.webContentsId, code);
    if (res?.ok && res.result > 0) showToast(`강력한 비밀번호를 ${res.result}칸에 입력했습니다. 가입을 마치면 키체인에 저장할지 묻습니다.`);
    else showToast('이 페이지에서 비밀번호 입력란을 찾지 못했습니다.', true);
  }
  // Button inside the address-bar key popover.
  $('#btn-keychain-fill')?.addEventListener('click', () => setTimeout(() => {
    const pop = $('#keychain-fill-popover');
    if (!pop || pop.classList.contains('hidden') || pop.querySelector('#btn-kc-generate')) return;
    const row = pop.querySelector('.home-links-row');
    const btn = document.createElement('button');
    btn.id = 'btn-kc-generate';
    btn.className = 'chip-btn accent';
    setUiHtml(btn, `${icon('key')}<span>강력한 비밀번호 생성해 입력</span>`);
    btn.addEventListener('click', () => { pop.classList.add('hidden'); fillGeneratedPassword(); });
    row?.prepend(btn);
  }, 0));

  ctx.registerSettingsExtra('autofill', {
    html: () => `
      <div class="apple-group-label">비밀번호 생성기</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text"><span class="apple-row-title">길이 <b id="pg-len-val">20</b></span><span class="apple-row-sub">이 컴퓨터의 안전한 난수로 만듭니다. 어디에도 전송되지 않습니다.</span></div>
          <input type="range" id="pg-len" min="12" max="48" value="20" aria-label="길이" />
        </div>
        <div class="apple-row">
          <span class="apple-row-title">특수문자 포함</span>
          <label class="ui-switch"><input type="checkbox" id="pg-sym" checked /><span class="ui-slider"></span></label>
        </div>
        <div class="apple-row">
          <code class="pg-out" id="pg-out" data-no-translate></code>
          <div class="apple-row-trailing"><button class="apple-pill-btn" id="pg-new">새로 만들기</button><button class="apple-pill-btn primary" id="pg-copy">복사</button></div>
        </div>
      </div>`,
    bind: (tab) => {
      const r = tab.slotEl;
      const out = r.querySelector('#pg-out');
      if (!out) return;
      const gen = () => { out.textContent = generatePassword(Number(r.querySelector('#pg-len').value), r.querySelector('#pg-sym').checked); r.querySelector('#pg-len-val').textContent = r.querySelector('#pg-len').value; };
      r.querySelector('#pg-len').addEventListener('input', gen);
      r.querySelector('#pg-sym').addEventListener('change', gen);
      r.querySelector('#pg-new').addEventListener('click', gen);
      r.querySelector('#pg-copy').addEventListener('click', async () => {
        await navigator.clipboard.writeText(out.textContent).catch(() => {});
        showToast('비밀번호를 복사했습니다. 30초 뒤 클립보드를 비웁니다.');
        setTimeout(() => window.veynx.clipboard?.clear?.().catch(() => {}), 30000);
      });
      gen();
    },
  });

  /* ==================== SETTINGS EXTRAS ==================== */
  ctx.registerSettingsExtra('general', {
    html: async () => {
      const def = await window.veynx.app.defaultBrowser().catch(() => ({ isDefault: false }));
      const upd = await window.veynx.updates.getStatus().catch(() => ({ state: 'idle' }));
      const ver = await window.veynx.app.getDisplayVersion().catch(() => '');
      const crash = await window.veynx.crash.info().catch(() => ({ reports: 0 }));
      const beta = us().updateChannel === 'beta';
      const updText = { checking: '확인 중...', downloading: `다운로드 중 ${upd.percent || 0}%`, ready: `유지보수 패치 설치 준비됨`, error: '확인 실패', dev: '개발 모드 (업데이트 꺼짐)' }[upd.state] || '최신 상태';
      return `
        <div class="apple-group-label">Tau</div>
        <div class="apple-group">
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title">기본 브라우저</span><span class="apple-row-sub">${def.isDefault ? 'Tau가 기본 브라우저입니다.' : '링크를 Tau로 열려면 기본 브라우저로 설정하세요. Windows 설정 창이 열립니다.'}</span></div>
            ${def.isDefault ? '' : '<button class="apple-pill-btn primary" id="x-make-default">기본 브라우저로 설정</button>'}
          </div>
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title"><span>업데이트</span> · <span data-tau-display-version>${escapeHtml(ver)}</span></span><span class="apple-row-sub">${escapeHtml(updText)} · 자동으로 확인하고, 다시 시작할 때 설치합니다.</span></div>
            <button class="apple-pill-btn" id="x-check-update">지금 확인</button>
          </div>
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title">베타 업데이트 받기</span><span class="apple-row-sub">새 기능을 먼저 받습니다. 불안정할 수 있습니다.</span></div>
            <label class="ui-switch"><input type="checkbox" id="x-beta" ${beta ? 'checked' : ''} /><span class="ui-slider"></span></label>
          </div>
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title">크래시 보고서</span><span class="apple-row-sub">오류 보고서 ${crash.reports || 0}개 · 이 컴퓨터에만 저장되고 전송되지 않습니다.</span></div>
            <button class="apple-pill-btn" id="x-crash-folder">폴더 열기</button>
          </div>
          <div class="apple-row">
            <span class="apple-row-title">변경 기록 · 개인정보 처리방침</span>
            <div class="apple-row-trailing"><button class="apple-pill-btn" id="x-changelog">변경 기록</button><button class="apple-pill-btn" id="x-privacy">개인정보</button></div>
          </div>
        </div>`;
    },
    bind: (tab) => {
      const r = tab.slotEl;
      r.querySelector('#x-make-default')?.addEventListener('click', async () => { await window.veynx.app.makeDefaultBrowser(); showToast('Windows 설정에서 웹 브라우저를 Tau로 선택하세요.'); });
      r.querySelector('#x-check-update')?.addEventListener('click', async () => { await window.veynx.updates.check(); setTimeout(() => renderTabSettingsSurface(tab), 1500); });
      r.querySelector('#x-beta')?.addEventListener('change', async (e) => { us().updateChannel = e.target.checked ? 'beta' : 'latest'; saveUserState(true); await window.veynx.updates.setChannel(us().updateChannel); showToast(e.target.checked ? '베타 업데이트를 받습니다.' : '안정 버전 업데이트만 받습니다.'); });
      r.querySelector('#x-crash-folder')?.addEventListener('click', () => window.veynx.crash.openFolder());
      r.querySelector('#x-changelog')?.addEventListener('click', () => createTab({ url: 'https://tau-browser.vercel.app/changelog' }));
      r.querySelector('#x-privacy')?.addEventListener('click', () => createTab({ url: 'https://tau-browser.vercel.app/privacy' }));
    },
  });

  ctx.registerSettingsExtra('security', {
    html: async () => {
      const bl = await window.veynx.blocklist.status().catch(() => ({ count: 0, fetchedAt: 0 }));
      const when = bl.fetchedAt ? new Date(bl.fetchedAt).toLocaleString(uiLocale()) : '아직 받지 않음';
      const list = us().clearOnExit || [];
      return `
        <div class="apple-group-label">추적기 목록</div>
        <div class="apple-group">
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title">자동 업데이트되는 차단 목록</span><span class="apple-row-sub">공개 목록(EasyPrivacy)의 추적 도메인 ${bl.count.toLocaleString(uiLocale())}개 · 마지막 업데이트 ${escapeHtml(when)}</span></div>
            <button class="apple-pill-btn" id="x-bl-refresh">지금 업데이트</button>
          </div>
        </div>
        <div class="apple-group-label">종료할 때 데이터를 삭제할 사이트</div>
        <div class="apple-group">
          ${list.length ? list.map((o) => `<div class="apple-row"><div class="apple-row-leading">${faviconImg(o)}<span class="apple-row-title" data-no-translate>${escapeHtml(o)}</span></div><button class="apple-pill-btn" data-x-coe="${escapeHtml(o)}">해제</button></div>`).join('')
            : '<div class="apple-row"><span class="apple-row-sub">없음 · 주소창 방패 버튼에서 사이트별로 켤 수 있습니다.</span></div>'}
        </div>`;
    },
    bind: (tab) => {
      const r = tab.slotEl;
      r.querySelector('#x-bl-refresh')?.addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        const res = await window.veynx.blocklist.refresh();
        showToast(res.ok ? `추적기 목록을 업데이트했습니다 (${res.count}개).` : '목록을 받지 못했습니다. 네트워크를 확인하세요.', !res.ok);
        renderTabSettingsSurface(tab);
      });
      for (const b of r.querySelectorAll('[data-x-coe]')) b.addEventListener('click', () => { us().clearOnExit = (us().clearOnExit || []).filter((o) => o !== b.dataset.xCoe); saveUserState(true); renderTabSettingsSurface(tab); });
    },
  });

  let browsersCache = null;
  ctx.registerSettingsExtra('profile', {
    html: async () => {
      browsersCache = await window.veynx.browsers.scan().catch(() => []);
      const others = browsersCache.filter((b) => b.id !== 'chrome');
      return `
        <div class="apple-group-label">다른 브라우저에서 가져오기</div>
        <div class="apple-group">
          ${others.length ? `
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title">브라우저 · 프로필</span><span class="apple-row-sub">북마크와 방문 기록을 가져옵니다. Edge·Whale·Brave는 로그인 사이트 목록도 가져옵니다.</span></div>
            <select class="select-input" id="x-imp-src">${others.map((b) => b.profiles.map((p) => `<option value="${escapeHtml(b.id)}|${escapeHtml(p.dirName)}">${escapeHtml(b.label)} · ${escapeHtml(p.name)}</option>`).join('')).join('')}</select>
          </div>
          <div class="apple-row"><span class="apple-row-sub" id="x-imp-result"></span><button class="apple-pill-btn primary" id="x-imp-go">가져오기</button></div>`
          : '<div class="apple-row"><span class="apple-row-sub">이 PC에서 Edge, Whale, Brave, Firefox 데이터를 찾지 못했습니다.</span></div>'}
        </div>`;
    },
    bind: (tab) => {
      const r = tab.slotEl;
      r.querySelector('#x-imp-go')?.addEventListener('click', async (e) => {
        const [browser, profileDir] = r.querySelector('#x-imp-src').value.split('|');
        e.currentTarget.disabled = true;
        const res = await window.veynx.chromeImport.importProfile({ browser, profileDir, importBookmarks: true, importHistory: true, importLogins: browser !== 'firefox', importAutofill: false });
        if (res?.ok) {
          if (res.userState) state.userState = res.userState;
          renderBookmarksBar();
          showToast(`가져오기 완료: 북마크 ${res.counts.bookmarks}개 · 기록 ${res.counts.history}개`);
        } else {
          showToast(res?.error || '가져오기 실패', true);
        }
        renderTabSettingsSurface(tab);
      });
    },
  });

  /* ==================== DEVELOPER: NETWORK, DEVICES, AUTO-RELOAD ==================== */
  let netTimer = 0;
  async function renderNetLog() {
    const panel = $('#devpanel-network');
    if (!panel || panel.classList.contains('hidden') || $('#dev-drawer')?.classList.contains('hidden')) return;
    const tab = getActiveTab();
    const listEl = $('#netlog-list');
    if (!tab?.webContentsId) { setUiHtml(listEl, '<p class="tau-empty">웹페이지 탭에서 요청을 볼 수 있습니다.</p>'); $('#netlog-summary').textContent = ''; return; }
    const rows = await window.veynx.netlog.get(tab.webContentsId).catch(() => []);
    const f = ($('#netlog-filter').value || '').toLowerCase();
    const errOnly = $('#netlog-errors').checked;
    const shown = rows.filter((r) => (!f || r.url.toLowerCase().includes(f)) && (!errOnly || r.error || r.status >= 400)).slice(-200).reverse();
    const failed = rows.filter((r) => r.error || r.status >= 400).length;
    $('#netlog-summary').textContent = `요청 ${rows.length}개 · 실패 ${failed}개`;
    setUiHtml(listEl, shown.map((r) => {
      let name = r.url;
      try { const u = new URL(r.url); name = (u.pathname.split('/').pop() || u.host) + u.search.slice(0, 40); } catch {}
      const bad = r.error || r.status >= 400;
      return `<div class="netlog-row ${bad ? 'bad' : ''}" role="button" tabindex="0" data-net-ts="${r.ts}" data-net-url="${escapeHtml(r.url)}" title="${escapeHtml(r.url)}" data-no-translate>
        <span class="nl-status">${r.error ? 'ERR' : r.status}</span><span class="nl-method">${escapeHtml(r.method || '')}</span>
        <span class="nl-name">${escapeHtml(name)}</span><span class="nl-type">${escapeHtml(r.type || '')}</span>
        <span class="nl-ms">${r.fromCache ? 'cache' : r.ms != null ? `${r.ms}ms` : ''}</span></div>`;
    }).join('') || '<p class="tau-empty">아직 기록된 요청이 없습니다. 페이지를 새로고침해 보세요.</p>');
  }
  for (const b of $$('.dtab')) b.addEventListener('click', () => { clearInterval(netTimer); if (b.dataset.devtab === 'network') { renderNetLog(); netTimer = setInterval(renderNetLog, 1500); } });
  $('#netlog-filter')?.addEventListener('input', renderNetLog);
  $('#netlog-errors')?.addEventListener('change', renderNetLog);
  $('#btn-netlog-clear')?.addEventListener('click', async () => { const t = getActiveTab(); if (t?.webContentsId) await window.veynx.netlog.clear(t.webContentsId); renderNetLog(); });

  for (const b of $$('[data-device]')) {
    b.addEventListener('click', async () => {
      const tab = getActiveTab();
      if (!tab?.webContentsId) { showToast('웹페이지 탭에서 사용할 수 있습니다.', true); return; }
      await window.veynx.wc.emulateDevice(tab.webContentsId, b.dataset.device || null);
      for (const x of $$('[data-device]')) x.classList.toggle('accent', x === b && Boolean(b.dataset.device));
      showToast(b.dataset.device ? `${b.textContent.split('·')[0].trim()} 화면으로 보는 중입니다.` : '기기 미리보기를 껐습니다.');
    });
  }

  const autoReload = new Map(); // tabId -> last fingerprint
  const isLocal = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//i.test(url || '');
  $('#toggle-autoreload')?.addEventListener('change', (e) => {
    const tab = getActiveTab();
    if (!tab?.webContentsId || !isLocal(tab.url)) { e.target.checked = false; showToast('localhost 페이지에서만 사용할 수 있습니다.', true); return; }
    if (e.target.checked) { autoReload.set(tab.id, null); showToast('파일이 바뀌면 이 탭을 새로고침합니다.'); }
    else autoReload.delete(tab.id);
  });
  setInterval(async () => {
    for (const [tabId, prev] of autoReload) {
      const tab = state.tabs.find((t) => t.id === tabId);
      if (!tab || !tab.webContentsId || !isLocal(tab.url)) { autoReload.delete(tabId); continue; }
      if (tab.loading) continue;
      const res = await window.veynx.wc.executeJs(
        tab.webContentsId,
        "fetch(location.href,{cache:'no-store'}).then(async r=>{const et=r.headers.get('etag')||r.headers.get('last-modified')||'';if(et)return 'hdr:'+et;const raw=await r.text();const norm=raw.replace(/nonce=[\"'][^\"']*[\"']/gi,'').replace(/(csrf[^\"'=]*[\"':=]+)[^\"'\\s,}]+/gi,'$1').replace(/\\b1[6-9]\\d{11}\\b/g,'');let h=0;for(let i=0;i<norm.length;i++)h=(h*31+norm.charCodeAt(i))|0;return norm.length+':'+h;}).catch(()=>'')"
      ).catch(() => null);
      const fp = res?.ok ? res.result : '';
      if (!fp) continue;
      if (prev && prev !== fp) tab.webviewEl?.reload();
      autoReload.set(tabId, fp);
    }
  }, 1500);
  // Reflect the switch for whichever tab is active when the drawer opens.
  $('#btn-dev-drawer')?.addEventListener('click', () => { const t = getActiveTab(); const sw = $('#toggle-autoreload'); if (sw) sw.checked = Boolean(t && autoReload.has(t.id)); });

  /* ==================== KEYBOARD + ACCESSIBILITY ==================== */
  window.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); e.stopImmediatePropagation(); createTab({ url: 'tau://history' }); return; }
    if (ctrl && e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); e.stopImmediatePropagation(); createTab({ url: 'tau://bookmarks' }); return; }
    // Arrow keys move through open menus.
    const menu = !$('#mm-submenu')?.classList.contains('hidden') && document.activeElement?.closest?.('#mm-submenu') ? $('#mm-submenu')
      : !$('#main-menu-popover')?.classList.contains('hidden') ? $('#main-menu-popover .mm-scroll') : null;
    if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const items = [...menu.querySelectorAll('.mm-item')].filter((x) => x.offsetParent);
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? items[(i + 1) % items.length] : items[(i - 1 + items.length) % items.length];
      next.focus();
    } else if (menu && e.key === 'ArrowRight' && document.activeElement?.matches?.('.mm-has-sub')) {
      document.activeElement.click();
      setTimeout(() => $('#mm-submenu .mm-item')?.focus(), 30);
    } else if (e.key === 'ArrowLeft' && document.activeElement?.closest?.('#mm-submenu')) {
      $('#main-menu-popover .mm-has-sub.active')?.focus();
    }
  }, true);
  $('#btn-main-menu')?.addEventListener('click', () => setTimeout(() => { if (!$('#main-menu-popover').classList.contains('hidden')) $('#main-menu-popover .mm-item')?.focus(); }, 30));

  // Icon-only buttons get an accessible name from their tooltip.
  const labelButtons = (root = document) => {
    for (const b of root.querySelectorAll('button:not([aria-label]), [role="button"]:not([aria-label])')) {
      if (!b.textContent.trim() && b.title) b.setAttribute('aria-label', b.title);
    }
  };
  labelButtons();
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; labelButtons(); }); })
    .observe(document.body, { childList: true, subtree: true });

  // Respect the OS "reduce motion" setting.
  const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const applyRm = () => document.body.classList.toggle('os-reduced-motion', rm.matches);
  rm.addEventListener('change', applyRm);
  applyRm();

  return { generatePassword };
}
