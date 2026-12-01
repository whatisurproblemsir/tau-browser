const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createReleaseDisplay } = require('../src/main/release-display');

test('release label updates without changing the build and survives a bad response', async () => {
  let catalog = { '1.4': '0.4 Beta 2', '1.5': '0.5 Alpha' };
  const labels = [];
  const release = createReleaseDisplay({
    version: '1.4.1', fallback: '0.4 Beta',
    fetchCatalog: async () => catalog, onChange: value => labels.push(value)
  });
  assert.equal(release.get(), '0.4 Beta');
  await release.refresh();
  await release.refresh();
  assert.equal(release.get(), '0.4 Beta 2');
  assert.deepEqual(labels, ['0.4 Beta 2']);
  catalog = { '1.4': '<img src=x>' };
  await release.refresh();
  assert.equal(release.get(), '0.4 Beta 2');
});
