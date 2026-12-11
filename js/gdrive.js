// Google Drive: autentificare (Google Identity Services, permisiunea drive.file – aplicația vede doar
// fișierele create de ea), dosarul aplicației, încărcare (simplă sau „resumable”), listare, descărcare, ștergere.
// Tokenul stă doar în memorie (≈1 oră) și se cere din nou la nevoie.
import { GOOGLE_CLIENT_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UP = 'https://www.googleapis.com/upload/drive/v3';
const GIS = 'https://accounts.google.com/gsi/client';
export const FOLDER = 'Colecții (aplicație)';
const LS_ID = 'colectii.drive.clientId';
const LS_CONN = 'colectii.drive.connected';

export const clientId = () => localStorage.getItem(LS_ID) || GOOGLE_CLIENT_ID || '';
export function setClientId(v) {
  v = String(v || '').trim();
  if (v) localStorage.setItem(LS_ID, v); else localStorage.removeItem(LS_ID);
  token = null; tokenClient = null;
}
export const isConfigured = () => !!(backend || clientId());

let token = null, tokenExp = 0, tokenClient = null, folderId = null;
// Pentru teste: { fetch, simpleMax, chunk } înlocuiește Google (fără autentificare).
let backend = null;
export function setBackend(b) { backend = b; token = null; folderId = null; }

let SIMPLE_MAX = 5 * 1024 * 1024;       // până aici: încărcare într-o singură cerere
let CHUNK = 8 * 1024 * 1024;            // „resumable”: bucăți multiplu de 256 KB
const lim = () => ({ simple: backend?.simpleMax ?? SIMPLE_MAX, chunk: backend?.chunk ?? CHUNK });

export class DriveError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const MSG = {
  offline: 'Nu există conexiune la internet. Încearcă din nou când telefonul este online.',
  config: 'Google Drive nu este configurat: lipsește Client ID-ul (Colecții ⋮ → Google Drive → Setări).',
  cancel: 'Conectarea la Google a fost anulată.',
  popup: 'Fereastra de conectare Google nu s-a putut deschide. Verifică dacă browserul blochează ferestrele noi.',
  denied: 'Google Drive nu a permis accesul. La conectare, permite aplicației accesul la fișierele create de ea.',
  quota: 'Spațiul din Google Drive este plin. Eliberează spațiu în Drive sau păstrează mai puține copii.',
  notfound: 'Fișierul nu mai există în Google Drive.',
  auth: 'Este nevoie de conectarea la Google.',
  http: 'Comunicarea cu Google Drive nu a reușit.',
};
const err = (code, extra = '') => new DriveError(code, (MSG[code] || 'Eroare Google Drive.') + extra);

export const hasToken = () => !!backend || (!!token && Date.now() < tokenExp - 60000);
export const wasConnected = () => !!localStorage.getItem(LS_CONN);

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = GIS; s.async = true;
    s.onload = () => res();
    s.onerror = () => { s.remove(); rej(err(navigator.onLine ? 'popup' : 'offline')); };
    document.head.append(s);
  });
}

// Token de acces. interactive=false: doar cel din memorie (fără fereastră Google).
export async function getToken(interactive = true) {
  if (backend) return 'test';
  if (hasToken()) return token;
  if (!navigator.onLine) throw err('offline');
  if (!interactive) throw err('auth');
  const id = clientId();
  if (!id) throw err('config');
  await loadGis();
  const oauth = window.google.accounts.oauth2;
  return new Promise((res, rej) => {
    tokenClient = oauth.initTokenClient({
      client_id: id, scope: SCOPE,
      callback: r => {
        if (r.error) return rej(err(r.error === 'access_denied' ? 'denied' : 'auth', ` (${r.error})`));
        if (!oauth.hasGrantedAllScopes(r, SCOPE)) return rej(err('denied'));
        token = r.access_token;
        tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        localStorage.setItem(LS_CONN, '1');
        res(token);
      },
      error_callback: e => rej(err(e?.type === 'popup_closed' ? 'cancel' : 'popup')),
    });
    tokenClient.requestAccessToken({ prompt: wasConnected() ? '' : 'consent' });
  });
}

export function disconnect() {
  const t = token;
  token = null; folderId = null; localStorage.removeItem(LS_CONN);
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t, () => {});
}

