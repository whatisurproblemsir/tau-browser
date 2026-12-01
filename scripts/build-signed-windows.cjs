const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const key = process.env.TAU_UPDATE_PRIVATE_KEY_FILE;
if (process.platform !== 'win32' || !key || !fs.existsSync(key)) {
  console.error('A Windows host and an accessible TAU_UPDATE_PRIVATE_KEY_FILE are required.');
  process.exit(1);
}

const project = path.resolve(__dirname, '..');
for (const script of ['generate-icon.js', 'build-windows.js', 'sign-update.cjs']) {
  const { error, status } = spawnSync(process.execPath, [path.join(__dirname, script)], {
    cwd: project,
    stdio: 'inherit',
  });
  if (error || status !== 0) {
    if (error) console.error(error.message);
    process.exit(status ?? 1);
  }
}
