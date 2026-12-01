const { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { displayVersion } = require('../package.json');

async function main() {
  if (process.platform !== 'darwin') {
    throw new Error('Tau DMGs must be built on macOS with hdiutil and codesign.');
  }

  const { Arch, Platform, build } = require('electron-builder');
  const projectDir = path.resolve(__dirname, '..');
  const supported = { arm64: Arch.arm64, x64: Arch.x64 };
  const requested = process.argv.slice(2);
  if (requested.some((arch) => !Object.hasOwn(supported, arch))) {
    throw new Error('Supported macOS architectures: arm64, x64.');
  }
  const architectures = requested.length ? [...new Set(requested)].map((arch) => supported[arch]) : Object.values(supported);
  const identity = process.env.TAU_MAC_DEVELOPER_ID?.trim();
  if (identity && (!identity.startsWith('Developer ID Application:') || architectures.length !== 1)) {
    throw new Error('For an update-enabled build, specify a Developer ID Application identity and one architecture.');
  }
  const updateFeed = identity && {
    provider: 'generic',
    url: `https://e8uetp4by5agyahd.public.blob.vercel-storage.com/updates/mac/${Arch[architectures[0]]}`,
  };
  const output = identity ? `release/macos/${Arch[architectures[0]]}` : 'release/macos';
  const label = displayVersion.replace(/\s+/g, '-');
  const artifactName = `Tau-${label}-mac-\${arch}.\${ext}`;
  const artifacts = await build({
    projectDir,
    targets: Platform.MAC.createTarget(identity ? ['dmg', 'zip'] : 'dmg', ...architectures),
    publish: 'never',
    config: {
      directories: { output },
      publish: updateFeed || null,
      mac: { artifactName, ...(identity ? { identity: identity.slice('Developer ID Application:'.length).trim(), notarize: true } : {}) },
      afterSign: ({ appOutDir, packager }) => {
        const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
        execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
        if (identity) {
          const requirement = 'anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';
          execFileSync('/usr/bin/codesign', ['--verify', '-R', requirement, app], { stdio: 'inherit' });
          execFileSync('/usr/bin/xcrun', ['stapler', 'validate', app], { stdio: 'inherit' });
        }
      },
    },
  });

  for (const arch of architectures) {
    const filename = `Tau-${label}-mac-${Arch[arch]}.dmg`;
    const image = artifacts.find((artifact) => path.basename(artifact) === filename);
    if (!image) throw new Error(`Missing DMG: ${filename}`);
    execFileSync('/usr/bin/hdiutil', ['verify', image], { stdio: 'inherit' });
    console.log(`Verified disk image: ${image}`);
  }
  if (identity && (!artifacts.some((file) => file.endsWith('.zip')) ||
    !existsSync(path.join(projectDir, output, 'latest-mac.yml')))) {
    throw new Error('Update ZIP or latest-mac.yml is missing.');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
