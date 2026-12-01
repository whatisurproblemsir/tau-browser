import { setUiHtml } from '../ui-html.mjs';
// Tau 1.4 features: maximum security mode UI, downloads page, tab search,
// automatic tab archive, crash recovery, backup/restore, profiles, storage
// inspector, console AI explain, request replay and the "what's new" page.

const WHATS_NEW = [
  ['shield', {
    ko: ['Minor Security Update', 'Tor → 출구 프록시 2단 체이닝과 브라우저 지문 자연화(봇 오탐 감소), CRX3 서명·SSRF 차단을 추가했습니다.'],
    en: ['Minor Security Update', 'Added Tor-to-exit-proxy chaining, natural browser fingerprint alignment, CRX3 signature verification, and SSRF blocks.'],
    ja: ['Minor Security Update', 'Tor → 出口プロキシの2段チェーニング、ブラウザ指紋の自然化、CRX3 署名検証、SSRF 対策を追加しました。'],
    zh: ['Minor Security Update', '新增 Tor → 出口代理两段链式路由、浏览器指纹自然化、CRX3 签名验证与 SSRF 防护。'],
    es: ['Minor Security Update', 'Se añadió encadenamiento Tor → proxy de salida, ajuste natural de huella, verificación CRX3 y bloqueo SSRF.'],
    de: ['Minor Security Update', 'Tor-zu-Exit-Proxy-Chaining, natürlichere Browser-Fingerprints, CRX3-Signaturprüfung und SSRF-Schutz hinzugefügt.'],
  }],
  ['vault', {
    ko: ['Showcase Vault 모드', '일반 탭과 저장소가 분리된 Vault 창을 선택해서 열 수 있습니다.'],
    en: ['Showcase Vault modes', 'Open a regular tab or a Vault window with isolated storage.'],
    ja: ['Showcase Vault モード', '通常タブまたはストレージが分離された Vault ウィンドウを選択して開けます。'],
    zh: ['Showcase Vault 模式', '可选择打开普通标签页或存储隔离的 Vault 窗口。'],
    es: ['Modos Vault en Showcase', 'Abre una pestaña normal o una ventana Vault con almacenamiento aislado.'],
    de: ['Showcase Vault-Modi', 'Öffne einen normalen Tab oder ein Vault-Fenster mit getrenntem Speicher.'],
  }],
  ['split', {
    ko: ['탭 고정과 분리', '현재 창에 탭을 고정하거나 독립된 새 창을 엽니다.'],
    en: ['Pin or detach tabs', 'Pin a tab in the current window or open a separate window.'],
    ja: ['タブの固定と分離', '現在のウィンドウにタブを固定したり、独立した新しいウィンドウで開いたりできます。'],
    zh: ['固定与分离标签页', '可将标签页固定在当前窗口，或在新独立窗口中打开。'],
    es: ['Fijar o separar pestañas', 'Fija una pestaña en la ventana actual o ábrela en una ventana separada.'],
    de: ['Tabs anheften oder lösen', 'Hefte einen Tab im aktuellen Fenster an oder öffne ihn in einem eigenen Fenster.'],
  }],
  ['moon', {
    ko: ['Start 화면의 밤하늘', '시간대에 맞는 인사말과 밤의 실제 달 위상을 표시합니다.'],
    en: ['The night sky on Start', 'Start follows your local time and shows the current lunar phase at night.'],
    ja: ['スタート画面の夜空', '時間帯に合わせた挨拶と、夜の実際の月齢を表示します。'],
    zh: ['起始页的夜空', '根据本地时间显示问候语，并在夜晚展示当前月相。'],
    es: ['El cielo nocturno en Inicio', 'Inicio sigue tu hora local y muestra la fase lunar actual por la noche.'],
    de: ['Nachthimmel auf Start', 'Start passt sich deiner Ortszeit an und zeigt nachts die aktuelle Mondphase.'],
  }],
];

