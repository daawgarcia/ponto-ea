// Ponto EA — processo principal (Electron)
// Guarda os dados só neste computador, em %APPDATA%/Ponto EA.
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const netSocket = require('net');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

const APP_DIR = path.join(__dirname, 'app');
app.commandLine.appendSwitch('lang', 'pt-BR');
let win = null;

function dataDir() { return app.getPath('userData'); }
function dbFile() { return path.join(dataDir(), 'dados.json'); }
function backupDir() { return path.join(dataDir(), 'backups'); }

function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

function backupOnce(content) {
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(backupDir(), `dados-${day}.json`);
  if (!fs.existsSync(file)) {
    writeAtomic(file, content);
    // mantém os 60 backups mais recentes
    const all = fs.readdirSync(backupDir()).filter(f => f.startsWith('dados-')).sort();
    all.slice(0, Math.max(0, all.length - 60)).forEach(f => {
      try { fs.unlinkSync(path.join(backupDir(), f)); } catch (e) { /* ignora */ }
    });
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Ponto EA',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadURL('app://local/index.html');
}

app.whenReady().then(() => {
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(APP_DIR, rel));
    if (!file.startsWith(APP_DIR)) return new Response('Não encontrado', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---------- Banco de dados local ----------
ipcMain.handle('db:load', () => {
  try { return fs.readFileSync(dbFile(), 'utf8'); } catch (e) { return null; }
});

ipcMain.handle('db:save', (_e, content) => {
  writeAtomic(dbFile(), content);
  backupOnce(content);
  return true;
});

ipcMain.handle('app:paths', () => ({ dados: dataDir(), backups: backupDir() }));

// ---------- Arquivos ----------
ipcMain.handle('file:open', async (_e, opts) => {
  const r = await dialog.showOpenDialog(win, {
    title: opts && opts.title || 'Escolher arquivo',
    properties: ['openFile'],
    filters: opts && opts.filters || []
  });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  return { name: path.basename(p), path: p, data: new Uint8Array(fs.readFileSync(p)) };
});

ipcMain.handle('folder:choose', async (_e, title) => {
  const r = await dialog.showOpenDialog(win, { title: title || 'Escolher pasta', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths.length) return null;
  return r.filePaths[0];
});

ipcMain.handle('file:save', (_e, { folder, relPath, data }) => {
  const safe = relPath.split(/[\\/]/).map(s => s.replace(/[<>:"|?*\x00-\x1f]/g, '').trim()).filter(Boolean);
  const full = path.join(folder, ...safe);
  if (!full.startsWith(path.normalize(folder))) throw new Error('Caminho inválido');
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, Buffer.from(data));
  return full;
});

ipcMain.handle('file:saveAs', async (_e, { defaultName, data, filters }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName, filters: filters || [] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(data));
  return r.filePath;
});

ipcMain.handle('shell:open', (_e, p) => shell.openPath(p));

// ---------- Pasta vigiada ----------
// O programa do relógio salva a exportação numa pasta; o app importa sozinho os arquivos novos.
let watchTimer = null;
let watchCfg = null;
function seenFile() { return path.join(dataDir(), 'pasta-vigiada.json'); }
function loadSeen() { try { return JSON.parse(fs.readFileSync(seenFile(), 'utf8')); } catch (e) { return {}; } }

function scanFolder() {
  if (!watchCfg || !watchCfg.folder || !win) return;
  let names;
  try { names = fs.readdirSync(watchCfg.folder); } catch (e) { return; }
  const seen = loadSeen();
  let changed = false;
  for (const name of names) {
    if (!/\.(xlsx|txt|afd|csv)$/i.test(name) || name.startsWith('~$')) continue;
    const full = path.join(watchCfg.folder, name);
    let st;
    try { st = fs.statSync(full); } catch (e) { continue; }
    if (!st.isFile()) continue;
    const key = full + '|' + st.mtimeMs + '|' + st.size;
    if (seen[full] === key) continue;
    // espera o arquivo terminar de ser gravado
    if (Date.now() - st.mtimeMs < 5000) continue;
    seen[full] = key;
    changed = true;
    win.webContents.send('watch:file', { name, path: full, data: new Uint8Array(fs.readFileSync(full)) });
  }
  if (changed) writeAtomic(seenFile(), JSON.stringify(seen));
}

ipcMain.handle('watch:set', (_e, cfg) => {
  watchCfg = cfg && cfg.enabled ? cfg : null;
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = null;
  if (watchCfg) {
    const minutes = Math.max(1, Number(watchCfg.minutes) || 10);
    watchTimer = setInterval(scanFolder, minutes * 60 * 1000);
    setTimeout(scanFolder, 3000);
  }
  return true;
});

ipcMain.handle('watch:scanNow', () => { scanFolder(); return true; });

// ---------- Painel de Produtividade ----------
// A busca é feita aqui (e não na janela) para não esbarrar em bloqueio de navegador.
ipcMain.handle('prod:buscar', async (_e, { url, token, de, ate }) => {
  const base = String(url || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return { ok: false, msg: 'Endereço do painel inválido. Ele precisa começar com https://' };
  const headers = { Accept: 'application/json' };
  if (token) headers['x-vercel-protection-bypass'] = token;
  const q = `from=${encodeURIComponent(de)}&to=${encodeURIComponent(ate)}&refresh=1`;
  try {
    const get = async (path) => {
      const r = await fetch(`${base}${path}?${q}`, { headers, redirect: 'manual' });
      if (r.status === 401 || r.status === 403 || (r.status >= 300 && r.status < 400)) {
        throw new Error('O painel pediu login. Confira a chave de acesso em Configurações.');
      }
      const txt = await r.text();
      let json;
      try { json = JSON.parse(txt); } catch (e) { throw new Error('O painel não respondeu com dados. Confira o endereço em Configurações.'); }
      if (!r.ok) throw new Error(json.error || `O painel respondeu com erro ${r.status}.`);
      return json;
    };
    const [operadores, movimentadores] = await Promise.all([get('/api/reports/operators'), get('/api/reports/movers')]);
    return { ok: true, operadores, movimentadores };
  } catch (err) {
    const msg = /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT/i.test(String(err.message)) ? 'Sem conexão com o painel. Confira a internet deste computador.' : err.message;
    return { ok: false, msg };
  }
});

// ---------- Relógio na rede ----------
// Enquanto o modelo do relógio não é definido, só testamos se ele responde na rede.
ipcMain.handle('relogio:testar', (_e, { ip, porta }) => new Promise((resolve) => {
  const sock = new netSocket.Socket();
  const done = (ok, msg) => { sock.destroy(); resolve({ ok, msg }); };
  sock.setTimeout(4000);
  sock.once('connect', () => done(true, 'O relógio respondeu na rede.'));
  sock.once('timeout', () => done(false, 'O relógio não respondeu (tempo esgotado).'));
  sock.once('error', (err) => done(false, 'Não foi possível conectar: ' + err.message));
  sock.connect(Number(porta) || 80, ip);
}));
