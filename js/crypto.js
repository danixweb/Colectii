// Câmpurile Parolă: valorile se criptează cu AES-GCM 256, cu o cheie derivată (PBKDF2-SHA256) din
// parola principală a colecției. Colecția păstrează doar { salt, iter, check } (check = un text cunoscut, criptat,
// pentru verificarea parolei). Cheia stă doar în memorie, cât timp colecția e deblocată.
// O valoare criptată: { iv, ct } (base64). Parola principală uitată = valorile nu mai pot fi citite.
import * as db from './db.js';
import { h, modal, toast, alertBox, confirmBox } from './ui.js';
import { bioEnabled, bioAvailable, bioEnable, bioPassword, bioDisable } from './biometric.js';

const ITER = 310000;
const CHECK = 'colectii-parola-ok';
export const LOCK_MINUTES = 5;
const enc = new TextEncoder(), dec = new TextDecoder();
const keys = new Map(); // cid -> CryptoKey
let lastUse = Date.now();

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derive(pass, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encWith(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { iv: b64(iv), ct: b64(ct) };
}
const decWith = async (key, v) => dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.ct)));

// Valoare criptată (obiect { iv, ct }) vs. text (parolă decriptată, doar pentru export).
export const isEncrypted = v => !!v && typeof v === 'object' && typeof v.iv === 'string' && typeof v.ct === 'string';
export const isUnlocked = cid => { touch(); return keys.has(cid); };
export const touch = () => { lastUse = Date.now(); };
export function lock(cid) { if (cid) keys.delete(cid); else keys.clear(); }

// Blocare automată după LOCK_MINUTES fără activitate (inclusiv cât timp aplicația e în fundal).
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, touch, { passive: true, capture: true });
  setInterval(() => { if (keys.size && Date.now() - lastUse > LOCK_MINUTES * 60000) lock(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastUse > LOCK_MINUTES * 60000) lock(); });
}

// Setează parola principală a unei colecții care nu are încă una.
export async function setupMaster(cid, pass) {
  const c = await db.getColectie(cid);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(pass, salt);
  c.crypto = { salt: b64(salt), iter: ITER, check: await encWith(key, CHECK) };
  await db.saveColectie(c);
  keys.set(cid, key);
  touch();
  return true;
}

// Deblochează colecția cu parola dată. -> true / false (parolă greșită)
export async function unlock(cid, pass) {
  const c = await db.getColectie(cid);
  if (!c?.crypto) return false;
  try {
    const key = await derive(pass, unb64(c.crypto.salt), c.crypto.iter || ITER);
    if ((await decWith(key, c.crypto.check)) !== CHECK) return false;
    keys.set(cid, key);
    touch();
    return true;
  } catch { return false; }
}

export async function encryptText(cid, text) {
  const key = keys.get(cid);
  if (!key) throw new Error('Colecția este blocată');
  touch();
  return encWith(key, text);
}
export async function decryptValue(cid, v) {
  if (!isEncrypted(v)) return v == null ? '' : String(v);
  const key = keys.get(cid);
  if (!key) throw new Error('Colecția este blocată');
  touch();
  return decWith(key, v);
}

// ---- Dialoguri
// Câmpuri de parolă într-o fereastră. fields: [eticheta]; -> [valori] sau null
// extra: { label, run } – buton în plus (ex. amprenta); run() întoarce true -> dialogul se închide cu 'extra'.
function askPasswords(title, labels, note, check, extra = null) {
  const inputs = labels.map(() => h('input', { type: 'password', autocomplete: 'off', enterkeyhint: 'done' }));
  return modal({
    title,
    body: close => {
      inputs.forEach((inp, i) => inp.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (i < inputs.length - 1) inputs[i + 1].focus(); else document.querySelector('.modal-btns .btn.primary')?.click();
      }));
      setTimeout(() => inputs[0].focus(), 60);
      return h('div', { class: 'stack' },
        note ? h('p', { class: 'muted small' }, note) : null,
        labels.map((l, i) => h('label', { class: 'frow' }, h('span', { class: 'flabel' }, l), inputs[i])));
    },
    buttons: [
      extra ? { label: extra.label, cls: 'ghost bio-btn', check: extra.run, value: 'extra' } : null,
      { label: 'Renunță', value: null, cls: 'ghost' },
      { label: 'OK', cls: 'primary', check: () => check(inputs.map(x => x.value)), value: () => inputs.map(x => x.value) },
    ].filter(Boolean),
  });
}

