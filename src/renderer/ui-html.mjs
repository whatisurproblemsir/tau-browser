import DOMPurify from '../../node_modules/dompurify/dist/purify.es.mjs';

const options = {
  FORBID_TAGS: ['base', 'embed', 'iframe', 'link', 'object', 'script', 'style', 'webview'],
  FORBID_ATTR: ['srcdoc'],
  SANITIZE_NAMED_PROPS: false, // Tau's internal controls use stable ID-based selectors.
};
const sanitize = (markup) => DOMPurify.sanitize(markup, options);
const policy = globalThis.trustedTypes?.createPolicy('tau-ui', { createHTML: sanitize });

export function setUiHtml(element, markup) {
  element.innerHTML = policy ? policy.createHTML(markup) : sanitize(markup);
}

export function replaceUiHtml(element, markup) {
  element.outerHTML = policy ? policy.createHTML(markup) : sanitize(markup);
}

export function parseUiHtml(markup) {
  return new DOMParser().parseFromString(policy ? policy.createHTML(markup) : sanitize(markup), 'text/html');
}
