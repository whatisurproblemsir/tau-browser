// Chrome-style extras for web pages: the full right-click menu (images, video,
// audio, editable fields, spelling, page actions) and the in-page keyboard
// shortcuts Chrome has. Kept in its own module so main.js only calls into it.
const { clipboard, nativeImage } = require('electron');

const isWebUrl = (u) => /^https?:\/\//i.test(String(u || ''));

const LABELS = {"en": {"맞춤법 제안 없음": "No spelling suggestions", "사전에 추가": "Add to dictionary", "링크 주소 복사": "Copy link address", "다른 이름으로 링크 저장...": "Save link as...", "새 탭에서 이미지 열기": "Open image in new tab", "다른 이름으로 이미지 저장...": "Save image as...", "이미지 복사": "Copy image", "이미지 주소 복사": "Copy image address", "Google 렌즈로 이미지 검색": "Search image with Google Lens", "반복 재생": "Loop", "컨트롤 표시": "Show controls", "PIP 모드(화면 속 화면)": "Picture in picture", "새 탭에서 동영상 열기": "Open video in new tab", "새 탭에서 오디오 열기": "Open audio in new tab", "다른 이름으로 동영상 저장...": "Save video as...", "다른 이름으로 오디오 저장...": "Save audio as...", "동영상 주소 복사": "Copy video address", "오디오 주소 복사": "Copy audio address", "실행 취소": "Undo", "다시 실행": "Redo", "잘라내기": "Cut", "복사": "Copy", "붙여넣기": "Paste", "일반 텍스트로 붙여넣기": "Paste as plain text", "모두 선택": "Select all", "이동": "Go to", "인쇄...": "Print...", "다른 이름으로 저장...": "Save as...", "번역": "Translate", "이 페이지의 QR 코드 만들기": "Create QR code for this page", "페이지 소스 보기": "View page source"}, "ja": {"맞춤법 제안 없음": "スペルの候補はありません", "사전에 추가": "辞書に追加", "링크 주소 복사": "リンクのアドレスをコピー", "다른 이름으로 링크 저장...": "名前を付けてリンク先を保存...", "새 탭에서 이미지 열기": "新しいタブで画像を開く", "다른 이름으로 이미지 저장...": "名前を付けて画像を保存...", "이미지 복사": "画像をコピー", "이미지 주소 복사": "画像アドレスをコピー", "Google 렌즈로 이미지 검색": "Google レンズで画像を検索", "반복 재생": "ループ再生", "컨트롤 표시": "コントロールを表示", "PIP 모드(화면 속 화면)": "ピクチャー イン ピクチャー", "새 탭에서 동영상 열기": "新しいタブで動画を開く", "새 탭에서 오디오 열기": "新しいタブで音声を開く", "다른 이름으로 동영상 저장...": "名前を付けて動画を保存...", "다른 이름으로 오디오 저장...": "名前を付けて音声を保存...", "동영상 주소 복사": "動画のアドレスをコピー", "오디오 주소 복사": "音声のアドレスをコピー", "실행 취소": "元に戻す", "다시 실행": "やり直し", "잘라내기": "切り取り", "복사": "コピー", "붙여넣기": "貼り付け", "일반 텍스트로 붙여넣기": "書式なしで貼り付け", "모두 선택": "すべて選択", "이동": "移動", "인쇄...": "印刷...", "다른 이름으로 저장...": "名前を付けて保存...", "번역": "翻訳", "이 페이지의 QR 코드 만들기": "このページの QR コードを作成", "페이지 소스 보기": "ページのソースを表示"}, "zh": {"맞춤법 제안 없음": "无拼写建议", "사전에 추가": "添加到字典", "링크 주소 복사": "复制链接地址", "다른 이름으로 링크 저장...": "链接另存为...", "새 탭에서 이미지 열기": "在新标签页中打开图片", "다른 이름으로 이미지 저장...": "图片另存为...", "이미지 복사": "复制图片", "이미지 주소 복사": "复制图片地址", "Google 렌즈로 이미지 검색": "使用 Google 智能镜头搜索图片", "반복 재생": "循环播放", "컨트롤 표시": "显示控件", "PIP 모드(화면 속 화면)": "画中画", "새 탭에서 동영상 열기": "在新标签页中打开视频", "새 탭에서 오디오 열기": "在新标签页中打开音频", "다른 이름으로 동영상 저장...": "视频另存为...", "다른 이름으로 오디오 저장...": "音频另存为...", "동영상 주소 복사": "复制视频地址", "오디오 주소 복사": "复制音频地址", "실행 취소": "撤消", "다시 실행": "重做", "잘라내기": "剪切", "복사": "复制", "붙여넣기": "粘贴", "일반 텍스트로 붙여넣기": "粘贴为纯文本", "모두 선택": "全选", "이동": "转到", "인쇄...": "打印...", "다른 이름으로 저장...": "另存为...", "번역": "翻译", "이 페이지의 QR 코드 만들기": "为此页面创建二维码", "페이지 소스 보기": "查看网页源代码"}, "es": {"맞춤법 제안 없음": "Sin sugerencias ortográficas", "사전에 추가": "Añadir al diccionario", "링크 주소 복사": "Copiar dirección del enlace", "다른 이름으로 링크 저장...": "Guardar enlace como...", "새 탭에서 이미지 열기": "Abrir imagen en una pestaña nueva", "다른 이름으로 이미지 저장...": "Guardar imagen como...", "이미지 복사": "Copiar imagen", "이미지 주소 복사": "Copiar dirección de imagen", "Google 렌즈로 이미지 검색": "Buscar imagen con Google Lens", "반복 재생": "Repetir", "컨트롤 표시": "Mostrar controles", "PIP 모드(화면 속 화면)": "Imagen en imagen", "새 탭에서 동영상 열기": "Abrir vídeo en una pestaña nueva", "새 탭에서 오디오 열기": "Abrir audio en una pestaña nueva", "다른 이름으로 동영상 저장...": "Guardar vídeo como...", "다른 이름으로 오디오 저장...": "Guardar audio como...", "동영상 주소 복사": "Copiar dirección del vídeo", "오디오 주소 복사": "Copiar dirección del audio", "실행 취소": "Deshacer", "다시 실행": "Rehacer", "잘라내기": "Cortar", "복사": "Copiar", "붙여넣기": "Pegar", "일반 텍스트로 붙여넣기": "Pegar como texto sin formato", "모두 선택": "Seleccionar todo", "이동": "Ir a", "인쇄...": "Imprimir...", "다른 이름으로 저장...": "Guardar como...", "번역": "Traducir", "이 페이지의 QR 코드 만들기": "Crear código QR para esta página", "페이지 소스 보기": "Ver código fuente de la página"}, "de": {"맞춤법 제안 없음": "Keine Rechtschreibvorschläge", "사전에 추가": "Zum Wörterbuch hinzufügen", "링크 주소 복사": "Linkadresse kopieren", "다른 이름으로 링크 저장...": "Link speichern unter...", "새 탭에서 이미지 열기": "Bild in neuem Tab öffnen", "다른 이름으로 이미지 저장...": "Bild speichern unter...", "이미지 복사": "Bild kopieren", "이미지 주소 복사": "Bildadresse kopieren", "Google 렌즈로 이미지 검색": "Bild mit Google Lens suchen", "반복 재생": "Schleife", "컨트롤 표시": "Steuerelemente anzeigen", "PIP 모드(화면 속 화면)": "Bild im Bild", "새 탭에서 동영상 열기": "Video in neuem Tab öffnen", "새 탭에서 오디오 열기": "Audio in neuem Tab öffnen", "다른 이름으로 동영상 저장...": "Video speichern unter...", "다른 이름으로 오디오 저장...": "Audio speichern unter...", "동영상 주소 복사": "Videoadresse kopieren", "오디오 주소 복사": "Audioadresse kopieren", "실행 취소": "Rückgängig", "다시 실행": "Wiederholen", "잘라내기": "Ausschneiden", "복사": "Kopieren", "붙여넣기": "Einfügen", "일반 텍스트로 붙여넣기": "Als Nur-Text einfügen", "모두 선택": "Alles auswählen", "이동": "Gehe zu", "인쇄...": "Drucken...", "다른 이름으로 저장...": "Speichern unter...", "번역": "Übersetzen", "이 페이지의 QR 코드 만들기": "QR-Code für diese Seite erstellen", "페이지 소스 보기": "Seitenquelltext anzeigen"}};

