/**
 * ExtensionSync — CORS proxy (dependency-free Node server)
 * =========================================================
 *
 * Implements the same proxy contract as tools/cors-proxy-worker.js for users
 * who prefer to run the relay locally instead of on Cloudflare:
 *
 *     node cors-proxy-node.js [port]
 *
 * Then point ExtensionSync → Settings → "Web Store Proxy" at:
 *     http://localhost:8123/cors
 * (or the corresponding public URL if you expose it). Chrome's Web Store is
 * HTTPS, so an HTTP localhost proxy is fine for local use. ExtensionSync
 * appends the `url` query parameter itself; a trailing "?url=" is also
 * accepted and normalized away.
 *
 * Accepted targets are Chrome Web Store detail pages (/detail/<id>) and
 * search pages (/search/<query>) — the two page types ExtensionSync reads.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec, spawn } = require('child_process');

const TARGET_ORIGIN = 'https://chromewebstore.google.com';
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB cap
const PORT = Number(process.argv[2]) || 8123;

// Extension IDs are 32 chars from the alphabet "abcdefghijklmnop".
const ID_RE = /^[a-p]{32}$/;

let installRunning = false;

// Only proxy the Chrome Web Store's detail *and* search pages, so this relay
// cannot be abused as a generic scraping endpoint.
function isAllowedTarget(target) {
  return (
    target.startsWith(TARGET_ORIGIN + '/detail/') ||
    target.startsWith(TARGET_ORIGIN + '/search/')
  );
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function fetchWithRedirect(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'ExtensionSync' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        const next = new URL(res.headers.location, url).toString();
        resolve(fetchWithRedirect(next, redirects + 1));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => { size += c.length; if (size > MAX_BYTES) { req.destroy(); reject(new Error('too large')); } else chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks), type: res.headers['content-type'] }));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

/* ------------------------------------------------------------------ */
/* Automatic installer endpoint (/install)                             */
/* ------------------------------------------------------------------ */
// The ExtensionSync popup cannot run .cmd / node, so this local agent
// performs the install for it: validate the extension-selected IDs, close
// the browser, batch-install the matching <id>.crx files, relaunch.

function readInstallConfig() {
  let cfg = {};
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'install-config.json'), 'utf8')
      .replace(/^\uFEFF/, ''); // tolerate UTF-8 BOM (PowerShell Set-Content)
    cfg = JSON.parse(raw);
  } catch {}
  return {
    crxDir: cfg.crxDir || 'C:\\crx',
    browser: cfg.browser || 'brave',
    profile: cfg.profile || 'Default',
    relaunch: cfg.relaunch !== false
  };
}

function installLog(msg) {
  try {
    fs.appendFileSync(
      path.join(__dirname, 'install.log'),
      `${new Date().toISOString()}  ${msg}\n`,
      'utf8'
    );
  } catch {}
}

function browserExePath(browser) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pf = 'C:\\Program Files';
  const candidates = browser === 'chrome'
    ? [
        path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe')
      ]
    : [
        path.join(local, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')
      ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function hasCrx(dir, id) {
  return !!findCrxPath(dir, id);
}

function findCrxPath(dir, id) {
  const direct = path.join(dir, id + '.crx');
  if (fs.existsSync(direct)) return direct;
  if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
    const match = fs.readdirSync(dir)
      .find((n) => n.toLowerCase().startsWith(id + '_') && n.toLowerCase().endsWith('.crx'));
    if (match) return path.join(dir, match);
  }
  return null;
}

function closeBrowser(image) {
  // Graceful close first, then force — the browser must not be running when
  // Preferences / Secure Preferences are rewritten, or it will clobber them.
  return new Promise((resolve) => {
    exec(`taskkill /IM ${image}`, () => {
      setTimeout(() => exec(`taskkill /F /IM ${image}`, () => resolve()), 1500);
    });
  });
}

function launchBrowser(exe) {
  const child = spawn(exe, [], { detached: true, stdio: 'ignore' });
  child.unref();
}

// Profiles that may already contain the extension (installed from the store).
function installedEnvRoots() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return [
    ['brave', path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data')],
    ['chrome', path.join(local, 'Google', 'Chrome', 'User Data')],
    ['edge', path.join(local, 'Microsoft', 'Edge', 'User Data')]
  ];
}

function targetProfileRoot(browser) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return browser === 'chrome'
    ? path.join(local, 'Google', 'Chrome', 'User Data')
    : path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data');
}

/**
 * Finds an installed copy of the extension somewhere on this machine
 * (store installs live in <profile>\Extensions\<id>\<version>\). Returns
 * the version folder containing a manifest.json.
 */
function findInstalledExtension(id) {
  for (const [, root] of installedEnvRoots()) {
    if (!fs.existsSync(root)) continue;
    let profiles;
    try { profiles = fs.readdirSync(root); } catch { continue; }
    for (const profile of profiles) {
      if (profile !== 'Default' && !profile.startsWith('Profile')) continue;
      const extDir = path.join(root, profile, 'Extensions', id);
      if (!fs.existsSync(extDir)) continue;
      let versions;
      try { versions = fs.readdirSync(extDir); } catch { continue; }
      for (const ver of versions) {
        const candidate = path.join(extDir, ver);
        if (fs.existsSync(path.join(candidate, 'manifest.json'))) return candidate;
      }
    }
  }
  return null;
}

