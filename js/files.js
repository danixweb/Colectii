// Salvare / deschidere: structura colecției și datele colecției, în fișiere JSON separate.
// Transformarea colecție <-> JSON se face în serialize.js; aici sunt doar dialogurile.
import * as db from './db.js';
import { toast, alertBox, confirmBox, choose, download, pickFile } from './ui.js';
import { go, render as rerender } from './nav.js';
import { invalidate } from './state.js';
import { norm, safeFileName, todayISO } from './format.js';
import { exportCollection, exportCollectionBlob, readJsonBlob, createCollection, importData, hasStructure, hasData, F_STRUCT, F_DATA, F_TABLE, exportTable, importTable } from './serialize.js';

export async function saveStructure(c) {
  const { json } = await exportCollection(c.id, { structure: true, data: false });
  download(`${safeFileName(c.name)}.structura.json`, JSON.stringify(json, null, 1));
  toast('Structura a fost salvată');
}

export async function saveData(c) {
  // pe bucăți, cu imaginile una câte una (vezi exportCollectionBlob)
  const { blob, nRec } = await exportCollectionBlob(c.id, { structure: false, data: true });
  download(`${safeFileName(c.name)}.date.${todayISO()}.json`, blob);
  toast(`Datele au fost salvate (${nRec} înregistrări)`);
}

async function readJson() {
  const f = await pickFile('.json,application/json');
  if (!f) return null;
  try { return await readJsonBlob(f); } // pe bucăți: imaginile una câte una
  catch { await alertBox('Fișierul nu este un fișier JSON valid.'); return null; }
}

export async function openStructure() {
  const j = await readJson();
  if (!j) return;
  if (j.format === F_TABLE) return alertBox('Acesta este fișierul unui singur tabel. Deschide colecția în care vrei să-l adaugi și folosește „Deschide tabel din fișier…” din meniul ei.');
  if (!hasStructure(j)) {
    return alertBox(j.format === F_DATA
      ? 'Acesta este un fișier de date. Folosește „Deschide date…”.'
      : 'Fișierul nu conține structura unei colecții.');
  }
  // fișierul complet (structură + date) creează colecția cu tot cu înregistrări
  const { c, nRec } = await createCollection(j);
  invalidate();
  toast(hasData(j) ? `Colecția a fost deschisă (${nRec} înregistrări)` : 'Structura a fost deschisă');
  go('#/c/' + c.id);
}

export async function openData(targetCid) {
  const j = await readJson();
  if (!j) return;
  if (!hasData(j)) {
    return alertBox(j.format === F_STRUCT
      ? 'Acesta este un fișier de structură. Folosește „Deschide structură…”.'
      : 'Fișierul nu conține datele unei colecții.');
  }
  const cols = await db.listColectii();
  if (!cols.length) return alertBox('Nu există nicio colecție. Deschide întâi structura colecției.');
  let target = targetCid ? cols.find(c => c.id === targetCid) : null;
  if (!target) {
    target = await choose('În ce colecție încarc datele?', cols.map(c => ({
      label: c.name + (c.id === j.colectie?.id || norm(c.name) === norm(j.colectie?.name) ? '  (potrivită)' : ''),
      icon: 'db', value: c,
    })));
    if (!target) return;
  }
  const mode = await choose(`Date din „${j.colectie?.name || '?'}” → „${target.name}”`, [
    { label: 'Adaugă la datele existente', icon: 'plus', value: 'add' },
    { label: 'Înlocuiește datele existente', icon: 'warn', value: 'replace', danger: true },
  ]);
  if (!mode) return;
  if (mode === 'replace' && !(await confirmBox('Înregistrările existente din tabelele găsite în fișier vor fi șterse. Continui?', 'Înlocuiește', true))) return;

  const { nT, nR, skipped } = await importData(j, target.id, mode);
  invalidate();
  await alertBox(`Au fost încărcate ${nR} înregistrări în ${nT} ${nT === 1 ? 'tabel' : 'tabele'}.`
    + (skipped.length ? `\nTabele din fișier care nu există în colecție: ${skipped.join(', ')}.` : ''), 'Date încărcate');
  if (location.hash === '#/c/' + target.id) rerender(); else go('#/c/' + target.id);
}

// ---- Un singur tabel (cu subtabelele lui): Nume.tabel.json
export async function saveTable(t) {
  const data = await choose(`Salvează „${t.name}” în fișier`, [
    { label: 'Doar structura', icon: 'design', value: false },
    { label: 'Structura și datele (cu imaginile)', icon: 'table', value: true },
  ]);
  if (data == null) return;
  const { json, nRec } = await exportTable(t, { data });
  download(`${safeFileName(t.name)}.tabel${data ? '.' + todayISO() : ''}.json`, JSON.stringify(json));
  toast(data ? `Tabelul a fost salvat (${nRec} înregistrări)` : 'Structura tabelului a fost salvată');
}

export async function openTable(cid) {
  const j = await readJson();
  if (!j) return;
  if (j.format !== F_TABLE) {
    return alertBox(hasStructure(j) || hasData(j)
      ? 'Acesta este fișierul unei colecții întregi. Folosește „Deschide structură…” sau „Încarcă date în colecție…”.'
      : 'Fișierul nu conține un tabel.');
  }
  const r = await importTable(j, cid);
  if (!r) return toast('Deschiderea s-a oprit: parolele din fișier nu au putut fi mutate (nimic nu s-a schimbat)', 'err');
  invalidate();
  toast(`Tabelul „${r.t.name}” a fost adăugat${r.nRec ? ` (${r.nRec} înregistrări)` : ''}`);
  if (location.hash === '#/c/' + cid) rerender(); else go('#/c/' + cid);
}