// Run a small script on the media element under the cursor.
function onMediaAt(contents, params, body) {
  let zoom = 1;
  try { zoom = contents.getZoomFactor() || 1; } catch {}
  const x = Math.round(params.x / zoom);
  const y = Math.round(params.y / zoom);
  const code = `(() => { let el = document.elementFromPoint(${x}, ${y});
    while (el && !(el instanceof HTMLMediaElement)) el = el.parentElement;
    if (!el) el = [...document.querySelectorAll('video,audio')].find((m) => { const r = m.getBoundingClientRect(); return ${x} >= r.left && ${x} <= r.right && ${y} >= r.top && ${y} <= r.bottom; });
    if (!el) return false; ${body} return true; })()`;
  return contents.executeJavaScript(code, true).catch(() => false);
}

/**
 * Builds the extra menu sections. `L` translates a Korean label.
 * Returns { top, link, media, edit, selection, page } arrays of menu items.
 */
function contextItems({ contents, params, isVault, L: baseL, lang = 'ko', send }) {
  const L = (ko) => (lang === 'ko' ? ko : LABELS[lang]?.[ko] || LABELS.en[ko] || baseL(ko));
  const out = { top: [], link: [], media: [], edit: [], selection: [], page: [] };
  const sep = { type: 'separator' };

  // Spelling suggestions (only in editable fields with a misspelled word).
  if (params.isEditable && params.misspelledWord) {
    for (const s of (params.dictionarySuggestions || []).slice(0, 5)) {
      out.top.push({ label: s, click: () => contents.replaceMisspelling(s) });
    }
    if (!(params.dictionarySuggestions || []).length) out.top.push({ label: L('맞춤법 제안 없음'), enabled: false });
    out.top.push({ label: L('사전에 추가'), click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord) }, sep);
  }

  // Links: copy address, save as.
  if (isWebUrl(params.linkURL)) {
    out.link.push(
      { label: L('링크 주소 복사'), click: () => clipboard.writeText(params.linkURL) },
      { label: L('다른 이름으로 링크 저장...'), click: () => contents.downloadURL(params.linkURL) },
    );
  }

  // Images.
  if (params.mediaType === 'image' && params.srcURL) {
    const src = params.srcURL;
    const web = isWebUrl(src);
    out.media.push(
      web ? { label: L('새 탭에서 이미지 열기'), click: () => send({ action: 'open-tab', url: src, isVault }) } : null,
      { label: L('다른 이름으로 이미지 저장...'), click: () => contents.downloadURL(src) },
      { label: L('이미지 복사'), click: () => contents.copyImageAt(params.x, params.y) },
      { label: L('이미지 주소 복사'), enabled: !/^data:/i.test(src) || src.length < 2000, click: () => clipboard.writeText(src) },
      web && !isVault ? { label: L('Google 렌즈로 이미지 검색'), click: () => send({ action: 'open-tab', url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(src)}`, isVault }) } : null,
      sep,
    );
  }

  // Video / audio.
  if ((params.mediaType === 'video' || params.mediaType === 'audio') && params.srcURL !== undefined) {
    const f = params.mediaFlags || {};
    const src = params.srcURL;
    const isVideo = params.mediaType === 'video';
    out.media.push(
      { label: L('반복 재생'), type: 'checkbox', checked: Boolean(f.isLooping), click: () => onMediaAt(contents, params, 'el.loop = !el.loop;') },
      { label: L('컨트롤 표시'), type: 'checkbox', checked: Boolean(f.isControlsVisible), enabled: f.canToggleControls !== false, click: () => onMediaAt(contents, params, 'el.controls = !el.controls;') },
      isVideo ? { label: L('PIP 모드(화면 속 화면)'), enabled: f.canShowPictureInPicture !== false, click: () => onMediaAt(contents, params, 'if (document.pictureInPictureElement === el) document.exitPictureInPicture(); else el.requestPictureInPicture().catch(()=>{});') } : null,
      isWebUrl(src) ? { label: L(isVideo ? '새 탭에서 동영상 열기' : '새 탭에서 오디오 열기'), click: () => send({ action: 'open-tab', url: src, isVault }) } : null,
      isWebUrl(src) && f.canSave !== false ? { label: L(isVideo ? '다른 이름으로 동영상 저장...' : '다른 이름으로 오디오 저장...'), click: () => contents.downloadURL(src) } : null,
      isWebUrl(src) ? { label: L(isVideo ? '동영상 주소 복사' : '오디오 주소 복사'), click: () => clipboard.writeText(src) } : null,
      sep,
    );
  }

  // Editable fields: the usual edit commands.
  if (params.isEditable) {
    const e = params.editFlags || {};
    out.edit.push(
      { label: L('실행 취소'), role: 'undo', enabled: e.canUndo !== false, accelerator: 'CmdOrCtrl+Z' },
      { label: L('다시 실행'), role: 'redo', enabled: e.canRedo !== false, accelerator: 'CmdOrCtrl+Shift+Z' },
      sep,
      { label: L('잘라내기'), role: 'cut', enabled: e.canCut !== false, accelerator: 'CmdOrCtrl+X' },
      { label: L('복사'), role: 'copy', enabled: e.canCopy !== false, accelerator: 'CmdOrCtrl+C' },
      { label: L('붙여넣기'), role: 'paste', enabled: e.canPaste !== false, accelerator: 'CmdOrCtrl+V' },
      { label: L('일반 텍스트로 붙여넣기'), role: 'pasteAndMatchStyle', enabled: e.canPaste !== false, accelerator: 'CmdOrCtrl+Shift+V' },
      { label: L('모두 선택'), role: 'selectAll', enabled: e.canSelectAll !== false, accelerator: 'CmdOrCtrl+A' },
      sep,
    );
  }

  // Selected text that is a web address: go there.
  const sel = String(params.selectionText || '').trim();
  if (sel && !params.isEditable) {
    const asUrl = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(sel) && sel.length < 300 ? (isWebUrl(sel) ? sel : `https://${sel}`) : '';
    if (asUrl) out.selection.push({ label: `${L('이동')}: ${sel.slice(0, 40)}`, click: () => send({ action: 'open-tab', url: asUrl, isVault }) });
    out.selection.push({ label: L('인쇄...'), click: () => send({ action: 'menu', act: 'print' }) });
  }

  // Plain page area (no link / media / selection / field).
  if (!params.linkURL && !params.mediaType?.match(/image|video|audio/) && !sel && !params.isEditable) {
    const pageUrl = contents.getURL();
    out.page.push(
      sep,
      { label: L('다른 이름으로 저장...'), accelerator: 'CmdOrCtrl+S', click: () => send({ action: 'menu', act: 'save-page' }) },
      { label: L('인쇄...'), accelerator: 'CmdOrCtrl+P', click: () => send({ action: 'menu', act: 'print' }) },
      !isVault ? { label: L('번역'), click: () => send({ action: 'menu', act: 'translate' }) } : null,
      isWebUrl(pageUrl) ? { label: L('이 페이지의 QR 코드 만들기'), click: () => sendQr(pageUrl, send) } : null,
      isWebUrl(pageUrl) ? { label: L('페이지 소스 보기'), accelerator: 'CmdOrCtrl+U', click: () => send({ action: 'view-source', url: pageUrl, isVault }) } : null,
    );
  }

  for (const k of Object.keys(out)) out[k] = out[k].filter(Boolean);
  return out;
}

function sendQr(url, send) {
  try {
    require('qrcode').toDataURL(url, { margin: 1, width: 260, errorCorrectionLevel: 'M' })
      .then((dataUrl) => send({ action: 'qr', url, image: dataUrl }))
      .catch(() => {});
  } catch {}
}

// Extra in-page shortcuts (Chrome's), returned as an action name for the shell.
function shortcutAction(input) {
  const ctrl = Boolean(input.control || input.meta);
  const shift = Boolean(input.shift);
  const alt = Boolean(input.alt);
  const key = String(input.key || '').toLowerCase();
  if (ctrl && !alt && !shift && key === 'p') return 'print';
  if (ctrl && !alt && !shift && key === 's') return 'save-page';
  if (ctrl && !alt && !shift && key === 'u') return 'view-source';
  if (ctrl && !alt && !shift && key === 'd') return 'bookmark';
  if (ctrl && !alt && !shift && key === 'h') return 'history';
  if (ctrl && !alt && !shift && key === 'n') return 'new-window';
  if (ctrl && !alt && shift && key === 'delete') return 'clear-data';
  if (ctrl && !alt && shift && key === 'b') return 'toggle-bookmarks-bar';
  if (ctrl && !alt && !shift && /^[1-9]$/.test(key)) return `tab-${key}`;
  if (ctrl && !alt && (key === '=' || key === '+')) return 'zoom-in';
  if (ctrl && !alt && key === '-') return 'zoom-out';
  if (ctrl && !alt && key === '0') return 'zoom-reset';
  if (alt && !ctrl && key === 'arrowleft') return 'back';
  if (alt && !ctrl && key === 'arrowright') return 'forward';
  if (alt && !ctrl && key === 'home') return 'home';
  return '';
}

module.exports = { contextItems, shortcutAction };