const WARN = 'Parola principală protejează câmpurile de tip Parolă din această colecție. Nu se poate recupera: dacă o uiți, valorile acestor câmpuri nu mai pot fi citite (nici din copiile de siguranță).';
const strong = ([a, b]) => {
  if (a.length < 4) { toast('Parola principală trebuie să aibă cel puțin 4 caractere', 'err'); return false; }
  if (b !== undefined && a !== b) { toast('Parolele nu coincid', 'err'); return false; }
  return true;
};

// Cere deblocarea (sau, la prima folosire, setarea parolei principale). -> true dacă cheia e disponibilă
export async function ensureUnlocked(cid) {
  if (isUnlocked(cid)) return true;
  const c = await db.getColectie(cid);
  if (!c) return false;
  if (!c.crypto) {
    const r = await askPasswords(`Parola principală – ${c.name}`, ['Parola principală', 'Repetă parola'], WARN, strong);
    if (!r) return false;
    await setupMaster(cid, r[0]);
    toast('Parola principală a fost setată');
    return true;
  }
  const bio = bioEnabled(cid) ? { label: 'Amprentă / Face ID', run: () => unlockWithBio(cid) } : null;
  for (;;) {
    const r = await askPasswords(`Deblochează „${c.name}”`, ['Parola principală'], `Câmpurile Parolă se blochează automat după ${LOCK_MINUTES} minute fără activitate.`, () => true, bio);
    if (!r) return false;
    if (r === 'extra') return true;
    if (await unlock(cid, r[0])) return true;
    toast('Parolă principală greșită', 'err');
  }
}

// Schimbă parola principală: toate valorile Parolă din colecție se re-criptează cu noua cheie.
export async function changeMaster(cid) {
  const c = await db.getColectie(cid);
  if (!c?.crypto) return ensureUnlocked(cid);
  const r = await askPasswords(`Schimbă parola principală – ${c.name}`, ['Parola actuală', 'Parola nouă', 'Repetă parola nouă'], WARN,
    ([a, b, d]) => strong([b, d]));
  if (!r) return false;
  if (!(await unlock(cid, r[0]))) { toast('Parola actuală este greșită', 'err'); return false; }
  const oldKey = keys.get(cid);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const newKey = await derive(r[1], salt);
  let n = 0;
  for (const t of await db.listTabele(cid)) {
    const pf = t.fields.filter(f => f.type === 'password');
    if (!pf.length) continue;
    const changed = [];
    for (const rec of await db.listInreg(t.id)) {
      let touched = false;
      for (const f of pf) {
        const v = rec.data[f.id];
        if (!isEncrypted(v)) continue;
        rec.data[f.id] = await encWith(newKey, await decWith(oldKey, v));
        touched = true;
        n++;
      }
      if (touched) changed.push(rec);
    }
    if (changed.length) await db.saveInregMany(changed);
  }
  c.crypto = { salt: b64(salt), iter: ITER, check: await encWith(newKey, CHECK) };
  await db.saveColectie(c);
  keys.set(cid, newKey);
  const hadBio = bioEnabled(cid);
  if (hadBio) await bioDisable(cid); // parola păstrată pentru amprentă nu mai e valabilă
  toast(`Parola principală a fost schimbată${n ? ` (${n} valori re-criptate)` : ''}${hadBio ? '. Activează din nou deblocarea cu amprenta.' : ''}`);
  return true;
}

// Înainte de salvarea unei înregistrări: valorile Parolă scrise acum ({ plain }) se criptează.
// -> datele gata de salvat sau null (colecția nu a fost deblocată)
export async function encryptPending(t, data) {
  const pf = t.fields.filter(f => f.type === 'password' && data[f.id] && typeof data[f.id] === 'object' && 'plain' in data[f.id]);
  if (!pf.length) return data;
  if (!(await ensureUnlocked(t.colectieId))) return null;
  const out = { ...data };
  for (const f of pf) out[f.id] = out[f.id].plain ? await encryptText(t.colectieId, out[f.id].plain) : null;
  return out;
}

// Pentru export: rândurile cu parolele decriptate (text), dacă utilizatorul vrea și colecția e deblocată.
// -> rândurile (aceleași, dacă parolele rămân ascunse)
export async function rowsForExport(t, rows, ask) {
  const pf = t.fields.filter(f => f.type === 'password');
  if (!pf.length || !rows.some(r => pf.some(f => isEncrypted(r.data?.[f.id])))) return rows;
  if (!(await ask())) return rows;
  if (!(await ensureUnlocked(t.colectieId))) return rows;
  return Promise.all(rows.map(async r => {
    const data = { ...r.data };
    for (const f of pf) if (isEncrypted(data[f.id])) data[f.id] = await decryptValue(t.colectieId, data[f.id]);
    return { ...r, data };
  }));
}

