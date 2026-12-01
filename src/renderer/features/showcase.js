import { setUiHtml } from '../ui-html.mjs';
import { icon } from '../icons.js';

const FEATURES = [
  ['color-studio', 'spark', '#c8a5ff', 'Color Studio', '컬러 스튜디오',
    'Tune gradients, tint and transparency for your browser chrome.', '브라우저의 그라데이션, 색상과 투명도를 조절하세요.',
    'Open Color Studio', '컬러 스튜디오 열기', ['Iris', 'Glacier', 'Ember'], ['아이리스', '빙하', '잔불']],
  ['vault-window', 'vault', '#83ebd0', 'Vault', 'Vault',
    'Open a normal tab in this window, or open Vault with separate cookies and site storage.', '이 창에 일반 탭을 열거나, 쿠키와 사이트 저장소가 분리된 Vault 창을 여세요.',
    'Open Vault window', 'Vault 창 열기', ['Standard', 'Isolate'], ['일반', '격리']],
  ['tab-tearoff', 'split', '#a1b5ff', 'Fluid Tabs', '탭 정리',
    'Pin a new tab here, or detach into a separate window.', '이 창에 새 탭을 고정하거나 독립 창으로 분리해 보세요.',
    'Open a new window', '새 창 열기', ['Pin', 'Detach'], ['고정', '분리']],
  ['dev-mode', 'code', '#a0e6ff', 'Developer tools', '개발자 도구',
    'Preview the Grid and Flex overlays before opening the workbench.', '개발자 모드를 열기 전에 Grid와 Flex 오버레이를 미리 보세요.',
    'Open developer mode', '개발자 모드 열기', ['Grid', 'Flex'], ['Grid', 'Flex']],
  ['page-boosts', 'spark', '#ffb7a1', 'Page Boosts', 'Page Boosts',
    'Compare an original layout with a distraction-free treatment.', '원본 화면과 집중 모드를 비교해 보세요.',
    'Open Page Boosts', 'Page Boosts 열기', ['Original', 'Focus'], ['원본', '집중']],
  ['chrome-sync', 'lock', '#ffe095', 'Keychain', '키체인',
    'Preview the local keychain with sample data. Find Chrome import in Settings.', '샘플 데이터로 로컬 키체인을 살펴보세요. 설정에서 Chrome 데이터를 가져올 수 있습니다.',
    'Open keychain settings', '키체인 설정 열기', ['Locked', 'Reveal sample'], ['잠김', '샘플 보기']],
  ['vision-ai', 'spark', '#e6a9ff', 'AI & translation', 'AI와 번역',
    'Compare sample translations while keeping the code block intact.', '코드 블록을 그대로 유지한 채 샘플 번역을 비교해 보세요.',
    'Open AI Copilot', 'AI 코파일럿 열기', ['English', '한국어'], ['영어', '한국어']],
  ['apple-settings', 'sidebar', '#c5ddff', 'Preferences', '환경설정',
    'Compare browser layouts before finding your own in Settings.', '브라우저 레이아웃을 비교하고 설정에서 원하는 구성을 고르세요.',
    'Open Settings', '설정 열기', ['Side tabs', 'Top tabs'], ['사이드 탭', '상단 탭']],
  ['aegis-shield', 'shield', '#94f0cf', 'Tracking protection', '추적 방지',
    'See what happens when known tracker requests are blocked in a sample session.', '샘플 세션에서 알려진 추적 요청을 차단하면 어떤 일이 일어나는지 살펴보세요.',
    'Open security dashboard', '보안 대시보드 열기', ['Before', 'Blocked'], ['차단 전', '차단됨']],
  ['core-reactor', 'terminal', '#d6f589', 'Resource monitor', '리소스 모니터',
    'Compare sample memory use before and after inactive tabs sleep.', '비활성 탭을 절전하기 전과 후의 샘플 메모리 사용량을 비교하세요.',
    'Open Resource Monitor', '리소스 모니터 열기', ['Active', 'Sleep inactive tabs'], ['활성', '비활성 탭 절전']],
].map(([id, glyph, color, en, ko, description, descriptionKo, action, actionKo, options, optionsKo]) =>
  ({ id, glyph, color, en, ko, description, descriptionKo, action, actionKo, options, optionsKo }));