export function installTau14(ctx) {
  const { state, $, $$, icon, escapeHtml, showToast, uiLocale, createTab, getActiveTab, setActiveTab, navigateTab, closeTab, saveUserState, openSettingsTab, renderTabSettingsSurface, closeAllFloatingPopovers, faviconImg, siteHost, isInternalUrl } = ctx;
  const us = () => state.userState;
  const when = (iso) => (iso ? new Date(iso).toLocaleString(uiLocale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const size = (n) => {
    if (!n) return '';
    const u = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
  };

  // A small modal used for confirmations and short forms.
  ctx.exposeModal?.((opts) => modal(opts));
  function modal({ title, bodyHtml, actions }) {
    document.querySelector('#tau-modal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'tau-modal';
    wrap.className = 'tau-modal';
    setUiHtml(wrap, `<div class="tau-modal-box" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <h2>${escapeHtml(title)}</h2><div class="tau-modal-body">${bodyHtml}</div>
      <div class="tau-modal-actions">${actions.map((a, i) => `<button class="${a.primary ? 'apple-pill-btn primary' : 'chip-btn'}" data-modal="${i}">${escapeHtml(a.label)}</button>`).join('')}</div></div>`);
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    for (const b of wrap.querySelectorAll('[data-modal]')) {
      b.addEventListener('click', async () => {
        const a = actions[Number(b.dataset.modal)];
        const keep = await a.run?.(wrap);
        if (keep !== true) close();
      });
    }
    wrap.querySelector('input, [data-modal]')?.focus();
    return wrap;
  }

  /* ==================== MAXIMUM SECURITY MODE ==================== */
  const LOCK_ITEMS = [
    '자바스크립트 최적화 컴파일러(JIT)·웹어셈블리·WebGL·WebGPU를 끕니다',
    '카메라·마이크·위치·알림·클립보드 요청을 묻지 않고 모두 차단합니다',
    '암호화되지 않은 연결(http)과 위험 목록 사이트는 예외 없이 막습니다',
    '다른 사이트의 쿠키·글꼴을 막고, WebRTC의 비프록시 UDP 연결을 제한합니다',
    '웹 연결은 Tor를 사용합니다. 연결이 끊기면 웹 요청을 차단합니다. 처음에는 일반 모드의 Vault에서 Tor를 한 번 연결하세요.',
    '확장 프로그램·PDF 내장 보기·자동 완성을 끄고, 실행 파일 다운로드를 차단합니다',
    'AI·번역·검색어 제안·날씨처럼 정보를 밖으로 보내는 기능을 끕니다',
    '방문 기록과 세션을 남기지 않고, 종료할 때 쿠키·캐시·클립보드를 지웁니다',
    '암호화되지 않은 DNS를 쓰지 않고, Tau 창의 화면 캡처를 막습니다',
  ];

  function confirmLockdown(enable) {
    modal({
      title: enable ? '최고 보안 모드를 켤까요?' : '최고 보안 모드를 끌까요?',
      bodyHtml: enable
        ? `<ul class="lock-list">${LOCK_ITEMS.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
           <p class="lock-note">일부 사이트는 느려지거나 제대로 보이지 않을 수 있습니다. 설정을 적용하려면 Tau가 다시 시작됩니다.</p>`
        : '<p class="lock-note">Tau가 다시 시작되고 일반 보호 수준으로 돌아갑니다.</p>',
      actions: [
        { label: '취소' },
        {
          label: enable ? '켜고 다시 시작' : '끄고 다시 시작',
          primary: true,
          run: async () => {
            saveUserState(true);
            const res = await window.veynx.lockdown.set(enable);
            if (res?.ok && res.restart) showToast('Tau를 다시 시작합니다...');
          },
        },
      ],
    });
  }

  function applyLockdownUi() {
    const on = Boolean(state.lockdown);
    document.body.classList.toggle('lockdown', on);
    $('#btn-lockdown-pill')?.classList.toggle('hidden', !on);
    const label = $('#mm-lockdown-state');
    if (label) { label.textContent = on ? '켜짐' : '꺼짐'; label.classList.toggle('on', on); }
  }
  applyLockdownUi();
  $('#btn-lockdown-pill')?.addEventListener('click', () => openSettingsTab('security'));

  ctx.registerSettingsExtra('security', {
    top: true,
    html: () => `
      <div class="lock-card ${state.lockdown ? 'on' : ''}">
        <div class="lock-card-icon">${icon('lock')}</div>
        <div class="lock-card-text">
          <strong>최고 보안 모드</strong>
          <span>${state.lockdown ? '켜져 있습니다. 가장 강한 보호가 적용 중입니다.' : '민감한 작업을 할 때 켜세요. 속도와 호환성을 조금 포기하고 공격받을 수 있는 부분을 크게 줄입니다.'}</span>
        </div>
        <button class="apple-pill-btn ${state.lockdown ? '' : 'primary'}" id="x-lockdown">${state.lockdown ? '끄기' : '켜기'}</button>
      </div>
      <details class="lock-details"><summary>무엇이 달라지나요?</summary><ul class="lock-list">${LOCK_ITEMS.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
      <p class="lock-note">어떤 브라우저도 완벽하지는 않습니다. 이미 PC에 있는 악성 프로그램이나 아직 알려지지 않은 취약점까지 막지는 못합니다.</p></details>`,
    bind: (tab) => tab.slotEl.querySelector('#x-lockdown')?.addEventListener('click', () => confirmLockdown(!state.lockdown)),
  });

  /* ==================== SAFETY: threat list + leaked passwords ==================== */
  ctx.registerSettingsExtra('security', {
    html: async () => {
      const s = await window.veynx.safety.status().catch(() => ({ count: 0, fetchedAt: 0 }));
      const at = s.fetchedAt ? new Date(s.fetchedAt).toLocaleString(uiLocale()) : '아직 받지 않음';
      return `
        <div class="apple-group-label">위험 사이트 차단</div>
        <div class="apple-group">
          <div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title">피싱·악성코드 사이트 목록</span><span class="apple-row-sub">공개 목록의 위험 주소 ${s.count.toLocaleString(uiLocale())}개 · 마지막 업데이트 ${escapeHtml(at)}</span></div>
            <button class="apple-pill-btn" id="x-threat-refresh">지금 업데이트</button>
          </div>
        </div>`;
    },
    bind: (tab) => tab.slotEl.querySelector('#x-threat-refresh')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      const r = await window.veynx.safety.refresh();
      showToast(r.ok ? `위험 사이트 목록을 업데이트했습니다 (${r.count}개).` : '목록을 받지 못했습니다. 네트워크를 확인하세요.', !r.ok);
      renderTabSettingsSurface(tab);
    }),
  });

  let leakHtml = '';
  ctx.registerSettingsExtra('autofill', {
    html: () => `
      <div class="apple-group-label">유출 비밀번호 확인</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text"><span class="apple-row-title">저장한 비밀번호가 유출됐는지 확인</span><span class="apple-row-sub">비밀번호는 보내지 않습니다. 암호화 지문의 앞 5글자만 Have I Been Pwned에 보내 비교합니다.</span></div>
          <button class="apple-pill-btn primary" id="x-leak-check">확인</button>
        </div>
        <div id="x-leak-result">${leakHtml}</div>
      </div>`,
    bind: (tab) => tab.slotEl.querySelector('#x-leak-check')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const box = tab.slotEl.querySelector('#x-leak-result');
      setUiHtml(box, '<div class="apple-row"><span class="apple-row-sub">확인하는 중...</span></div>');
      const r = await window.veynx.safety.checkLeaks();
      leakHtml = '';
      if (r.authFailed) leakHtml = '<div class="apple-row"><span class="apple-row-sub">본인 확인이 취소되었거나 실패했습니다.</span></div>';
      else if (!r.ok) leakHtml = '<div class="apple-row"><span class="apple-row-sub">확인하지 못했습니다. 네트워크를 확인하세요.</span></div>';
      else if (!r.checked) leakHtml = '<div class="apple-row"><span class="apple-row-sub">확인할 비밀번호가 없습니다.</span></div>';
      else if (!r.leaked.length) leakHtml = `<div class="apple-row"><span class="status-badge ok">안전</span><span class="apple-row-sub">비밀번호 ${r.checked}개 중 유출 목록에 있는 것이 없습니다.</span></div>`;
      else leakHtml = r.leaked.map((l) => `<div class="apple-row"><div class="apple-row-text"><span class="apple-row-title" data-no-translate>${escapeHtml(l.site)} · ${escapeHtml(l.username)}</span><span class="apple-row-sub">유출 목록에서 ${l.count.toLocaleString(uiLocale())}번 발견됐습니다. 지금 바꾸세요.</span></div><span class="status-badge err">유출</span></div>`).join('');
      setUiHtml(box, leakHtml);
      btn.disabled = false;
    }),
  });

  window.veynx.safety.onDownloadBlocked((p) => {
    const why = p.reason === 'threat' ? '위험 목록에 있는 주소라서 다운로드를 막았습니다.' : p.reason === 'lockdown' ? '최고 보안 모드라서 실행 파일 다운로드를 막았습니다.' : '다운로드를 받지 않았습니다.';
    showToast(why, p.reason !== 'user');
  });

  /* ==================== DOWNLOADS PAGE ==================== */
  let dlQuery = '';
  async function renderDownloads(tab) {
    const all = await window.veynx.downloadHistory.list().catch(() => []);
    const q = dlQuery.trim().toLowerCase();
    const items = q ? all.filter((d) => `${d.filename} ${d.url}`.toLowerCase().includes(q)) : all;
    const status = (d) => (d.scan === 'threat' ? '바이러스 발견 · 삭제됨' : d.blocked ? '차단됨' : d.scan === 'scanning' ? '바이러스 검사 중' : d.scan === 'unavailable' ? '백신 검사 불가' : d.state !== 'completed' ? '완료되지 않음' : d.exists ? size(d.totalBytes) : '파일이 없음');
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface tau-page">
        <header class="tau-page-head">
          <div><h1>다운로드</h1><p>${all.length ? `기록 ${all.length}개 · 보안탭에서 받은 파일은 남기지 않습니다` : '아직 다운로드한 파일이 없습니다.'}</p></div>
          <div class="tau-page-actions"><button class="chip-btn danger" id="dl-clear" ${all.length ? '' : 'disabled'}>기록 전체 삭제</button></div>
        </header>
        <label class="tau-search">${icon('search')}<input id="dl-search" type="search" placeholder="다운로드 검색" value="${escapeHtml(dlQuery)}" aria-label="다운로드 검색" /></label>
        ${items.map((d) => `
          <div class="tau-row dl-row ${d.blocked ? 'blocked' : ''}">
            <span class="tau-fav">${icon(d.risky ? 'shield' : 'download')}</span>
            <div class="tau-link" data-no-translate><strong>${escapeHtml(d.filename)}</strong><span>${escapeHtml(siteHost(d.url) || d.url.slice(0, 80))}</span></div>
            <span class="tau-time">${escapeHtml(when(d.finishedAt || d.startedAt))}</span>
            <span class="dl-status">${escapeHtml(status(d))}</span>
            ${d.exists ? `<button class="chip-btn" data-dl-open="${escapeHtml(d.id)}">${d.risky ? '폴더에서 보기' : '열기'}</button>` : ''}
            ${/^https?:/i.test(d.url) && !d.blocked ? `<button class="chip-btn" data-dl-again="${escapeHtml(d.id)}">다시 받기</button>` : ''}
            <button class="icon-btn xs" data-dl-remove="${escapeHtml(d.id)}" title="이 기록 삭제" aria-label="이 기록 삭제">${icon('close')}</button>
          </div>`).join('') || (q ? '<p class="tau-empty">검색 결과가 없습니다.</p>' : '')}
      </div>`);
    const r = tab.slotEl;
    const search = r.querySelector('#dl-search');
    search.addEventListener('input', async () => { dlQuery = search.value; await renderDownloads(tab); const s = tab.slotEl.querySelector('#dl-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); });
    r.querySelector('#dl-clear').addEventListener('click', async () => { await window.veynx.downloadHistory.clear(); renderDownloads(tab); });
    for (const b of r.querySelectorAll('[data-dl-open]')) b.addEventListener('click', () => window.veynx.downloadHistory.open(b.dataset.dlOpen));
    for (const b of r.querySelectorAll('[data-dl-again]')) b.addEventListener('click', async () => { await window.veynx.downloadHistory.again(b.dataset.dlAgain); showToast('다시 다운로드합니다.'); setTimeout(() => renderDownloads(tab), 2500); });
    for (const b of r.querySelectorAll('[data-dl-remove]')) b.addEventListener('click', async () => { await window.veynx.downloadHistory.remove(b.dataset.dlRemove); renderDownloads(tab); });
  }
  ctx.registerInternalPage('downloads', { title: () => '다운로드', render: renderDownloads });
  window.veynx.downloads?.onCompleted?.(() => setTimeout(() => { const t = getActiveTab(); if (t?.url === 'tau://downloads') renderDownloads(t); }, 400));

  /* ==================== TAB SEARCH (Ctrl+Shift+A) ==================== */
  function openTabSearch() {
    closeAllFloatingPopovers();
    const entries = () => [
      ...state.tabs.map((t) => ({ kind: 'open', id: t.id, title: t.title || t.url, url: t.url, vault: t.isVault })),
      ...(state.closedTabs || []).map((t) => ({ kind: 'closed', title: t.title, url: t.url })),
      ...(us().tabArchive || []).map((t) => ({ kind: 'archived', title: t.title, url: t.url })),
    ];
    const KIND = { open: '열림', closed: '닫음', archived: '보관' };
    let sel = 0;
    let list = [];
    const wrap = modal({ title: '탭 검색', bodyHtml: '<input class="text-input" id="ts-input" type="search" placeholder="제목이나 주소 검색" autocomplete="off" /><div class="ts-list" id="ts-list"></div>', actions: [{ label: '닫기' }] });
    wrap.classList.add('tab-search');
    const input = wrap.querySelector('#ts-input');
    const box = wrap.querySelector('#ts-list');
    const go = (i) => {
      const it = list[i];
      if (!it) return;
      wrap.remove();
      if (it.kind === 'open') setActiveTab(it.id);
      else {
        createTab({ url: it.url });
        if (it.kind === 'archived') { us().tabArchive = (us().tabArchive || []).filter((a) => a.url !== it.url); saveUserState(); }
      }
    };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      list = entries().filter((e) => !q || `${e.title} ${e.url}`.toLowerCase().includes(q)).slice(0, 50);
      sel = Math.min(sel, Math.max(0, list.length - 1));
      setUiHtml(box, list.map((e, i) => `<button class="ts-row ${i === sel ? 'sel' : ''}" data-ts="${i}">
        ${e.vault ? icon('vault') : isInternalUrl(e.url) ? icon('globe') : faviconImg(e.url)}
        <span data-no-translate><strong>${escapeHtml(e.title)}</strong><em>${escapeHtml(e.url)}</em></span><small>${KIND[e.kind]}</small></button>`).join('') || '<p class="tau-empty">검색 결과가 없습니다.</p>');
      for (const b of box.querySelectorAll('[data-ts]')) b.addEventListener('click', () => go(Number(b.dataset.ts)));
      box.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
    };
    input.addEventListener('input', () => { sel = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(list.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { go(sel); e.preventDefault(); }
    });
    draw();
    input.focus();
  }

  /* ==================== AUTOMATIC TAB ARCHIVE ==================== */
  async function archiveStaleTabs() {
    const days = Number(us().tabArchiveDays || 0);
    if (!days || state.lockdown) return 0;
    const cutoff = Date.now() - days * 86400000;
    const stale = state.tabs.filter((t) => t.id !== state.activeTabId && !t.pinned && !t.isVault && !t.muted && !(state.paneTabIds || []).includes(t.id) && !isInternalUrl(t.url) && (t.lastActiveAt || Date.now()) < cutoff);
    for (const t of stale) {
      us().tabArchive = [{ title: t.title || t.url, url: t.url, archivedAt: new Date().toISOString() }, ...(us().tabArchive || []).filter((a) => a.url !== t.url)].slice(0, 300);
      await closeTab(t.id);
    }
    if (stale.length) { saveUserState(true); showToast(`오래 안 본 탭 ${stale.length}개를 보관함으로 옮겼습니다.`); }
    return stale.length;
  }
  setTimeout(archiveStaleTabs, 20000);
  setInterval(archiveStaleTabs, 10 * 60 * 1000);

  function renderArchive(tab) {
    const list = us().tabArchive || [];
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface tau-page">
        <header class="tau-page-head"><div><h1>보관한 탭</h1><p>${list.length ? `보관한 탭 ${list.length}개` : '보관한 탭이 없습니다. 설정 → 탭에서 자동 보관 기간을 고를 수 있습니다.'}</p></div>
          <div class="tau-page-actions"><button class="chip-btn danger" id="ar-clear" ${list.length ? '' : 'disabled'}>전체 삭제</button></div></header>
        ${list.map((a, i) => `<div class="tau-row"><span class="tau-fav">${faviconImg(a.url)}</span>
          <button class="tau-link" data-ar-open="${i}" data-no-translate><strong>${escapeHtml(a.title)}</strong><span>${escapeHtml(siteHost(a.url))}</span></button>
          <span class="tau-time">${escapeHtml(when(a.archivedAt))}</span>
          <button class="icon-btn xs" data-ar-del="${i}" title="삭제" aria-label="삭제">${icon('close')}</button></div>`).join('')}
      </div>`);
    tab.slotEl.querySelector('#ar-clear').addEventListener('click', () => { us().tabArchive = []; saveUserState(true); renderArchive(tab); });
    for (const b of tab.slotEl.querySelectorAll('[data-ar-open]')) b.addEventListener('click', () => { const [a] = (us().tabArchive || []).splice(Number(b.dataset.arOpen), 1); saveUserState(true); if (a) navigateTab(tab.id, a.url); });
    for (const b of tab.slotEl.querySelectorAll('[data-ar-del]')) b.addEventListener('click', () => { (us().tabArchive || []).splice(Number(b.dataset.arDel), 1); saveUserState(true); renderArchive(tab); });
  }
  ctx.registerInternalPage('archive', { title: () => '보관한 탭', render: renderArchive });

  ctx.registerSettingsExtra('tabs', {
    html: () => `
      <div class="apple-group-label">탭 자동 보관</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text"><span class="apple-row-title">오래 안 본 탭 보관</span><span class="apple-row-sub">고정한 탭, 소리 나는 탭, 보안탭은 보관하지 않습니다.</span></div>
          <select class="select-input" id="x-archive-days">${[[0, '사용 안 함'], [1, '1일'], [3, '3일'], [7, '7일'], [14, '14일'], [30, '30일']].map(([v, l]) => `<option value="${v}" ${Number(us().tabArchiveDays || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="apple-row"><span class="apple-row-title">보관한 탭 ${(us().tabArchive || []).length}개</span><button class="apple-pill-btn" id="x-open-archive">보관함 열기</button></div>
      </div>`,
    bind: (tab) => {
      tab.slotEl.querySelector('#x-archive-days')?.addEventListener('change', (e) => { us().tabArchiveDays = Number(e.target.value); saveUserState(true); archiveStaleTabs(); });
      tab.slotEl.querySelector('#x-open-archive')?.addEventListener('click', () => createTab({ url: 'tau://archive' }));
    },
  });

  /* ==================== SESSION SAVE + CRASH RECOVERY ==================== */
  let lastSig = '';
  setInterval(() => {
    const sig = state.tabs.filter((t) => !t.isVault).map((t) => `${t.url}|${t.pinned ? 1 : 0}`).join('\n');
    if (sig !== lastSig) { lastSig = sig; saveUserState(); }
  }, 4000);

  window.veynx.session.previousCrash().then((crashed) => {
    const prev = (state.prevSessionTabs || []).filter((p) => p.url);
    if (!crashed || !prev.length || us().startupAction === 'restore' || state.lockdown) return;
    const bar = document.createElement('div');
    bar.className = 'restore-bar';
    bar.setAttribute('role', 'alert');
    setUiHtml(bar, `<span>Tau가 비정상 종료됐습니다. 탭 ${prev.length}개를 복원할까요?</span><button class="apple-pill-btn primary" id="rs-yes">복원</button><button class="chip-btn" id="rs-no">닫기</button>`);
    document.body.appendChild(bar);
    bar.querySelector('#rs-yes').addEventListener('click', () => { bar.remove(); prev.forEach((p, i) => createTab({ url: p.url, workspace: p.workspace, pinned: Boolean(p.pinned), activate: i === 0 })); });
    bar.querySelector('#rs-no').addEventListener('click', () => bar.remove());
  }).catch(() => {});

  /* ==================== BACKUP / RESTORE ==================== */
  ctx.registerSettingsExtra('general', {
    html: () => `
      <div class="apple-group-label">백업 및 복원</div>
      <div class="apple-group">
        <div class="apple-row">
          <div class="apple-row-text"><span class="apple-row-title">백업 파일 만들기</span><span class="apple-row-sub">북마크, 설정, 레일 사이트, 사이트 권한을 암호로 잠근 파일(AES-256)로 저장합니다.</span></div>
          <button class="apple-pill-btn" id="x-backup">백업</button>
        </div>
        <div class="apple-row">
          <div class="apple-row-text"><span class="apple-row-title">백업에서 복원</span><span class="apple-row-sub">북마크는 합치고 설정은 백업 내용으로 바꿉니다.</span></div>
          <button class="apple-pill-btn" id="x-restore">복원</button>
        </div>
      </div>`,
    bind: (tab) => {
      tab.slotEl.querySelector('#x-backup')?.addEventListener('click', () => modal({
        title: '백업 파일 만들기',
        bodyHtml: `<p class="lock-note">백업 암호는 10자 이상이어야 합니다. 암호를 잊으면 백업을 열 수 없습니다.</p>
          <input class="text-input" id="bk-pw" type="password" placeholder="백업 암호 (10자 이상)" autocomplete="new-password" />
          <input class="text-input" id="bk-pw2" type="password" placeholder="암호 다시 입력" autocomplete="new-password" />
          <label class="bk-check"><input type="checkbox" id="bk-history" /> 방문 기록 포함</label>
          <label class="bk-check"><input type="checkbox" id="bk-passwords" ${state.lockdown ? 'disabled' : ''} /> 저장한 비밀번호 포함</label>`,
        actions: [{ label: '취소' }, {
          label: '저장',
          primary: true,
          run: async (w) => {
            const a = w.querySelector('#bk-pw').value;
            if (a.length < 10) { showToast('백업 암호는 10자 이상이어야 합니다.', true); return true; }
            if (a !== w.querySelector('#bk-pw2').value) { showToast('암호가 서로 다릅니다.', true); return true; }
            saveUserState(true);
            const r = await window.veynx.backup.exportFile({ passphrase: a, includeHistory: w.querySelector('#bk-history').checked, includePasswords: w.querySelector('#bk-passwords').checked && !state.lockdown });
            if (r.ok) showToast(`백업했습니다: 북마크 ${r.bookmarks}개`);
            else if (r.authFailed) showToast('본인 확인이 취소되었거나 실패했습니다.', true);
            else if (!r.canceled) showToast('백업하지 못했습니다.', true);
            return false;
          },
        }],
      }));
      tab.slotEl.querySelector('#x-restore')?.addEventListener('click', () => modal({
        title: '백업에서 복원',
        bodyHtml: '<input class="text-input" id="rs-pw" type="password" placeholder="백업 암호" autocomplete="off" />',
        actions: [{ label: '취소' }, {
          label: '파일 선택',
          primary: true,
          run: async (w) => {
            const r = await window.veynx.backup.importFile({ passphrase: w.querySelector('#rs-pw').value });
            if (r.canceled) return false;
            if (!r.ok) { showToast(r.error === 'wrong-password' ? '암호가 틀렸거나 파일이 손상됐습니다.' : 'Tau 백업 파일이 아닙니다.', true); return true; }
            state.userState = r.userState;
            ctx.applyLanguage(state.userState.language || ctx.getLanguage(), false);
            ctx.applyAppearanceAndMotion();
            ctx.renderBookmarksBar();
            showToast(`복원했습니다: 새 북마크 ${r.bookmarks}개 · 비밀번호 ${r.passwords}개`);
            renderTabSettingsSurface(tab);
            return false;
          },
        }],
      }));
    },
  });

  /* ==================== PROFILES ==================== */
  ctx.registerSettingsExtra('profile', {
    html: async () => {
      const p = await window.veynx.profiles.list().catch(() => ({ current: '', profiles: [] }));
      return `
        <div class="apple-group-label">Tau 프로필</div>
        <div class="apple-group">
          ${p.profiles.map((x) => `<div class="apple-row">
            <div class="apple-row-text"><span class="apple-row-title" ${x.id ? 'data-no-translate' : ''}>${escapeHtml(x.name)}</span><span class="apple-row-sub">${x.id === p.current ? '지금 사용 중' : '데이터·비밀번호·쿠키가 완전히 분리됩니다'}</span></div>
            <div class="apple-row-trailing">
              ${x.id === p.current ? '' : `<button class="apple-pill-btn" data-prof-open="${escapeHtml(x.id)}">새 창으로 열기</button>`}
              ${x.id && x.id !== p.current ? `<button class="apple-pill-btn" data-prof-del="${escapeHtml(x.id)}">삭제</button>` : ''}
            </div></div>`).join('')}
          <form class="apple-row" id="x-prof-form"><input class="text-input" id="x-prof-name" placeholder="새 프로필 이름 (예: 업무용)" maxlength="30" /><button class="apple-pill-btn primary" type="submit">프로필 만들기</button></form>
        </div>`;
    },
    bind: (tab) => {
      const r = tab.slotEl;
      r.querySelector('#x-prof-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await window.veynx.profiles.create(r.querySelector('#x-prof-name').value);
        if (res.ok) { showToast('프로필을 만들었습니다.'); renderTabSettingsSurface(tab); }
      });
      for (const b of r.querySelectorAll('[data-prof-open]')) b.addEventListener('click', () => window.veynx.profiles.open(b.dataset.profOpen));
      for (const b of r.querySelectorAll('[data-prof-del]')) b.addEventListener('click', () => modal({
        title: '프로필을 삭제할까요?',
        bodyHtml: '<p class="lock-note">이 프로필의 북마크, 비밀번호, 쿠키가 모두 지워지며 되돌릴 수 없습니다.</p>',
        actions: [{ label: '취소' }, { label: '삭제', primary: true, run: async () => { const res = await window.veynx.profiles.remove(b.dataset.profDel); showToast(res.ok ? '프로필을 삭제했습니다.' : '프로필이 열려 있으면 삭제할 수 없습니다.', !res.ok); renderTabSettingsSurface(tab); } }],
      }));
    },
  });
  window.veynx.lockdown.get().then((r) => {
    if (!r?.profile?.id) return;
    const pill = $('#btn-profile-pill');
    const nameEl = document.createElement('span');
    nameEl.setAttribute('data-no-translate', '');
    nameEl.textContent = r.profile.name;
    pill.replaceChildren(nameEl);
    pill.classList.remove('hidden');
    pill.addEventListener('click', () => openSettingsTab('profile'));
  }).catch(() => {});

  /* ==================== STORAGE INSPECTOR ==================== */
  const webTab = () => { const t = getActiveTab(); return t?.webContentsId ? t : null; };
  async function storageEntries(tab, kind) {
    if (kind === 'cookies') return (await window.veynx.inspect.cookies(tab.webContentsId)).map((c) => ({ key: c.name, value: c.value, meta: `${c.httpOnly ? 'HttpOnly ' : ''}${c.secure ? 'Secure' : ''}` }));
    const res = await window.veynx.wc.executeJs(tab.webContentsId, `JSON.stringify(Object.keys(${kind}).slice(0,300).map(k=>[k,String(${kind}.getItem(k)).slice(0,20000)]))`);
    return res?.ok ? JSON.parse(res.result || '[]').map(([key, value]) => ({ key, value, meta: '' })) : [];
  }
  async function writeEntry(tab, kind, key, value, remove) {
    if (kind === 'cookies') return remove ? window.veynx.inspect.removeCookie(tab.webContentsId, key) : window.veynx.inspect.setCookie(tab.webContentsId, key, value);
    const code = remove ? `${kind}.removeItem(${JSON.stringify(key)})` : `${kind}.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`;
    return window.veynx.wc.executeJs(tab.webContentsId, `${code}; 1`);
  }
  async function renderStorage() {
    const panel = $('#devpanel-storage');
    if (!panel || panel.classList.contains('hidden')) return;
    const box = $('#storage-list');
    const tab = webTab();
    if (!tab) { setUiHtml(box, '<p class="tau-empty">웹페이지 탭에서 저장소를 볼 수 있습니다.</p>'); return; }
    const kind = $('#storage-kind').value;
    const rows = await storageEntries(tab, kind);
    setUiHtml(box, rows.map((r, i) => `<div class="storage-row" data-no-translate>
      <div class="storage-key"><strong title="${escapeHtml(r.key)}">${escapeHtml(r.key)}</strong><em>${escapeHtml(r.meta)}</em></div>
      <textarea class="code-textarea sm" data-sv="${i}" spellcheck="false">${escapeHtml(r.value)}</textarea>
      <div class="storage-actions"><button class="chip-btn" data-ss="${i}">저장</button><button class="chip-btn danger" data-sd="${i}">삭제</button></div></div>`).join('') || '<p class="tau-empty">저장된 항목이 없습니다.</p>');
    for (const b of box.querySelectorAll('[data-ss]')) b.addEventListener('click', async () => { const i = Number(b.dataset.ss); await writeEntry(tab, kind, rows[i].key, box.querySelector(`[data-sv="${i}"]`).value, false); showToast('저장했습니다.'); renderStorage(); });
    for (const b of box.querySelectorAll('[data-sd]')) b.addEventListener('click', async () => { await writeEntry(tab, kind, rows[Number(b.dataset.sd)].key, '', true); renderStorage(); });
  }
  for (const b of $$('.dtab')) b.addEventListener('click', () => { if (b.dataset.devtab === 'storage') setTimeout(renderStorage, 0); });
  $('#storage-kind')?.addEventListener('change', renderStorage);
  $('#btn-storage-refresh')?.addEventListener('click', renderStorage);
  $('#btn-storage-add')?.addEventListener('click', () => {
    const tab = webTab();
    if (!tab) { showToast('웹페이지 탭에서 사용할 수 있습니다.', true); return; }
    modal({
      title: '저장소 항목 추가',
      bodyHtml: '<input class="text-input" id="st-key" placeholder="이름" /><input class="text-input" id="st-val" placeholder="값" />',
      actions: [{ label: '취소' }, { label: '추가', primary: true, run: async (w) => { const k = w.querySelector('#st-key').value.trim(); if (!k) return true; await writeEntry(tab, $('#storage-kind').value, k, w.querySelector('#st-val').value, false); renderStorage(); return false; } }],
    });
  });

  /* ==================== CONSOLE: EXPLAIN ERRORS ==================== */
  $('#console-log-list')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-explain]');
    if (!b) return;
    const tab = getActiveTab();
    const logs = (tab?.consoleLogs || []).filter((l) => state.consoleFilter === 'all' || l.level === state.consoleFilter);
    const log = logs[Number(b.dataset.explain)];
    if (!log) return;
    ctx.toggleAiDrawer(true);
    // The console text comes from the page, so it goes as untrusted context, not as part of the request.
    const level = ['error', 'warning', 'info', 'log', 'debug'].includes(log.level) ? log.level : 'log';
    ctx.sendAiPrompt(uiLocale().startsWith('ko')
      ? `첨부된 브라우저 콘솔 ${level} 메시지의 원인과 해결 방법을 간단히 설명해 줘.`
      : `Briefly explain the cause of the attached browser console ${level} message and how to fix it.`,
    'chat', [{ label: 'Console message', source: log.source || '', text: String(log.message).slice(0, 3000) }]);
  });

  /* ==================== NETWORK: REPLAY A REQUEST ==================== */
  async function replay(ts, url) {
    const tab = webTab();
    if (!tab) return;
    const rows = await window.veynx.netlog.get(tab.webContentsId);
    const r = rows.find((x) => x.ts === ts && x.url === url);
    if (!r || state.lockdown || tab.isVault || !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/])/i.test(r.url)) return;
    const method = $('#api-method');
    if (![...method.options].some((o) => o.value === r.method)) method.add(new Option(r.method, r.method));
    method.value = r.method;
    $('#api-url').value = r.url;
    const headers = {};
    for (const [k, v] of Object.entries(r.requestHeaders || {})) if (!/^(host|connection|content-length|sec-|:)/i.test(k)) headers[k] = v;
    $('#api-headers').value = JSON.stringify(headers, null, 2);
    $('#api-body').value = r.body || '';
    $$('.dtab').find((b) => b.dataset.devtab === 'api')?.click();
    showToast('요청을 API 탭에 불러왔습니다. 확인하고 Send를 누르세요.');
  }
  for (const ev of ['click', 'keydown']) {
    $('#netlog-list')?.addEventListener(ev, (e) => {
      if (ev === 'keydown' && e.key !== 'Enter') return;
      const row = e.target.closest('[data-net-ts]');
      if (row) replay(Number(row.dataset.netTs), row.dataset.netUrl);
    });
  }

  /* ==================== WHAT'S NEW ==================== */
  async function renderWhatsNew(tab) {
    const label = await window.veynx.app.getDisplayVersion();
    const lang = ctx.getLanguage();
    setUiHtml(tab.slotEl, `
      <div class="tab-home-surface tau-page whatsnew">
        <header class="tau-page-head"><div><h1>새로운 점</h1><p>Tau <span data-tau-display-version>${escapeHtml(label)}</span></p></div>
          <div class="tau-page-actions"><button class="chip-btn" id="wn-all">전체 변경 기록</button></div></header>
        <div class="wn-grid">${WHATS_NEW.map(([ic, copy]) => {
          const [t, body] = copy[lang] || copy.en;
          return `<article class="wn-card"><span class="wn-ico">${icon(ic)}</span><h2>${escapeHtml(t)}</h2><p>${escapeHtml(body)}</p></article>`;
        }).join('')}</div>
      </div>`);
    tab.slotEl.querySelector('#wn-all').addEventListener('click', () => createTab({ url: 'https://tau-browser.vercel.app/changelog' }));
  }
  ctx.registerInternalPage('whatsnew', { title: () => '새로운 점', render: renderWhatsNew });
  window.veynx.app.getVersion().then((v) => {
    state.appVersion = v;
    const minor = (x) => String(x || '').split('.').slice(0, 2).join('.');
    const seen = us().lastSeenVersion;
    if (minor(seen) === minor(v)) return;
    // Only people who already used Tau get the page; new users have the setup wizard instead.
    if (us().onboardingCompleted) createTab({ url: 'tau://whatsnew' });
    us().lastSeenVersion = v;
    saveUserState();
  }).catch(() => {});

  /* ==================== MENU + SHORTCUTS ==================== */
  document.addEventListener('click', (e) => {
    const act = e.target.closest?.('[data-mm-act]')?.dataset.mmAct;
    if (act === 'tab-search') setTimeout(openTabSearch, 0);
    else if (act === 'lockdown') setTimeout(() => confirmLockdown(!state.lockdown), 0);
    else if (act === 'feedback') createTab({ url: `https://tau-browser.vercel.app/feedback?v=${encodeURIComponent(state.appVersion || '')}` });
  }, true);
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopImmediatePropagation(); openTabSearch(); }
  }, true);

  /* ==================== CLICK EMPTY TOP BAR TO CLOSE POPUPS ==================== */
  const OPEN_SEL = '.floating-popover:not(.hidden), .tab-context-menu:not(.hidden), #omnibox-dropdown:not(.hidden), #mm-submenu:not(.hidden)';
  let popPending = false;
  const syncPopoverOpen = () => {
    popPending = false;
    document.body.classList.toggle('popover-open', Boolean(document.querySelector(OPEN_SEL)));
  };
  new MutationObserver(() => {
    if (popPending) return;
    popPending = true;
    setTimeout(syncPopoverOpen, 0); // not rAF: it pauses while the window is in the background
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });

  // Test hooks.
  window.__tau14 = { openTabSearch, archiveStaleTabs, confirmLockdown };
}
