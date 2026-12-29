import { app, BrowserWindow, ipcMain, Menu, nativeTheme, protocol, session, shell, systemPreferences, type IpcMainInvokeEvent } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { AUFRUFE } from '../bruecke.ts';
import { diensteEinrichten } from './dienste.ts';
import { RECHENFENSTER } from './rechnen.ts';

/* Absicherung nach https://www.electronjs.org/docs/latest/tutorial/security */

const URSPRUNG = 'app://englisch';
const OBERFLAECHE = path.join(import.meta.dirname, '../renderer');
const LAUFZEIT = app.isPackaged ? path.join(process.resourcesPath, 'laufzeit') : path.join(app.getAppPath(), 'ressourcen/laufzeit');

const CSP = [
  "default-src 'none'",
  // WebAssembly rechnet die Aussprachebewertung, anderer nachgeladener Code bleibt verboten.
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png',
  txt: 'text/plain; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', mp3: 'audio/mpeg', onnx: 'application/octet-stream',
};

let fenster: BrowserWindow | null = null;
let schliessen: (() => Promise<void> | null) | null = null;
/** Beim Schließen bekommt die Oberfläche kurz Zeit für den letzten Abgleich. Das Fenster ist dann schon weg. */
let warten: ReturnType<typeof setTimeout> | null = null;
let darfZu = false;
function zumachen(): void {
  if (!warten) return;
  clearTimeout(warten);
  warten = null;
  darfZu = true;
  fenster?.close();
}

// Für Tests: alles in einen eigenen Ordner, damit der echte Lernstand unberührt bleibt.
if (process.env.ENGLISCH_DATEN) for (const o of ['userData', 'documents'] as const) app.setPath(o, path.resolve(process.env.ENGLISCH_DATEN));

protocol.registerSchemesAsPrivileged(['app', ...RECHENFENSTER].map((scheme) => ({ scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } })));

async function ausliefern(req: Request): Promise<Response> {
  const u = new URL(req.url);
  if (u.origin !== URSPRUNG && u.host !== 'englisch') return new Response(null, { status: 404 });
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
  let pfad: string;
  try {
    pfad = decodeURIComponent(u.pathname).slice(1) || 'index.html';
  } catch {
    return new Response(null, { status: 400 });
  }
  const endung = path.extname(pfad).slice(1).toLowerCase();
  const voll = path.resolve(OBERFLAECHE, pfad);
  if (!voll.startsWith(OBERFLAECHE + path.sep) || !MIME[endung]) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(voll)), {
      headers: {
        'Content-Type': MIME[endung], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
        // Beides zusammen schottet die Seite ab. Erst dann darf die Aussprachebewertung mehrere Prozessorkerne nutzen.
        'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin',
        // Der Rechenhelfer im Hintergrund bekommt dieselben Regeln wie die Seite.
        ...(endung === 'html' || endung === 'js' ? { 'Content-Security-Policy': CSP } : {}),
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function fensterOeffnen(): void {
  fenster = new BrowserWindow({
    width: 1240, height: 860, minWidth: 420, minHeight: 600, show: false, title: 'Englisch-Werkstatt', autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f161c' : '#eef1f3',
    ...(process.platform === 'linux' ? { icon: path.join(OBERFLAECHE, 'symbol-512.png') } : {}),
    webPreferences: { preload: path.join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, spellcheck: false },
  });
  fenster.once('ready-to-show', () => fenster?.show());
  darfZu = false;
  fenster.on('close', (e) => {
    if (darfZu || !fenster || fenster.webContents.isCrashed()) return;
    e.preventDefault();
    if (warten) return;
    warten = setTimeout(zumachen, 6000);
    fenster.hide();
    fenster.webContents.send('schluss', null);
  });
  // Fährt Windows herunter, bleibt keine Zeit. Dann holt der nächste Start den Abgleich nach.
  if (process.platform === 'win32') fenster.on('query-session-end', () => (darfZu = true));
  fenster.on('closed', () => (fenster = null));
  void fenster.loadURL(`${URSPRUNG}/index.html`);
}

const eigene = (url: string): boolean => url.startsWith(`${URSPRUNG}/`);
const istOberflaeche = (e: IpcMainInvokeEvent): boolean => {
  const f = e.senderFrame;
  return !!f && !!fenster && e.sender === fenster.webContents && f === e.sender.mainFrame && eigene(f.url);
};

const menue = (): Menu =>
  Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    { label: 'Bearbeiten', submenu: [{ role: 'undo', label: 'Rückgängig' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' }, { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einfügen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'Ansicht', submenu: [{ role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Normale Größe' }, { role: 'togglefullscreen', label: 'Vollbild' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const, label: 'Entwicklerwerkzeuge' }])] },
    { label: 'Fenster', submenu: [{ role: 'minimize', label: 'Verkleinern' }, { role: 'close', label: 'Schließen' }] },
  ]);