const SHORTCUTS = [
  ['New tab', '새 탭', 'Ctrl+T'], ['Vault tab', 'Vault 탭', 'Ctrl+Shift+N'],
  ['Command palette', '명령 팔레트', 'Ctrl+K'], ['Find on page', '페이지 검색', 'Ctrl+F'],
  ['Inspect element', '요소 검사', 'Ctrl+Shift+C'], ['Hard reload', '하드 리로드', 'Ctrl+Shift+R'],
  ['Address bar', '주소창', 'Ctrl+L'], ['Paste and go', '붙여넣고 이동', 'Ctrl+Shift+V'],
  ['Screenshot', '스크린샷', 'Ctrl+Shift+S'], ['Shred Vault', 'Vault 파쇄', 'Ctrl+Shift+X'],
  ['Zoom', '화면 확대', 'Ctrl+Wheel'], ['Reset zoom', '확대 초기화', 'Ctrl+0'],
];

function mockWindow(title, body) {
  return '<div class="sc-window"><div class="sc-window-bar"><i></i><i></i><i></i><span>' +
    title + '</span></div><div class="sc-window-body">' + body + '</div></div>';
}

const lines = '<div class="sc-lines"><i></i><i></i><i></i></div>';

const SCENES = {
  'color-studio': () => mockWindow('tau://appearance',
    '<div class="sc-art"><i></i><i></i><i></i></div><div class="sc-swatches"><i></i><i></i><i></i></div>' + lines),
  'vault-window': () => mockWindow('Tau',
    '<div class="sc-orbit"><i></i><i></i><i></i><span>' + icon('vault') + '</span></div>' +
    '<div class="sc-session"><strong></strong><span></span></div>'),
  'tab-tearoff': () => mockWindow('tau://start',
    '<div class="sc-mini-tabs"><span>Start</span><span>Docs</span><span data-sc-drag>Research</span></div>' +
    lines + '<div class="sc-float-tab"><span>Research</span>' + lines + '</div>'),
  'dev-mode': () => mockWindow('localhost:5173',
    '<div class="sc-dev-grid"><span>01</span><span>02</span><span>03</span><span>04</span></div><code>display: <b class="sc-dev-value"></b></code>'),
  'page-boosts': () => mockWindow('tau://boosts',
    '<div class="sc-article"><i></i>' + lines + '<span></span>' + lines + '</div>'),
  'chrome-sync': (option) => mockWindow('tau://keychain',
    '<div class="sc-vault-entry">' + icon('lock') + '<div><span>demo.example</span><code>' +
    (option ? 'sample-pass' : '•••••••••••') + '</code></div></div>'),
  'vision-ai': (option) => mockWindow('tau://translate',
    '<div class="sc-translation"><strong>' + (option ? '안녕하세요, 세상!' : 'Hello, world!') +
    '</strong><code>console.log("Tau");</code></div>'),
  'apple-settings': () => mockWindow('tau://settings',
    '<div class="sc-layout"><div><i></i><i></i><i></i></div><section>' + lines + '</section></div>'),
  'aegis-shield': () => mockWindow('tau://security',
    '<div class="sc-requests"><span>page.example</span><span>tracker.example</span><span>ads.example</span></div>'),
  'core-reactor': () => mockWindow('tau://performance',
    '<div class="sc-meter"><i></i><i></i><i></i><i></i><i></i><i></i></div><code class="sc-meter-value"></code>'),
};

const SC_UI_I18N = {
  ja: { replay: 'ウェルカムを再表示', settings: '設定', interactive: 'インタラクティブ体験', features: '機能一覧', tryPreview: 'プレビュー操作', label: 'インタラクティブプレビュー', shortcuts: 'キーボードショートカット' },
  zh: { replay: '重看欢迎页', settings: '设置', interactive: '交互功能演示', features: '功能列表', tryPreview: '操作预览', label: '交互式预览', shortcuts: '键盘快捷键' },
  es: { replay: 'Ver bienvenida de nuevo', settings: 'Ajustes', interactive: 'Demos interactivas', features: 'Funciones', tryPreview: 'Probar vista previa', label: 'Vista previa interactiva', shortcuts: 'Atajos de teclado' },
  de: { replay: 'Willkommen erneut ansehen', settings: 'Einstellungen', interactive: 'Interaktive Demos', features: 'Funktionen', tryPreview: 'Vorschau testen', label: 'Interaktive Vorschau', shortcuts: 'Tastaturkürzel' },
};