// Valorile Parolă ale înregistrărilor unui tabel trec de pe cheia colecției `from` pe cheia colecției `to`
// (mutare / copiere în altă colecție). Cere deblocarea ambelor (la destinație, setarea parolei principale dacă lipsește).
// Modifică înregistrările primite (în memorie). -> true dacă s-a putut (sau nu era nimic de re-criptat)
export async function recrypt(t, recs, from, to) {
  const pf = t.fields.filter(f => f.type === 'password');
  const hit = recs.filter(r => pf.some(f => isEncrypted(r.data?.[f.id])));
  if (!hit.length || from === to) return true;
  if (!(await ensureUnlocked(from)) || !(await ensureUnlocked(to))) return false;
  for (const r of hit) {
    for (const f of pf) {
      const v = r.data[f.id];
      if (isEncrypted(v)) r.data[f.id] = await encryptText(to, await decryptValue(from, v));
    }
  }
  return true;
}

// Cheia unei colecții din alt loc (ex. fișierul unui tabel), după parola ei principală, sub id-ul temporar tmp.
// -> true dacă parola e corectă (cheia rămâne până la lock(tmp)), false dacă utilizatorul renunță.
export async function unlockForeign(tmp, cryptoObj, name) {
  for (;;) {
    const r = await askPasswords(`Parolele din „${name}”`, ['Parola principală a colecției „' + name + '”'],
      'Fișierul conține câmpuri Parolă criptate cu parola principală a colecției din care a fost salvat. Scrie-o pentru a le muta în această colecție.', () => true);
    if (!r) return false;
    try {
      const key = await derive(r[0], unb64(cryptoObj.salt), cryptoObj.iter || ITER);
      if ((await decWith(key, cryptoObj.check)) === CHECK) { keys.set(tmp, key); touch(); return true; }
    } catch { /* parolă greșită */ }
    toast('Parolă principală greșită', 'err');
  }
}

// ---- Amprentă / Face ID
// Deblochează cu amprenta. -> true dacă a reușit (altfel mesaj și false, ca dialogul cu parola să rămână deschis).
export async function unlockWithBio(cid) {
  let pass;
  try { pass = await bioPassword(cid); }
  catch (e) {
    if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') toast('Deblocarea cu amprenta nu a reușit: ' + (e?.message || e), 'err');
    return false;
  }
  if (pass != null && (await unlock(cid, pass))) return true;
  // parola principală s-a schimbat (ex. colecție restaurată din altă copie): se cere din nou activarea
  await bioDisable(cid);
  toast('Deblocarea cu amprenta nu mai este valabilă: scrie parola principală, apoi activeaz-o din nou.', 'err');
  return false;
}

// Pornește / oprește deblocarea cu amprenta pentru colecție (pe acest telefon).
export async function setupBio(cid) {
  const c = await db.getColectie(cid);
  if (!c?.crypto) return;
  if (bioEnabled(cid)) {
    if (!(await confirmBox(`Oprești deblocarea cu amprenta / Face ID pentru „${c.name}” pe acest telefon?`, 'Oprește'))) return false;
    await bioDisable(cid);
    toast('Deblocarea cu amprenta a fost oprită');
    return true;
  }
  if (!(await bioAvailable())) {
    await alertBox('Pe acest telefon (sau în acest browser) nu este disponibilă deblocarea cu amprentă / Face ID. Verifică dacă telefonul are amprenta sau Face ID configurate.', 'Amprentă / Face ID');
    return false;
  }
  const r = await askPasswords(`Amprentă / Face ID – ${c.name}`, ['Parola principală'],
    'Confirmă parola principală. După aceea colecția se va putea debloca pe acest telefon cu amprenta sau Face ID. Parola principală rămâne valabilă.', () => true);
  if (!r) return false;
  if (!(await unlock(cid, r[0]))) { toast('Parolă principală greșită', 'err'); return false; }
  try {
    const mode = await bioEnable(cid, c.name, r[0]);
    toast(mode === 'prf' ? 'Deblocarea cu amprenta / Face ID este activă' : 'Deblocarea cu amprenta este activă (protecție de bază pe acest telefon)');
    return true;
  } catch (e) {
    toast(e?.name === 'NotAllowedError' || e?.name === 'AbortError' ? 'Activarea a fost anulată' : 'Nu s-a putut activa: ' + (e?.message || e), 'err');
    return false;
  }
}