// Cerere către Drive, cu erorile traduse. 401 -> tokenul se cere din nou o dată.
async function call(url, opts = {}, { interactive = true, raw = false } = {}, again = true) {
  const tk = await getToken(interactive);
  const f = backend?.fetch || fetch;
  let res;
  try {
    res = await f(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + tk } });
  } catch {
    throw err(navigator.onLine ? 'http' : 'offline', navigator.onLine ? ' Verifică conexiunea la internet și încearcă din nou.' : '');
  }
  if (res.status === 401 && again && !backend) { token = null; return call(url, opts, { interactive, raw }, false); }
  if (raw && (res.ok || res.status === 308)) return res;
  if (!res.ok) {
    let reason = '';
    try { const j = await res.json(); reason = j?.error?.errors?.[0]?.reason || j?.error?.status || ''; } catch { /* fără detalii */ }
    if (/storageQuotaExceeded|quotaExceeded/i.test(reason)) throw err('quota');
    if (res.status === 403 || res.status === 401) throw err('denied');
    if (res.status === 404) throw err('notfound');
    throw err('http', ` (cod ${res.status}${reason ? ', ' + reason : ''})`);
  }
  return res;
}
const getJson = async (url, opts, o) => (await call(url, opts, o)).json();
const q = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

// Dosarul aplicației (creat la prima folosire).
export async function ensureFolder(o) {
  if (folderId) return folderId;
  const query = `name='${q(FOLDER)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const r = await getJson(`${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&spaces=drive`, {}, o);
  if (r.files?.length) return (folderId = r.files[0].id);
  const c = await getJson(`${API}/files?fields=id`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder', appProperties: { colectii: 'folder' } }),
  }, o);
  return (folderId = c.id);
}

const FIELDS = 'id,name,size,createdTime,modifiedTime,appProperties';

// Copiile din dosarul aplicației, cele mai noi primele. props: filtru pe appProperties ({ cid: '…' }).
export async function listFiles(props = {}, o) {
  const folder = await ensureFolder(o);
  let query = `'${folder}' in parents and trashed=false`;
  for (const [k, v] of Object.entries(props)) query += ` and appProperties has { key='${q(k)}' and value='${q(String(v))}' }`;
  const out = [];
  let page = '';
  do {
    const r = await getJson(`${API}/files?q=${encodeURIComponent(query)}&orderBy=createdTime desc&pageSize=1000&fields=nextPageToken,files(${FIELDS})&spaces=drive${page ? '&pageToken=' + page : ''}`, {}, o);
    out.push(...(r.files || []));
    page = r.nextPageToken || '';
  } while (page);
  return out.sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime)));
}

// Încarcă un fișier în dosarul aplicației. onProgress(fracție 0..1). -> { id, name, size, createdTime }
export async function upload(name, blob, appProperties = {}, { onProgress, ...o } = {}) {
  const folder = await ensureFolder(o);
  const meta = { name, parents: [folder], mimeType: blob.type || 'application/json', appProperties };
  const { simple, chunk } = lim();
  if (blob.size <= simple) {
    const b = 'colectii' + Math.random().toString(36).slice(2);
    const body = new Blob([
      `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
      `--${b}\r\nContent-Type: ${meta.mimeType}\r\n\r\n`, blob, `\r\n--${b}--`,
    ]);
    const r = await getJson(`${UP}/files?uploadType=multipart&fields=${FIELDS}`, {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body,
    }, o);
    onProgress?.(1);
    return r;
  }
  // fișiere mari: sesiune „resumable”, trimisă pe bucăți
  const start = await call(`${UP}/files?uploadType=resumable&fields=${FIELDS}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': meta.mimeType, 'X-Upload-Content-Length': String(blob.size) },
    body: JSON.stringify(meta),
  }, { ...o, raw: true });
  const loc = start.headers.get('Location');
  if (!loc) throw err('http', ' (sesiunea de încărcare nu a pornit)');
  let pos = 0;
  for (let tries = 0; ;) {
    const end = Math.min(pos + chunk, blob.size);
    let res;
    try {
      res = await call(loc, { method: 'PUT', headers: { 'Content-Range': `bytes ${pos}-${end - 1}/${blob.size}` }, body: blob.slice(pos, end) }, { ...o, raw: true });
    } catch (e) {
      // întreruperi scurte: se reia de unde a rămas (de câteva ori)
      if (e.code === 'http' && ++tries <= 3) { await new Promise(r => setTimeout(r, 1500 * tries)); continue; }
      throw e;
    }
    if (res.status === 308) {
      const rg = res.headers.get('Range');
      pos = rg ? Number(rg.split('-')[1]) + 1 : end;
      onProgress?.(pos / blob.size);
      continue;
    }
    onProgress?.(1);
    return res.json();
  }
}

// Conținutul unui fișier, ca text.
export async function downloadText(id, o) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, o)).text();
}

// Conținutul unui fișier, ca Blob (browserul îl poate ține pe disc, nu în memoria paginii).
export async function downloadBlob(id, o) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, o)).blob();
}

export async function removeFile(id, o) {
  await call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }, o);
}
