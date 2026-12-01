// Compact Public Suffix List (PSL) subset for eTLD+1 site isolation & keychain host matching.
const PUBLIC_SUFFIXES = new Set([
  // UK
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk', 'ltd.uk', 'plc.uk', 'sch.uk', 'nhs.uk', 'police.uk',
  // Japan
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp', 'gr.jp', 'ed.jp', 'lg.jp', 'ad.jp',
  // Korea
  'co.kr', 'ne.kr', 'or.kr', 're.kr', 'pe.kr', 'go.kr', 'ac.kr', 'hs.kr', 'ms.kr', 'es.kr', 'kg.kr',
  'seoul.kr', 'busan.kr', 'daegu.kr', 'incheon.kr', 'gwangju.kr', 'daejeon.kr', 'ulsan.kr', 'gyeonggi.kr',
  // Australia & New Zealand
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz', 'school.nz', 'maori.nz',
  // China, Taiwan, Hong Kong, Singapore, India, SE Asia
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn',
  'com.tw', 'org.tw', 'net.tw', 'edu.tw', 'gov.tw', 'idv.tw',
  'com.hk', 'org.hk', 'net.hk', 'edu.hk', 'gov.hk', 'idv.hk',
  'com.sg', 'org.sg', 'net.sg', 'edu.sg', 'gov.sg',
  'co.in', 'net.in', 'org.in', 'gov.in', 'ac.in', 'edu.in', 'gen.in', 'ind.in',
  'com.my', 'org.my', 'net.my', 'gov.my', 'edu.my',
  'co.id', 'or.id', 'ac.id', 'go.id', 'web.id', 'my.id', 'sch.id',
  'co.th', 'or.th', 'ac.th', 'go.th', 'in.th', 'mi.th',
  'com.vn', 'org.vn', 'net.vn', 'gov.vn', 'edu.vn',
  'com.ph', 'org.ph', 'net.ph', 'gov.ph', 'edu.ph',
  // Americas, Europe, Middle East, Africa
  'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br', 'art.br',
  'com.mx', 'org.mx', 'net.mx', 'gob.mx', 'edu.mx',
  'com.ar', 'org.ar', 'net.ar', 'gov.ar', 'edu.ar',
  'co.za', 'org.za', 'net.za', 'gov.za', 'ac.za', 'web.za',
  'co.il', 'org.il', 'net.il', 'ac.il', 'gov.il',
  'com.tr', 'org.tr', 'net.tr', 'gov.tr', 'edu.tr', 'bel.tr', 'web.tr',
  'com.pl', 'org.pl', 'net.pl', 'gov.pl', 'edu.pl',
  'com.ru', 'org.ru', 'net.ru', 'gov.ru', 'ac.ru',
  'com.ua', 'org.ua', 'net.ua', 'gov.ua', 'edu.ua',
  'co.at', 'or.at', 'gv.at', 'ac.at',
  'com.sa', 'org.sa', 'gov.sa', 'edu.sa',
  'com.eg', 'org.eg', 'gov.eg', 'edu.eg',
  'com.ng', 'org.ng', 'gov.ng', 'edu.ng',
  'co.ke', 'or.ke', 'ac.ke', 'go.ke',
  'eu.org', 'priv.at',
  // Multi-tenant PaaS / Static Hosting / Cloud suffixes
  'github.io', 'gitlab.io', 'bitbucket.io',
  'pages.dev', 'workers.dev', 'r2.dev',
  'vercel.app', 'now.sh', 'netlify.app', 'netlify.com',
  'herokuapp.com', 'herokudns.com', 'appspot.com', 'firebaseapp.com', 'web.app', 'run.app',
  'blogspot.com', 'wordpress.com', 'tumblr.com', 'wixsite.com', 'webflow.io', 'squarespace.com',
  's3.amazonaws.com', 's3-website-us-east-1.amazonaws.com', 'cloudfront.net',
  'azurewebsites.net', 'blob.core.windows.net', 'azurestaticapps.net',
  'glitch.me', 'repl.co', 'replit.app', 'replit.dev',
  'fly.dev', 'onrender.com', 'railway.app', 'up.railway.app',
  'pythonanywhere.com', 'ngrok.io', 'ngrok-free.app', 'trycloudflare.com',
  'ddns.net', 'duckdns.org', 'no-ip.org', 'myfritz.net',
]);

function normalizeHost(host) {
  return String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function isIpOrSingleLabel(h) {
  if (!h) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')) return true;
  if (h === 'localhost' || !h.includes('.')) return true;
  return false;
}

function registrableDomain(host) {
  const h = normalizeHost(host);
  if (!h || isIpOrSingleLabel(h)) return h;
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 1) return h;

  // Check multi-label public suffixes (longest match up to 4 labels).
  for (let i = Math.max(0, parts.length - 4); i < parts.length - 1; i += 1) {
    const candidate = parts.slice(i).join('.');
    if (PUBLIC_SUFFIXES.has(candidate)) {
      if (i === 0) return candidate;
      return parts.slice(i - 1).join('.');
    }
  }
  return parts.slice(-2).join('.');
}

function isCredentialHostMatch(requestHost, storedHost) {
  const req = normalizeHost(requestHost);
  const st = normalizeHost(storedHost);
  if (!req || !st) return false;
  if (req === st) return true;
  if (isIpOrSingleLabel(req) || isIpOrSingleLabel(st)) return false;
  if (PUBLIC_SUFFIXES.has(req) || PUBLIC_SUFFIXES.has(st)) return false;

  const reqSite = registrableDomain(req);
  const stSite = registrableDomain(st);
  if (!reqSite || reqSite !== stSite) return false;

  return req === st || req.endsWith('.' + st) || st.endsWith('.' + req);
}

module.exports = { PUBLIC_SUFFIXES, normalizeHost, registrableDomain, isCredentialHostMatch };