app.on('web-contents-created', (_e, wc) => {
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.on('will-frame-navigate', (e) => {
    if (fenster && wc === fenster.webContents && !(e.isMainFrame && eigene(e.url))) e.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (fenster && wc === fenster.webContents && /^(https:|mailto:)/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
});

// Chromium lädt sonst beim Start ein Wörterbuch von einem Google-Server. Erst die leere Sprachliste verwirft den Abruf.
if (process.platform !== 'darwin')
  app.on('session-created', (s) => {
    s.setSpellCheckerLanguages([]);
    s.setSpellCheckerEnabled(false);
  });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    // Gleich nach dem Schließen wieder geöffnet: Das alte Fenster kommt zurück.
    if (warten) clearTimeout(warten);
    warten = null;
    fenster?.show();
    if (fenster?.isMinimized()) fenster.restore();
    fenster?.focus();
  });
  app.commandLine.appendSwitch('lang', 'de-DE');
  // Unter Linux findet Chromium die Stimmen zum Vorlesen nur mit dieser Angabe.
  if (process.platform === 'linux') app.commandLine.appendSwitch('enable-speech-dispatcher');
  void app.whenReady().then(() => {
    // Mikrofon nur für die eigene Oberfläche. Kamera, Standort und alles andere für niemanden.
    session.defaultSession.setPermissionRequestHandler((w, recht, antwort, d) => {
      const mikrofon = recht === 'media' && w === fenster?.webContents && d.isMainFrame && eigene(d.requestingUrl) && 'mediaTypes' in d && d.mediaTypes?.join() === 'audio';
      if (mikrofon && process.platform === 'darwin') void systemPreferences.askForMediaAccess('microphone').then(antwort, () => antwort(false));
      else antwort(mikrofon || recht === 'clipboard-sanitized-write');
    });
    session.defaultSession.setPermissionCheckHandler((_w, recht, ursprung, d) => recht === 'clipboard-sanitized-write' || (recht === 'media' && d.mediaType === 'audio' && d.isMainFrame && ursprung.startsWith(URSPRUNG)));
    protocol.handle('app', ausliefern);
    Menu.setApplicationMenu(menue());
    const d = diensteEinrichten(() => fenster, LAUFZEIT, zumachen);
    schliessen = d.schliessen;
    for (const name of AUFRUFE)
      ipcMain.handle(name, async (e, ...a: unknown[]) => {
        if (!istOberflaeche(e)) throw new Error('Nicht erlaubt');
        try {
          return { wert: await (d.dienste[name] as (...x: unknown[]) => unknown)(...a) };
        } catch (f) {
          return { fehler: f instanceof Error ? f.message : String(f) };
        }
      });
    fensterOeffnen();
    app.on('activate', () => {
      if (!fenster) fensterOeffnen();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  let geschlossen = false;
  app.on('will-quit', (e) => {
    if (geschlossen) return;
    geschlossen = true;
    const ende = schliessen?.();
    if (!ende) return;
    e.preventDefault();
    void ende.then(() => app.quit());
  });
}