export function renderShowcase(tab, { korean, language, run, replay, settings }) {
  const lang = language || (korean ? 'ko' : 'en');
  const uiTxt = SC_UI_I18N[lang];
  const pick = (en, ko, custom = '') => (lang === 'ko' ? ko : (custom || en));
  const name = (feature) => pick(feature.en, feature.ko);
  const selected = tab.showcaseFeature || FEATURES[0].id;
  const slot = tab.slotEl;
  const panelId = 'sc-panel-' + tab.id;
  setUiHtml(slot, `
    <main class="showcase-surface">
      <div class="sc-shell">
        <header class="sc-heading">
          <h1>Tau Showcase</h1>
          <div><button type="button" data-sc-replay>${pick('Replay welcome', '시작 화면 다시 보기', uiTxt?.replay)}</button>
            <button type="button" data-sc-settings>${pick('Settings', '설정', uiTxt?.settings)}</button></div>
        </header>
        <section class="sc-exhibit" aria-label="${pick('Interactive feature demos', '기능 체험', uiTxt?.interactive)}">
          <div class="sc-picker" role="tablist" aria-label="${pick('Features', '기능 목록', uiTxt?.features)}">
            ${FEATURES.map(feature => `<button type="button" role="tab" id="${panelId}-${feature.id}" aria-controls="${panelId}" data-sc-feature="${feature.id}" style="--sc-tab-accent:${feature.color}">
              <span aria-hidden="true">${icon(feature.glyph)}</span>${name(feature)}
            </button>`).join('')}
          </div>
          <div class="sc-panel" id="${panelId}" role="tabpanel">
            <div class="sc-copy">
              <h2></h2><p></p>
              <div class="sc-options" role="group" aria-label="${pick('Try the preview', '미리보기 조작', uiTxt?.tryPreview)}"></div>
              <button type="button" class="sc-launch" data-sc-run></button>
            </div>
            <div class="sc-stage">
              <div class="sc-stage-grid" aria-hidden="true"></div>
              <div class="sc-scene" aria-hidden="true" data-no-translate></div>
              <span class="sc-preview-label">${pick('Interactive preview', '인터랙티브 미리보기', uiTxt?.label)}</span>
            </div>
          </div>
          <span class="sc-live" role="status"></span>
        </section>
        <details class="sc-shortcuts">
          <summary>${pick('Keyboard shortcuts', '키보드 단축키', uiTxt?.shortcuts)}</summary>
          <dl>${SHORTCUTS.map(([en, ko, key]) => `<div><dt>${pick(en, ko)}</dt><dd><kbd>${key}</kbd></dd></div>`).join('')}</dl>
        </details>
      </div>
    </main>`);

  const tabs = [...slot.querySelectorAll('[data-sc-feature]')];
  const panel = slot.querySelector('.sc-panel');
  const stage = slot.querySelector('.sc-stage');
  const scene = slot.querySelector('.sc-scene');
  const options = slot.querySelector('.sc-options');
  const launch = slot.querySelector('[data-sc-run]');
  const status = slot.querySelector('.sc-live');
  let feature;
  let activeOption;

  function chooseOption(index) {
    activeOption = index;
    tab.showcaseOptions ??= {};
    tab.showcaseOptions[feature.id] = index;
    stage.dataset.option = index;
    for (const button of options.children) button.setAttribute('aria-pressed', Number(button.dataset.scOption) === index);
    // These previews change actual text. The other scenes use position, color and shape transitions.
    if (feature.id === 'vision-ai' || feature.id === 'chrome-sync') setUiHtml(scene, SCENES[feature.id](index));
    status.textContent = feature.id === 'core-reactor' ? (index ? '920 MB' : '2,440 MB') : '';
    if (feature.id === 'vault-window') {
      const title = index ? pick('Isolated Vault session', '격리된 Vault 세션') : pick('Shared browser profile', '공유 브라우저 프로필');
      const detail = index ? pick('Separate cookies and site storage', '분리된 쿠키 및 사이트 저장소') : pick('Uses the current profile’s site storage', '현재 프로필의 사이트 저장소 사용');
      scene.querySelector('.sc-session strong').textContent = title;
      scene.querySelector('.sc-session span').textContent = detail;
      scene.querySelector('.sc-window-bar span').textContent = index ? 'tau://vault' : 'tau://home';
      status.textContent = `${title}. ${detail}`;
      launch.textContent = index ? pick(feature.action, feature.actionKo) : pick('Open normal tab', '일반 탭 열기');
    } else if (feature.id === 'tab-tearoff') {
      launch.textContent = index ? pick(feature.action, feature.actionKo) : pick('Open pinned tab', '고정 탭 열기');
    }
  }

  function chooseFeature(id) {
    feature = FEATURES.find(item => item.id === id) || FEATURES[0];
    tab.showcaseFeature = feature.id;
    activeOption = tab.showcaseOptions?.[feature.id] ?? 0;
    for (const control of tabs) {
      const current = control.dataset.scFeature === feature.id;
      control.setAttribute('aria-selected', current);
      control.tabIndex = current ? 0 : -1;
      if (current) panel.setAttribute('aria-labelledby', control.id);
    }
    panel.style.setProperty('--sc-accent', feature.color);
    panel.querySelector('h2').textContent = name(feature);
    panel.querySelector('.sc-copy p').textContent = pick(feature.description, feature.descriptionKo);
    launch.textContent = pick(feature.action, feature.actionKo);
    launch.dataset.scRun = feature.id;
    stage.dataset.scene = feature.id;
    setUiHtml(options, pick(feature.options, feature.optionsKo)
      .map((label, index) => '<button type="button" data-sc-option="' + index + '"></button>').join(''));
    for (const [index, button] of [...options.children].entries()) {
      button.textContent = pick(feature.options, feature.optionsKo)[index];
      button.addEventListener('click', () => chooseOption(index));
    }
    if (feature.id !== 'vision-ai' && feature.id !== 'chrome-sync') setUiHtml(scene, SCENES[feature.id](activeOption));
    chooseOption(activeOption);
  }

  for (const [index, control] of tabs.entries()) {
    control.addEventListener('click', () => chooseFeature(control.dataset.scFeature));
    control.addEventListener('keydown', (event) => {
      const target = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const next = tabs[(target + tabs.length) % tabs.length];
      chooseFeature(next.dataset.scFeature);
      next.focus();
    });
  }
  let draggedTab;
  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || activeOption !== 0 || !event.target.closest('[data-sc-drag]')) return;
    draggedTab = { id: event.pointerId, x: event.clientX, y: event.clientY };
    stage.setPointerCapture(event.pointerId);
    stage.classList.add('sc-dragging');
  });
  stage.addEventListener('pointermove', (event) => {
    if (draggedTab?.id !== event.pointerId) return;
    stage.style.setProperty('--sc-drag-x', (event.clientX - draggedTab.x) + 'px');
    stage.style.setProperty('--sc-drag-y', (event.clientY - draggedTab.y) + 'px');
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(eventName, (event) => {
      if (draggedTab?.id !== event.pointerId) return;
      const detached = event.type === 'pointerup' && Math.hypot(event.clientX - draggedTab.x, event.clientY - draggedTab.y) >= 24;
      draggedTab = undefined;
      stage.classList.remove('sc-dragging');
      stage.style.removeProperty('--sc-drag-x');
      stage.style.removeProperty('--sc-drag-y');
      if (detached && feature.id === 'tab-tearoff') chooseOption(1);
    });
  }
  launch.addEventListener('click', () => run(feature.id, activeOption));
  slot.querySelector('[data-sc-replay]').addEventListener('click', replay);
  slot.querySelector('[data-sc-settings]').addEventListener('click', settings);
  chooseFeature(selected);
}

