// Deblocarea parolei principale cu amprenta / Face ID (WebAuthn), doar pe telefonul acesta.
// Parola principală se păstrează criptată local (localStorage „colectii.bio.<cid>”), cu o cheie care:
//  - mod „prf”: vine din autentificatorul telefonului (extensia PRF) și există doar după amprentă / Face ID;
//  - mod „key”: (telefoane fără PRF) este o cheie AES ne-exportabilă, păstrată în browser; amprenta este
//    cerută înainte de folosire, dar protecția depinde de blocarea telefonului.
// Nimic din acestea nu ajunge în fișiere sau în Google Drive.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const LS = cid => 'colectii.bio.' + cid;

export const bioInfo = cid => { try { return JSON.parse(localStorage.getItem(LS(cid)) || 'null'); } catch { return null; } };
export const bioEnabled = cid => !!bioInfo(cid);
export const bioSupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;

export async function bioAvailable() {
  if (!bioSupported()) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

// ---- cheile ne-exportabile (mod „key”), într-o bază separată
function keyDb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open('colectii-chei', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('k');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function keyOp(mode, fn) {
  const d = await keyDb();
  return new Promise((res, rej) => {
    const t = d.transaction('k', mode);
    const r = fn(t.objectStore('k'));
    t.oncomplete = () => { d.close(); res(r?.result); };
    t.onerror = () => { d.close(); rej(t.error); };
  });
}
const keyPut = (cid, key) => keyOp('readwrite', s => s.put(key, cid));
const keyGet = cid => keyOp('readonly', s => s.get(cid));
const keyDel = cid => keyOp('readwrite', s => s.delete(cid)).catch(() => {});

async function prfKey(bytes) {
  const base = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('colectii-deblocare') },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encWith(key, text) {
  const iv = rnd(12);
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text))) };
}
const decWith = async (key, v) => dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.ct)));

async function assertion(id, salt) {
  const a = await navigator.credentials.get({
    publicKey: {
      challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000,
      ...(salt ? { extensions: { prf: { eval: { first: unb64(salt) } } } } : {}),
    },
  });
  if (!a) throw new DOMException('Anulat', 'NotAllowedError');
  return a;
}
const prfOut = a => a.getClientExtensionResults?.()?.prf?.results?.first || null;

// Activează deblocarea pentru colecție (parola principală trebuie să fie cea corectă). -> 'prf' | 'key'
export async function bioEnable(cid, name, pass) {
  const salt = rnd(32);
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Colecții' },
      user: { id: rnd(16), name: `Colecții – ${name}`, displayName: `Colecții – ${name}` },
      challenge: rnd(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  if (!cred) throw new DOMException('Anulat', 'NotAllowedError');
  const id = b64(cred.rawId);
  const ext = cred.getClientExtensionResults?.() || {};
  let out = ext.prf?.results?.first || null;
  // unele platforme activează PRF la creare, dar dau valoarea doar la autentificare
  if (!out && ext.prf?.enabled) out = prfOut(await assertion(id, b64(salt)));
  let key, mode;
  if (out) { mode = 'prf'; key = await prfKey(new Uint8Array(out)); }
  else {
    mode = 'key';
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await keyPut(cid, key);
  }
  localStorage.setItem(LS(cid), JSON.stringify({ id, salt: mode === 'prf' ? b64(salt) : '', mode, wrapped: await encWith(key, pass), created: Date.now() }));
  return mode;
}

// Cere amprenta / Face ID și întoarce parola principală păstrată.
export async function bioPassword(cid) {
  const info = bioInfo(cid);
  if (!info) return null;
  const a = await assertion(info.id, info.mode === 'prf' ? info.salt : null);
  let key;
  if (info.mode === 'prf') {
    const out = prfOut(a);
    if (!out) throw new Error('Telefonul nu a dat cheia de deblocare.');
    key = await prfKey(new Uint8Array(out));
  } else {
    key = await keyGet(cid);
    if (!key) throw new Error('Cheia de deblocare lipsește de pe acest telefon.');
  }
  return decWith(key, info.wrapped);
}

export function bioDisable(cid) {
  localStorage.removeItem(LS(cid));
  return keyDel(cid);
}
