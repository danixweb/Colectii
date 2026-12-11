// Coduri de bare și QR, fără bibliotecă (etapa 3, R8.3: etichetele cu codul din câmp).
//   code128(text) -> [lățimi: bară, spațiu, bară…] (module), cu zona liniștită inclusă la desen
//   qr(text)      -> { size, mods: [[bool]] } – mod octeți (UTF-8), corecție M, versiunile 1–10 (până la 213 octeți)
//   drawCode(g, kind, text, x, y, w, h) – desenează pe canvas în dreptunghiul dat, cu module de pixeli întregi
//                                         (marginile rămân albe, codul se centrează); întoarce false dacă nu se poate.
// QR după ISO/IEC 18004 (aceeași construcție ca implementările de referință): Reed–Solomon pe GF(256) (0x11D),
// blocurile intercalate, plasarea în zigzag, cele 8 măști cu punctajul de penalizare, informațiile de format și versiune.

// ---- Code 128: setul C pentru cifre (perechi), altfel setul B (ASCII 32–127)
const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 '
  + '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 '
  + '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 '
  + '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 '
  + '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 '
  + '114131 311141 411131 211412 211214 211232 2331112').split(' ');
export const C128_PATTERNS = C128;

// Codurile simbolurilor (cu start, sumă de control și stop) sau null dacă textul are caractere în afara ASCII 32–127.
export function code128Values(text) {
  const s = String(text ?? '');
  if (!s || [...s].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 127)) return null;
  const vals = [];
  const digitsAt = i => { let n = 0; while (i + n < s.length && s[i + n] >= '0' && s[i + n] <= '9') n++; return n; };
  let set = digitsAt(0) >= 4 && digitsAt(0) % 2 === 0 || /^\d+$/.test(s) && s.length % 2 === 0 ? 'C' : 'B';
  vals.push(set === 'C' ? 105 : 104);
  let i = 0;
  while (i < s.length) {
    const run = digitsAt(i);
    if (set === 'B' && run >= 6 && run % 2 === 0) { vals.push(99); set = 'C'; } // trece pe C pentru cifre multe
    if (set === 'C') {
      if (run >= 2) { vals.push(+s.slice(i, i + 2)); i += 2; continue; }
      vals.push(100); set = 'B';
    }
    vals.push(s.charCodeAt(i) - 32); i++;
  }
  vals.push(vals.reduce((a, v, k) => a + v * (k || 1), 0) % 103, 106);
  return vals;
}
export function code128(text) {
  const v = code128Values(text);
  return v ? v.flatMap(x => [...C128[x]].map(Number)) : null;
}

// ---- QR
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 0x80 ? 0x11d : 0); }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
export function rsDivisor(deg) {
  const r = new Array(deg).fill(0); r[deg - 1] = 1;
  let root = 1;
  for (let i = 0; i < deg; i++) {
    for (let j = 0; j < deg; j++) { r[j] = gmul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; }
    root = gmul(root, 2);
  }
  return r;
}
export function rsRemainder(data, div) {
  const r = new Array(div.length).fill(0);
  for (const b of data) {
    const f = b ^ r.shift(); r.push(0);
    for (let i = 0; i < div.length; i++) r[i] ^= gmul(div[i], f);
  }
  return r;
}
// Corecția M: [codurile de corecție pe bloc, [[blocuri, octeți de date pe bloc]…]]
const QR_M = [null, [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]], [16, [[4, 27]]], [18, [[4, 31]]],
  [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const dataCap = v => QR_M[v][1].reduce((a, [n, k]) => a + n * k, 0);
export const QR_MAX_BYTES = dataCap(10) - 3;

// Cuvintele de cod (date + corecție, intercalate) pentru octeții dați, la versiunea v.
export function qrCodewords(bytes, v) {
  const cap = dataCap(v);
  const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xec);
  const [ecn, groups] = QR_M[v];
  const div = rsDivisor(ecn);
  const blocks = [];
  let k = 0;
  for (const [n, len] of groups) for (let i = 0; i < n; i++) { const d = data.slice(k, k + len); k += len; blocks.push({ d, e: rsRemainder(d, div) }); }
  const out = [];
  const maxD = Math.max(...blocks.map(b => b.d.length));
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
  for (let i = 0; i < ecn; i++) for (const b of blocks) out.push(b.e[i]);
  return out;
}