function runNode(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => installLog(String(d).trim()));
    child.stderr.on('data', (d) => installLog(String(d).trim()));
    child.on('exit', resolve);
  });
}

async function runInstall(ids, cfg) {
  const exportPath = path.join(os.homedir(), 'Downloads', 'extensionsync-install.json');
  fs.mkdirSync(path.dirname(exportPath), { recursive: true });
  fs.writeFileSync(exportPath, JSON.stringify({ generated: Date.now(), extensions: ids }, null, 2));

  // Resolve a source for every ID: a .crx file, or an installed copy.
  const crxIds = [];
  const copied = [];
  const missing = [];
  for (const id of ids) {
    const crx = findCrxPath(cfg.crxDir, id);
    if (crx) { crxIds.push(id); continue; }
    const source = findInstalledExtension(id);
    if (source) {
      const dest = path.join(targetProfileRoot(cfg.browser), 'ExtensionSync', id);
      try {
        fs.mkdirSync(dest, { recursive: true });
        fs.cpSync(source, dest, { recursive: true, force: true });
        copied.push({ id, dest });
        installLog(`Copy-installed ${id} from ${source}`);
        continue;
      } catch (e) {
        installLog(`Copy failed for ${id}: ${e.message}`);
      }
    }
    missing.push(id);
  }

  if (!crxIds.length && !copied.length) {
    return { ok: false, reason: `No .crx or installed copy for these IDs (missing: ${missing.join(', ')})` };
  }

  const exe = browserExePath(cfg.browser);
  const image = cfg.browser === 'chrome' ? 'chrome.exe' : 'brave.exe';
  if (!cfg.relaunch) installLog('Relaunch disabled — skipping browser close/restart');
  else if (exe) await closeBrowser(image);

  if (crxIds.length) {
    const crxExport = path.join(os.tmpdir(), `extensionsync-crx-${Date.now()}.json`);
    fs.writeFileSync(crxExport, JSON.stringify({ generated: Date.now(), extensions: crxIds }));
    await runNode([
      path.join(__dirname, 'install-crx.js'),
      '--file', crxExport,
      '--crx-dir', cfg.crxDir,
      '--browser', cfg.browser,
      '--profile', cfg.profile
    ]);
    fs.rmSync(crxExport, { force: true });
  }

  for (const c of copied) {
    await runNode([
      path.join(__dirname, 'install-crx.js'),
      '--register-id', c.id,
      '--register-path', c.dest,
      '--browser', cfg.browser,
      '--profile', cfg.profile
    ]);
  }

  if (exe && cfg.relaunch) launchBrowser(exe);
  return { ok: true, fromCrx: crxIds.length, fromInstalled: copied.length, missing: missing.length };
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(''));
  });
}

function sendJson(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}

async function handleInstall(req, res) {
  // Only calls coming from the ExtensionSync popup are accepted; any other
  // origin (a random website hitting localhost, a curl without origin) is a
  // possibly-unsolicited request and is refused.
  const origin = req.headers.origin || '';
  if (!origin.startsWith('chrome-extension://')) {
    return sendJson(res, 403, { ok: false, reason: 'Forbidden origin' });
  }

  let body;
  try { body = JSON.parse(await readBody(req)); } catch {
    return sendJson(res, 400, { ok: false, reason: 'Bad JSON body' });
  }
  const ids = Array.isArray(body?.ids)
    ? body.ids.filter((s) => typeof s === 'string' && ID_RE.test(s))
    : [];
  if (!ids.length) {
    return sendJson(res, 400, { ok: false, reason: 'No valid extension IDs (32 chars a-p)' });
  }

  if (installRunning) {
    return sendJson(res, 409, { ok: false, reason: 'An install is already running' });
  }

  const cfg = readInstallConfig();
  const present = ids.filter((id) => hasCrx(cfg.crxDir, id) || findInstalledExtension(id));
  const missing = ids.length - present.length;
  installLog(`Install requested: ${ids.length} ids (${present.length} crx found)`);
  sendJson(res, 202, { ok: true, present: present.length, missing });

  installRunning = true;
  runInstall(ids, cfg)
    .then((r) => installLog(`Install finished: ${JSON.stringify(r)}`))
    .catch((e) => installLog(`Install error: ${e.message}`))
    .finally(() => { installRunning = false; });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.end();

  const u = new URL(req.url, `http://localhost:${PORT}`);

  // Automatic install of selected extensions via the local agent.
  if (u.pathname === '/install') {
    if (req.method !== 'POST') {
      res.statusCode = 405;
      return res.end('Method not allowed');
    }
    return handleInstall(req, res);
  }

  if (req.method !== 'GET') {
    res.statusCode = 405;
    return res.end('Method not allowed');
  }

  const target = u.searchParams.get('url');
  if (!target || !isAllowedTarget(target)) {
    res.statusCode = 400;
    return res.end('Missing or disallowed url');
  }

  try {
    const data = await fetchWithRedirect(target);
    res.statusCode = data.status;
    if (data.type) res.setHeader('Content-Type', data.type);
    res.end(data.body);
  } catch {
    res.statusCode = 502;
    res.end('Proxy fetch failed');
  }
});

server.listen(PORT, () => console.log(`ExtensionSync CORS proxy on http://localhost:${PORT}/cors?url=`));
