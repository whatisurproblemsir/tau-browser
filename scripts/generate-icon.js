const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');
const MASTER_PNG = path.join(ASSETS_DIR, 'tau-logo-master.png');
if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });
if (!fs.existsSync(MASTER_PNG)) {
  throw new Error(`Missing transparent Tau master logo at ${MASTER_PNG}`);
}

function buildIcoFromPngs(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  let offset = 6 + frames.length * 16;
  const entries = [];
  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += frame.png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...frames.map((f) => f.png)]);
}

const sizes = [16, 32, 48, 256];
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tau-icon-'));

try {
  const psScript = [
    'Add-Type -AssemblyName System.Drawing',
    `$src = [System.Drawing.Bitmap]::FromFile('${MASTER_PNG.replace(/'/g, "''")}')`,
    ...sizes.map((s) => {
      const outPath = path.join(tmpDir, `tau-${s}.png`).replace(/'/g, "''");
      return [
        `$dst = New-Object System.Drawing.Bitmap(${s}, ${s}, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)`,
        `$g = [System.Drawing.Graphics]::FromImage($dst)`,
        `$g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy`,
        `$g.Clear([System.Drawing.Color]::Transparent)`,
        `$g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver`,
        `$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic`,
        `$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality`,
        `$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality`,
        `$g.DrawImage($src, 0, 0, ${s}, ${s})`,
        `$g.Dispose()`,
        `$dst.Save('${outPath}', [System.Drawing.Imaging.ImageFormat]::Png)`,
        `$dst.Dispose()`,
      ].join('; ');
    }),
    '$src.Dispose()',
    // Draw clean 256x256 dark circular incognito Vault icon (matching Taskbar Jump List style)
    `$vMaster = New-Object System.Drawing.Bitmap(256, 256, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)`,
    `$vg = [System.Drawing.Graphics]::FromImage($vMaster)`,
    `$vg.Clear([System.Drawing.Color]::Transparent)`,
    `$vg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias`,
    `$circleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 31, 31, 38))`,
    `$vg.FillEllipse($circleBrush, 8, 8, 240, 240)`,
    `$fgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 244, 244, 246))`,
    `$penThick = New-Object System.Drawing.Pen($fgBrush, 12)`,
    `$penThick.StartCap = [System.Drawing.Drawing2D.LineCap]::Round`,
    `$penThick.EndCap = [System.Drawing.Drawing2D.LineCap]::Round`,
    // Hat brim
    `$vg.FillRectangle($fgBrush, 54, 120, 148, 12)`,
    // Hat crown trapezoid
    `$hatPts = [System.Drawing.Point[]]@((New-Object System.Drawing.Point(88, 62)), (New-Object System.Drawing.Point(168, 62)), (New-Object System.Drawing.Point(184, 114)), (New-Object System.Drawing.Point(72, 114)))`,
    `$vg.FillPolygon($fgBrush, $hatPts)`,
    // Incognito glasses (two crisp rings + bridge)
    `$vg.DrawEllipse($penThick, 68, 144, 46, 46)`,
    `$vg.DrawEllipse($penThick, 142, 144, 46, 46)`,
    `$vg.DrawLine($penThick, 114, 165, 142, 165)`,
    `$penThick.Dispose(); $fgBrush.Dispose(); $circleBrush.Dispose(); $vg.Dispose()`,
    ...sizes.map((s) => {
      const vOut = path.join(tmpDir, `vault-${s}.png`).replace(/'/g, "''");
      return [
        `$vd = New-Object System.Drawing.Bitmap(${s}, ${s}, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)`,
        `$vdg = [System.Drawing.Graphics]::FromImage($vd)`,
        `$vdg.Clear([System.Drawing.Color]::Transparent)`,
        `$vdg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic`,
        `$vdg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias`,
        `$vdg.DrawImage($vMaster, 0, 0, ${s}, ${s})`,
        `$vdg.Dispose()`,
        `$vd.Save('${vOut}', [System.Drawing.Imaging.ImageFormat]::Png)`,
        `$vd.Dispose()`,
      ].join('; ');
    }),
    '$vMaster.Dispose()',
  ].join('\n');

  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    stdio: 'pipe',
  });

  const frames = sizes.map((s) => ({
    size: s,
    png: fs.readFileSync(path.join(tmpDir, `tau-${s}.png`)),
  }));
  const vaultFrames = sizes.map((s) => ({
    size: s,
    png: fs.readFileSync(path.join(tmpDir, `vault-${s}.png`)),
  }));

  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), frames[frames.length - 1].png);
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), buildIcoFromPngs(frames));
  fs.writeFileSync(path.join(ASSETS_DIR, 'vault-icon.png'), vaultFrames[vaultFrames.length - 1].png);
  fs.writeFileSync(path.join(ASSETS_DIR, 'vault-icon.ico'), buildIcoFromPngs(vaultFrames));
  console.log('Generated transparent Tau assets/icon.* and incognito assets/vault-icon.*');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
