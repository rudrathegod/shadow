// Interface to Shadow's privileged helper (com.shadow.overlay.privileged).
// The helper runs as root via SMJobBless and can kill any process by name.

const { execFile } = require('child_process');
const path = require('path');

// In dev: `make` in helper/ first.
// In production: electron-builder copies the binaries into the app bundle.
function installerPath() {
  try {
    const { app } = require('electron');
    if (app.isPackaged) {
      // Contents/MacOS/shadow -> Contents -> Contents/Resources/helper/installer
      const contents = path.dirname(path.dirname(app.getPath('exe')));
      return path.join(contents, 'Resources', 'helper', 'installer');
    }
  } catch (_) {}
  return path.join(__dirname, '../helper/installer');
}

function run(args) {
  return new Promise((resolve, reject) => {
    execFile(installerPath(), args, { timeout: 10000 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr.trim() || err.message));
      resolve(stdout.trim());
    });
  });
}

// Shows macOS auth dialog, installs helper to /Library/PrivilegedHelperTools/.
// Must be called from main process; prompts the user once.
function install() {
  return run(['--install']);
}

// Asks the running helper to SIGKILL all processes whose name contains `name`.
// Returns the number of processes killed.
async function killProcess(name) {
  const out = await run(['--kill', name]);
  const m = out.match(/killed (\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

// Returns true if the helper daemon is running and reachable.
async function ping() {
  try { await run(['--ping']); return true; }
  catch (_) { return false; }
}

module.exports = { install, killProcess, ping };
