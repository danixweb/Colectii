// Lista formularelor și rapoartelor unui tabel (în Design). Editorul machetei, pe secțiuni: sectioneditor.js.
import * as db from './db.js';
import { h, icon, toast, confirmBox, promptBox, sheet } from './ui.js';
import { go } from './nav.js';
import { uid, uniqueName } from './format.js';
import { LAYOUTS, newForm, chooseForm, screenForms } from './formview.js';
import { PAGES, newPrintForm, printFromScreen } from './sheetpdf.js';
import { migrateForm, isReport, itemCount } from './sections.js';
export { screenFormEdit } from './sectioneditor.js';

// ================= Lista formularelor (grupă în ecranul Design) =================
export function formsSection(t, redraw) {
  const forms = screenForms(t);
  const save = async () => { await db.saveTabel(t); redraw(); };
  const setDefault = async id => { t.defForm = id; chooseForm(t.id, null); await save(); toast(id ? 'Formular implicit schimbat' : 'Se folosește formularul automat'); };
  const item = (fm, def) => h('div', { class: 'card fitem' },
    h('span', { class: 'fic' }, icon('form')),
    h('div', { class: 'grow tap', onclick: () => (fm ? go(`#/t/${t.id}/form/${fm.id}`) : null) },
      h('div', { class: 'ttl' }, fm ? fm.name : 'Automat', def ? h('span', { class: 'badge' }, 'implicit') : null),
      h('div', { class: 'sub' }, fm ? `${itemCount(fm)} elemente · grilă ${fm.cols} coloane` : 'Câmpurile unul sub altul, în ordinea din design')),
    h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Meniu formular',
      onclick: () => sheet(fm ? fm.name : 'Automat', fm ? [
        { label: 'Editează macheta', icon: 'edit', run: () => go(`#/t/${t.id}/form/${fm.id}`) },
        !def ? { label: 'Folosește-l implicit', icon: 'check', run: () => setDefault(fm.id) } : null,
        { label: 'Redenumește', icon: 'pen', run: async () => { const n = await promptBox('Redenumește formularul', fm.name); if (n) { fm.name = n; await save(); } } },
        { label: 'Duplică', icon: 'copy', run: async () => { const c = { ...structuredClone(fm), id: uid(), name: uniqueName(fm.name + ' (copie)', forms.map(x => x.name)) }; t.forms.push(c); await save(); } },
        {
          label: 'Șterge', icon: 'trash', danger: true, run: async () => {
            if (!(await confirmBox(`Ștergi formularul „${fm.name}”? Datele nu se pierd.`, 'Șterge', true))) return;
            t.forms = t.forms.filter(x => x.id !== fm.id);
            if (t.defForm === fm.id) t.defForm = '';
            await save();
          },
        },
      ] : [!def ? { label: 'Folosește-l implicit', icon: 'check', run: () => setDefault('') } : null]),
    }, icon('more')));
  const add = async () => {
    const it = await sheet('Formular nou', LAYOUTS.map(([v, l]) => ({ label: l, icon: v === 2 ? 'grid' : 'form', value: v })));
    if (!it) return;
    const name = await promptBox('Numele formularului', uniqueName('Formular', forms.map(x => x.name)), { okLabel: 'Creează' });
    if (!name) return;
    const fm = newForm(name, t, it.value);
    t.forms = [...(t.forms || []), migrateForm(fm)];
    await db.saveTabel(t);
    go(`#/t/${t.id}/form/${fm.id}`);
  };
  // machetele de tipărire (fișa înregistrării ca PDF)
  const prints = (t.forms || []).filter(isReport);
  const pitem = fm => h('div', { class: 'card fitem' },
    h('span', { class: 'fic' }, icon('save')),
    h('div', { class: 'grow tap', onclick: () => go(`#/t/${t.id}/form/${fm.id}`) },
      h('div', { class: 'ttl' }, fm.name),
      h('div', { class: 'sub' }, `${fm.page === 'labels' ? 'Etichete' : (PAGES[fm.page] || PAGES.A4P)[2]} · ${itemCount(fm)} elemente`)),
    h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Meniu machetă',
      onclick: () => sheet(fm.name, [
        { label: 'Editează macheta', icon: 'edit', run: () => go(`#/t/${t.id}/form/${fm.id}`) },
        { label: 'Redenumește', icon: 'pen', run: async () => { const n = await promptBox('Redenumește macheta', fm.name); if (n) { fm.name = n; await save(); } } },
        { label: 'Duplică', icon: 'copy', run: async () => { t.forms.push({ ...structuredClone(fm), id: uid(), name: uniqueName(fm.name + ' (copie)', prints.map(x => x.name)) }); await save(); } },
        { label: 'Șterge', icon: 'trash', danger: true, run: async () => { if (await confirmBox(`Ștergi macheta „${fm.name}”?`, 'Șterge', true)) { t.forms = t.forms.filter(x => x.id !== fm.id); await save(); } } },
      ]),
    }, icon('more')));
  const addPrint = async () => {
    const it = await sheet('Raport sau machetă de tipărire nouă', [
      { label: 'Raport cu expertul…', sub: 'Câmpuri, grupări, totaluri, aspect (tabelar, în trepte, bloc, pe coloane)', icon: 'report', value: 'wizard' },
      { label: 'Etichete pe coală A4…', sub: 'Adrese, inventar, cu cod de bare / QR', icon: 'grid', value: 'labels' },
      ...LAYOUTS.map(([v, l]) => ({ label: l, icon: v === 2 ? 'grid' : 'form', value: v })),
      ...forms.map(sf => ({ label: `Copiază macheta ecranului „${sf.name}”`, icon: 'copy', value: sf })),
    ]);
    if (!it) return;
    if (it.value === 'wizard' || it.value === 'labels') {
      const W = await import('./reportwizard.js');
      const fm = await (it.value === 'wizard' ? W.reportWizard(t) : W.labelsWizard(t));
      if (fm) go(`#/t/${t.id}/form/${fm.id}`);
      return;
    }
    const name = await promptBox('Numele machetei', uniqueName('Fișă', prints.map(x => x.name)), { okLabel: 'Creează' });
    if (!name) return;
    const fm = typeof it.value === 'object' ? printFromScreen(it.value, t, name) : newPrintForm(name, t, it.value);
    t.forms = [...(t.forms || []), migrateForm(fm)];
    await db.saveTabel(t);
    go(`#/t/${t.id}/form/${fm.id}`);
  };
  return h('div', { class: 'forms' },
    h('h3', { class: 'pad-x formsh' }, 'Formulare'),
    h('p', { class: 'muted small pad-x' }, 'Datele se completează în formularul implicit; din listă se poate alege altul („Deschide cu…”).'),
    item(null, !t.defForm || !forms.some(x => x.id === t.defForm)),
    forms.map(fm => item(fm, t.defForm === fm.id)),
    h('div', { class: 'pad-x' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: add }, icon('plus'), 'Formular nou')),
    h('h3', { class: 'pad-x formsh' }, 'Rapoarte și machete de tipărire'),
    h('p', { class: 'muted small pad-x' }, 'Rapoartele (cu grupări și totaluri, etichete) se deschid din listă: ⋮ → „Rapoarte…”. Fișa unei înregistrări pe pagină A4 se deschide din formular („Fișă PDF”); fără machetă, câmpurile se așază automat.'),
    prints.map(pitem),
    h('div', { class: 'pad-x' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: addPrint }, icon('plus'), 'Raport nou')));
}