export const formatBits = mask => { // corecția M = 00
  const data = mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
};
const versionBits = v => { let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25); return (v << 12) | rem; };
export const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// Modulele fixe (fără date) ale versiunii v: { size, mods, fn } (fn = modul de funcție, nu se mascheaza)
export function qrBase(v) {
  const size = v * 4 + 17;
  const mods = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, d) => { mods[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const al = ALIGN[v], n = al.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  drawFormat(mods, fn, 0);
  if (v >= 7) {
    const b = versionBits(v);
    for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, d); set(c, a, d); }
  }
  return { size, mods, fn };
}
function drawFormat(mods, fn, mask) {
  const size = mods.length, b = formatBits(mask);
  const set = (x, y, i) => { mods[y][x] = ((b >>> i) & 1) === 1; fn[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, i);
  set(8, 7, 6); set(8, 8, 7); set(7, 8, 8);
  for (let i = 9; i < 15; i++) set(14 - i, 8, i);
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, i);
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, i);
  mods[size - 8][8] = true; fn[size - 8][8] = true; // modulul întunecat
}
// Ordinea în care se citesc / scriu modulele de date (zigzag de jos din dreapta, coloana 6 sărită)
export function dataOrder(fn) {
  const size = fn.length, out = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!fn[y][x]) out.push([x, y]);
      }
    }
  }
  return out;
}
function penalty(m) {
  const size = m.length;
  let p = 0;
  const line = get => {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i - 1)) run++;
      else { if (run >= 5) p += 3 + run - 5; run = 1; }
    }
    const s = Array.from({ length: size }, (_, i) => (get(i) ? '1' : '0')).join('');
    for (const pat of ['00001011101', '10111010000']) { let k = s.indexOf(pat); while (k >= 0) { p += 40; k = s.indexOf(pat, k + 1); } }
  };
  for (let y = 0; y < size; y++) line(x => m[y][x]);
  for (let x = 0; x < size; x++) line(y => m[y][x]);
  let dark = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (m[y][x]) dark++;
    if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  }
  p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return p;
}

// opts.mask: masca fixă (teste); altfel cea cu penalizarea cea mai mică.
export function qr(text, opts = {}) {
  const bytes = [...new TextEncoder().encode(String(text ?? ''))];
  let v = 1;
  while (v <= 10 && dataCap(v) < bytes.length + (v < 10 ? 2 : 3)) v++;
  if (v > 10) return null;
  const cw = qrCodewords(bytes, v);
  const base = qrBase(v);
  const order = dataOrder(base.fn);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    if (opts.mask != null && mask !== opts.mask) continue;
    const mods = base.mods.map(r => r.slice()), fn = base.fn.map(r => r.slice());
    order.forEach(([x, y], i) => {
      const bit = i < cw.length * 8 ? ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
      mods[y][x] = bit !== MASKS[mask](x, y);
    });
    drawFormat(mods, fn, mask);
    const sc = penalty(mods);
    if (!best || sc < best.sc) best = { sc, mods, mask };
  }
  return { size: base.size, version: v, mask: best.mask, mods: best.mods };
}

// ---- Desenul pe canvas: module de pixeli întregi, centrate; zona liniștită (QR: 4 module, Code 128: 10 module)
export function drawCode(g, kind, text, x, y, w, h) {
  if (kind === 'qr') {
    const q = qr(text);
    if (!q) return false;
    const n = q.size + 8, m = Math.floor(Math.min(w, h) / n);
    if (m < 1) return false;
    const x0 = Math.round(x + (w - q.size * m) / 2), y0 = Math.round(y + (h - q.size * m) / 2);
    g.fillStyle = '#000';
    for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.mods[r][c]) g.fillRect(x0 + c * m, y0 + r * m, m, m);
    return true;
  }
  const bars = code128(text);
  if (!bars) return false;
  const total = bars.reduce((a, b) => a + b, 0) + 20, m = Math.floor(w / total);
  if (m < 1) return false;
  let cx = Math.round(x + (w - (total - 20) * m) / 2);
  g.fillStyle = '#000';
  bars.forEach((b, i) => { if (i % 2 === 0) g.fillRect(cx, Math.round(y), b * m, Math.round(h)); cx += b * m; });
  return true;
}
