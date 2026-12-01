const CATALOG_URL = 'https://tau-browser.vercel.app/release-labels.json';
const REFRESH_MS = 60_000;

async function fetchOfficialCatalog() {
  const response = await fetch(CATALOG_URL, {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  return response.json();
}

function createReleaseDisplay({ version, fallback, fetchCatalog = fetchOfficialCatalog, onChange }) {
  const series = version.split('.').slice(0, 2).join('.');
  let label = fallback;
  const refresh = async () => {
    let next;
    try {
      const catalog = await fetchCatalog();
      next = catalog?.[version] ?? catalog?.[series];
    } catch {
      return;
    }
    if (typeof next !== 'string' || !/^\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?: (?:Alpha|Beta|Preview)(?: \d{1,3})?)?$/.test(next) || next === label) return;
    label = next;
    onChange(label);
  };
  return { get: () => label, refresh };
}

module.exports = { createReleaseDisplay, REFRESH_MS };
