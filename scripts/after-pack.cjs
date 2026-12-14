const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  const bundledFfmpeg = path.join(appPath, 'Contents', 'Resources', 'bin', 'ffmpeg');

  if (fs.existsSync(bundledFfmpeg)) {
    fs.chmodSync(bundledFfmpeg, 0o755);
  }

  // Ad-hoc sign the entire .app bundle (including bundled FFmpeg) so Apple Silicon (M1-M4) runs cleanly
  console.log(`Ad-hoc signing macOS bundle: ${appPath}`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
    stdio: 'inherit',
  });
};
