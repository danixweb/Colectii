# Plan – Etapa 2 (cerințele 1–11 din 10.12.2026)

> Legendă: `[ ]` de făcut · `[~]` în lucru · `[x]` gata
> Continuă `plan.md` (Fazele 0–10). Fazele de aici sunt numerotate **E1–E9** și sunt ordonate astfel încât
> fiecare modul să fie modificat o singură dată pentru o temă: întâi fundația comună (model, stocare, surse de date,
> fișiere), apoi tipurile de câmpuri, lista, subtabelele, formularele, PDF-ul, operațiile pe tabele și la final Google Drive,
> care salvează formatul complet.

## Cerințele (rezumat) → faza în care se fac

| # | Cerință | Faza |
|---|---|---|
| 1 | Câmpuri noi: Parolă criptată; Alegere simplă / multiplă / bife / radio, din listă sau din alt tabel (orice colecție), categorii, orientare orizontală / verticală, + pentru valori noi | E0 (sursa „orice tabel”), E1 |
| 2 | Afișare ca taburi după valoarea unui câmp | E2 |
| 3 | Mai multe imagini la un câmp imagine | E0 (stocare), E1 |
| 4 | Poziție în listă pentru valorile asociate | E2 |
| 5 | Culoarea unui câmp aplicată întregii înregistrări | E2 |
| 6 | Duplicare / mutare tabel în altă colecție | E7 |
| 7 | Coș de gunoi pe bara grupului (șterge înregistrările grupului) | E2 |
| 8 | Imagini în PDF cu mărime din setările câmpului | E6 |
| 9 | Subtabel legat de înregistrarea master | E3 |
| 10 | Editor de formular tip grilă (ecran + tipărire) | E4, E5 |
| 11 | Salvare colecții în Google Drive | E8 |
| + | Datele se operează ca acum sau în formularele create pentru tabel | E4.0, E4.6 |
| + | Grupe de proprietăți retractabile în ecranul câmpului | E1.0 |

## Decizii luate (10.12.2026)

| Subiect | Decizie |
|---|---|
| Parolă | **Criptare reală**: AES-GCM 256, cheie derivată (PBKDF2-SHA256, 310.000 iterații, salt per colecție) din **parola principală a colecției**, cerută o dată pe sesiune. Valoarea nu se poate citi fără ea, nici din backup. Parola principală uitată = valorile de tip Parolă sunt pierdute (se spune clar la setare). |
| Câmpuri de alegere | **Un tip nou unificat „Alegere”**: sursă (listă proprie / câmp din orice tabel din orice colecție), simplă sau multiplă, afișare (listă derulantă, căutare, radio, bife, etichete), orientare orizontală / verticală. Câmpurile vechi cu „Alege din listă” / „Valori din alt tabel” se convertesc automat. |
| „Opțiune de grup” | **Categorii de valori**: valorile listei se împart pe categorii cu subtitlu (ex. Fructe: măr, pară · Legume: morcov). |
| Taburi | **Un singur câmp pe tabel**; primul tab „Toate”, apoi un tab per valoare, la final „(fără valoare)”. Cu valori multiple, înregistrarea apare în fiecare tab. Căutarea, filtrele, gruparea, totalurile, partajarea și exportul lucrează în tabul activ. |
| Subtabel | **Tabel intern**: creat în interiorul tabelului master, nu apare în lista de tabele a colecției; se șterge / duplică / mută împreună cu master-ul. Legătura se face prin perechi de câmpuri master = copil alese în design. |
| Editor de formular | **Două machete**: una pentru ecranul telefonului (completare) și una pentru tipărire pe A4 (fișa înregistrării, PDF). |
| Mod de lucru cu datele | Datele se pot opera **ca acum** (lista + formularul automat) **sau în formularele create** pentru tabel. Un tabel poate avea **mai multe formulare** cu nume (ex. „Completare rapidă”, „Fișă completă”); în design se alege formularul implicit („Automat” = cel de acum), iar în listă și în formular se poate schimba din meniu („Deschide cu…”). Toate formularele lucrează pe aceleași înregistrări, cu aceleași reguli (Necesar, validări, culori, formule). |
| Imagini în PDF | **În ambele**: în PDF-ul listei (celula se mărește) și în PDF-ul fișei înregistrării. |
| Google Drive | **Integrare directă** (Google Drive API, OAuth din browser, permisiunea `drive.file`: aplicația vede doar fișierele create de ea). Necesită un Client ID creat o dată în Google Cloud Console (ghid în E8.1). |
| Ștergere grup (cerința 7) | Se șterg **înregistrările afișate în grup** (respectând căutarea, filtrele și tabul activ); confirmarea arată numărul; se șterg și subtabelele și imaginile lor. |
| Culoare pe înregistrare (cerința 5) | Bifa „Se aplică înregistrării” la regulile de culoare ale unui câmp; **un singur câmp pe tabel** (bifarea la alt câmp o scoate de la cel vechi). Culoarea se aplică întregului card în listă, rândului în PDF-ul listei și antetului formularului. |

---

## Faza E0 – Fundație comună (o singură dată, înainte de toate)

Scop: toate cerințele noi folosesc aceleași piese, ca să nu revenim pe aceleași fișiere.

- [~] **E0.1 Versiunea bazei de date 2** (`db.js`) – *făcut: store `fisiere`, funcțiile, ștergerea în cascadă, ștergerea selecției într-o singură tranzacție. Mutarea imaginilor existente în `fisiere` se face în E1.8, odată cu noul control de imagini, ca aplicația să nu fie stricată între faze. Upgrade-ul v1 → v2 și ștergerea în cascadă verificate automat (`test/db.html`).*
  - store nou `fisiere` `{ id, tabelId, recId, fid, blob, mime, w, h, thumb (blob mic), created }`, indexuri `tabel`, `rec`. Imaginile nu mai stau ca text base64 în înregistrare (listă mai rapidă, spațiu ~25% mai mic).
  - migrare la deschidere: valorile `photo` / `signature` existente (`data:image…`) se mută în `fisiere`, iar în înregistrare rămâne `[idFișier]` (imagine) sau `idFișier` (semnătură).
  - funcții: `saveFile`, `getFile`, `listFilesRec`, `deleteFilesRec`, `deleteFilesTable`; ștergerea înregistrării / tabelului / colecției șterge și fișierele (în aceeași tranzacție).
- [x] **E0.2 Modelul extins al câmpului și al tabelului** (`fields.js` – `newField`, `normField`, `normTable`, `normColectie`) – *făcut: proprietățile noi au valori implicite; tabelele și colecțiile se completează la citirea din baza de date (`db.js`); testat în `test/model.html`. Conversia câmpurilor vechi cu listă / din alt tabel în `choice` se face în E1.7, odată cu controalele noi.* Toate proprietățile noi definite acum, cu valori implicite, ca fișierele vechi să se deschidă fără modificări:
  - `choice: { on, style: 'dropdown'|'search'|'radio'|'checkbox'|'chips', orient: 'h'|'v', cats: [], catOf: {} }` – *modificat la implementare (E1.1): „Alegere” e un tip în design, dar intern câmpul își păstrează tipul valorii (text, număr, monedă…) și sursa rămâne în `list` (valori, multi, allowNew) sau `lookup` (tid, fid, cid, names, strict, show). Astfel datele, totalurile, formatul monedei și tot codul existent (formular, filtre, culori, CSV, export) rămân valabile.*
  - `password: { reveal: 'tap' }`
  - `images: { max: 0 (nelimitat), pdf: { preset, w, h, fit: 'contain'|'cover', perRow } }`
  - `tab: false` (Afișare ca taburi), `rulesRow: false` (Se aplică înregistrării)
  - valori asociate cu poziție: `choice.show: [{ sid, inList, listRow, listAlign, listLabel }]` (înlocuiește `lookup.show: [sid]`)
  - tabel: `parentTid`, `link: [{ pf, cf }]` (subtabel), `forms: [{ id, name, kind: 'screen'|'print', ... }]` (formulare create), `defForm` (formularul implicit; gol = automat), `shareTpl` (există)
  - colecție: `crypto: { salt, check }` (parola principală)
  - funcție unică `migrateTable(t)` apelată la citirea din baza de date și din fișiere: convertește `list` / `lookup` vechi în `choice`, `lookup.show` în noua formă etc.
- [x] **E0.3 Referință la orice tabel din orice colecție** (modul nou `tableref.js`) – *făcut pentru „Valori din alt tabel” și valorile asociate: alegerea tabelului din toate colecțiile (grupate pe colecții, colecția curentă prima), regăsire după id sau după nume, numele salvate în fișierul de structură; testat în `test/tableref.html` (inclusiv ecranele aplicației). Selectorul e o listă cu grupe per colecție (pe telefon apare ca listă nativă); dialogul cu căutare se adaugă dacă vor fi multe tabele. Câmpurile Alegere (E1) îl folosesc direct.*
  - `tref = { cid, tid, fid }` + numele (`names: { col, tab, field }`) pentru refacerea legăturii după deschiderea unui fișier, când id-urile se schimbă.
  - selector comun „Colecție › Tabel › Câmp” (dialog cu căutare), folosit peste tot unde se alege un tabel extern: sursa câmpurilor Alegere, valorile asociate, (mai târziu) sursa subformularului.
  - `resolveTref`, `loadSourceValues(tref)` cu cache pe sesiune; înlocuiește `otherTabs` din `design.js`, `loadLookups` din `records.js` și `relSources` din `related.js`.
  - tabel / câmp sursă șters → mesaj „sursă lipsă” în design și valorile rămân ca text.
- [x] **E0.4 Serializare centralizată** (modul nou `serialize.js`) – *făcut: salvarea / deschiderea structurii și datelor și duplicarea colecției trec prin `serialize.js`; format 2 cu subtabele, formulare, imagini (base64), parola principală; formatul nou „colecție completă” (structură + date) se deschide cu „Deschide structură…”; fișierele vechi (format 1) se citesc; testat în `test/serialize.html`.*
  - `exportCollection(cid, { structure, data, files })` și `importCollection(json, mode)` folosite de: Salvare/Deschidere structură și date (`files.js`), Duplicare colecție (`app.js`), Duplicare/Mutare tabel (E7), Google Drive (E8).
  - format **versiunea 2**: include subtabelele, machetele, fișierele (base64 în fișier), valorile criptate (rămân criptate), referințele `tref` cu nume. Versiunea 1 se citește în continuare (trece prin `migrateTable`).
  - fiecare fază ulterioară adaugă doar câmpurile ei aici, nu în 4 locuri.
- [x] **E0.5 Fluxul rândurilor listei într-un singur loc** (modul nou `rows.js`) – *făcut: căutare → filtre → taburi (numărare, tab activ `vs.tab`, valori multiple în fiecare tab) → sortare → grupare, într-o funcție `computeView` folosită de listă, formular, partajare și export; testat în `test/rows.html` (inclusiv lista și formularul din aplicație). Taburile sunt calculate, dar bara lor apare în E2.1.*
  - `computeRows` devine o succesiune clară: date → căutare/filtre → **tab activ** → sortare → **grupare** → randare. Tabul (E2) și ștergerea grupului (E2) se conectează aici, iar partajarea / exportul / PDF-ul primesc aceleași rânduri.
- [~] **E0.6 Teste automate de regresie** – *pornit: `bash test/run-tests.sh` rulează toate paginile `test/*.html` în Edge fără fereastră (server local temporar + protocolul DevTools prin `test/cdp.mjs`) și afișează OK/FAIL. Primul test: `test/db.html`.* De acoperit: migrarea v1→v2 (câmpuri, imagini), serializare dus-întors, `computeRows` cu filtre/sortare/grupare. Se completează la fiecare fază.

## Faza E1 – Tipuri noi de câmpuri (cerințele 1 și 3)

Fiecare tip nou trece o singură dată prin toate modulele: `fields.js` (afișare, citire, `can.*`, totaluri) · `inputs.js` (control) · `design.js` (proprietăți) · `records.js` (filtre, sortare, căutare, editare din listă) · `export.js` (CSV, Excel, WhatsApp) · `pdf.js` (text) · `csv.js` (detectare la import) · `formula.js` (folosire în formule) · `rules.js` (culori).

**Ecranul proprietăților câmpului**
- [x] E1.0 **Grupe de proprietăți retractabile** (cerință adăugată) – *făcut; implicit doar „General” e deschisă; testat în `test/design.html`*: fiecare grupă din ecranul câmpului (titlurile scrise cu albastru: Afișare, Reguli, Alege din listă, Valori din alt tabel, Totaluri, Culori…) se strânge / desface la atingerea titlului, cu săgeată. Grupele care au ceva setat arată un rezumat scurt lângă titlu (ex. „Necesar, unic”). Starea deschis / închis se reține pe telefon pentru fiecare grupă; butoane „Desfă tot / Strânge tot”. Se face înaintea grupelor noi din E1, ca toate să folosească aceeași componentă (`sec()` din `design.js`).

**Alegere (simplă / multiplă)**
- [x] E1.1 *(pasul A, făcut: tipul „Alegere” în lista de tipuri; grupa „Alegere” cu sursa, tipul valorii, selecția simplă / multiplă, afișarea, orientarea; grupele „Valorile listei” și „Valori din alt tabel” apar doar pentru sursa aleasă; testat în `test/design.html`. Afișările noi – radio, bife, etichete – și orientarea se văd în aplicație după E1.3 / E1.5.)* Tipul `choice` în grupul „Alegere”; în design: sursa (Listă proprie / Din alt tabel → selectorul E0.3), Simplă / Multiplă, Afișare, Orientare, Permite valori noi, Doar valori existente, Tip valoare (text / număr – pentru totaluri).
- [x] E1.2 *(făcut: categorie aleasă pentru fiecare valoare, categorii adăugate / redenumite / mutate / șterse; reordonarea valorilor cu săgeata sus, nu prin tragere)* Editor de valori cu **categorii**: adăugare / redenumire / ștergere categorie, mutarea valorilor între categorii, reordonare prin tragere; valori fără categorie primele.
- [x] E1.3 *(făcut; testat în `test/choice.html`, verificat și vizual cu `bash test/run-tests.sh test/choice.html --shot`)* Afișări în formular:
  - *Listă derulantă* – foaia de alegere actuală, cu subtitluri de categorie;
  - *Căutare* – câmp de scris cu propuneri după 2 caractere (comportamentul actual „din alt tabel”);
  - *Radio* (doar simplă) și *Bife* (multiplă) – toate valorile afișate, orizontal (se rup pe rânduri) sau vertical, cu subtitluri de categorie;
  - *Etichete* – valorile alese ca „chips” cu × și buton +.
- [x] E1.4 *(făcut: listă proprie – întreabă categoria; alt tabel – opțiunea „Permite adăugarea unei valori noi în tabelul sursă”, înregistrarea nouă primește auto-numărul; funcționează la căutare, fereastra de alegere, radio, bife; selecția multiplă e posibilă și din alt tabel; testat în `test/choice-table.html`)* **Butonul +**: adaugă o valoare nouă la completare – în lista proprie (întreabă categoria) sau, pentru sursa din tabel, ca înregistrare nouă în tabelul sursă (doar dacă e permis în design).
- [x] E1.5 *(făcut: valorile multiple „vertical” sunt despărțite prin rând nou – listă, text partajat, PDF)* Orientarea se aplică și în listă (valorile alese una după alta sau una sub alta), în partajarea WhatsApp și în PDF.
- [x] E1.6 *(făcut: funcționează pentru Alegere din orice colecție; la selecția multiplă se afișează valorile tuturor înregistrărilor alese)* Valorile asociate (4.19) trec la câmpul Alegere cu sursă tabel (inclusiv din altă colecție).
- [x] E1.7 *(făcut: la citire, câmpurile cu listă sau din alt tabel sunt marcate Alegere; datele nu se modifică; testat în `test/model.html`.)* Migrare: câmpurile vechi cu „Alege din listă” sau „Valori din alt tabel” devin `choice` (valorile rămân neschimbate; numerele păstrează `valType: 'number'`). Filtrele salvate, sortările recente, șablonul de partajare și gruparea continuă să funcționeze.

**Imagini multiple**
- [x] E1.8 *(făcut în `media.js`: imaginile noi se salvează odată cu înregistrarea; „Duplică înregistrarea” și duplicarea tabelului copiază imaginile; imaginile vechi se mută la pornire, cu copie de siguranță a înregistrărilor în „fisiere” (`__rezerva`), și după încărcarea fișierelor vechi; reordonare cu butonul ‹, nu prin tragere; semnăturile rămân deocamdată ca text; testat în `test/images.html`)* Câmpul Imagine primește oricâte imagini (opțional limită maximă): miniaturi în grilă, + Foto / galerie (selecție multiplă din galerie), ștergere, reordonare prin tragere, vizualizare pe tot ecranul cu glisare între imagini. Stocare în `fisiere` (E0.1), miniatură generată la salvare.
- [x] E1.9 *(făcut: miniatura primei imagini existente, în dreapta cardului ca până acum, cu numărul imaginilor; poziția liberă în card rămâne pentru E2)* În listă: opțional prima imagine ca miniatură în card (cu poziție ca orice câmp) și numărul de imagini.
- [x] E1.10 *(funcționa deja: filtrul „există / lipsește”, Count)* Totaluri / filtre: „are imagini / nu are”, Count = numărul de înregistrări cu imagini.
- [x] E1.11 *(făcut: grupa „Imagini” – număr maxim, mărimea în PDF cu presetări A4 portret / vedere și personalizat, potrivire, imagini pe rând)* Setările PDF ale câmpului (mărime, potrivire, câte pe rând) – definite aici în design, folosite în E6.

**Parolă**
- [x] E1.12 *(făcut: parola principală se cere la prima salvare a unei parole; blocare după 5 minute fără activitate; în meniul colecției: „Schimbă parola principală…”, „Blochează parolele acum”)* Modul `crypto.js` (Web Crypto): setarea parolei principale a colecției (cu confirmare și avertisment), deblocare pe sesiune, blocare automată după X minute de inactivitate și la ieșirea din aplicație, schimbarea parolei principale (re-criptează toate valorile).
- [x] E1.13 *(făcut; testat în `test/password.html`)* Tipul `password`: în formular `•••••` cu buton ochi (cere deblocarea dacă e blocat), buton copiere, generator de parolă; valoarea se salvează ca `{ iv, ct }`.
- [x] E1.14 *(făcut: la partajare / export / PDF / tipărire, dacă tabelul are parole, aplicația întreabă dacă le include decriptate; altfel apar „•••••”)* În listă, căutare, sortare, filtre, formule, totaluri, grupare și taburi câmpul nu participă (doar „completat / gol”). La partajare / export / PDF apare `•••••`, cu opțiunea „include parolele (decriptate)” doar dacă e deblocat și după confirmare.

## Faza E2 – Lista (cerințele 2, 4, 5, 7)

Toate în `records.js`, `layout.js`, `design.js`, `export.js` (partajarea „ca în listă” urmează lista), făcute împreună.

- [x] E2.1 *(făcut: bifa „Afișare ca taburi” în design, unică pe tabel; bara derulabilă cu „Toate” și numărul din fiecare tab; valorile unei liste urmează ordinea listei; tabul activ se păstrează cât e deschisă aplicația. Glisarea pe bară și gruparea datelor pe lună/an rămân ca îmbunătățiri ulterioare.)* **Afișare ca taburi**: bifă în design (un singur câmp pe tabel; tipuri permise: Alegere, Text, Da/Nu, Dată – opțional pe lună/an). Bară de taburi derulabilă orizontal sub bara de căutare, cu numărul de înregistrări în fiecare tab; glisare stânga/dreapta pe bară; tabul activ se păstrează per tabel.
- [x] E2.2 *(făcut: „Nou” și + din grup completează valoarea tabului; totalurile, selecția, partajarea și exporturile lucrează pe rândurile afișate; numele tabului apare în descrierea exportului)* În tab: „Nou” completează valoarea tabului; totalurile, selectarea, partajarea, PDF și Excel lucrează pe tabul activ; titlul exportului include numele tabului.
- [x] E2.3 *(făcut: rând, aliniere și etichetă la fiecare valoare asociată; cu rând ales intră în grila cardului, în stil discret, și la fel în partajare)* **Poziție pentru valorile asociate**: în design, la fiecare valoare asociată – vizibil în listă, rând, poziție (stânga / centru / dreapta), etichetă. Fără rând ales rămân ca acum (sub valoarea principală, text mai mic). Cu rând ales intră în grila cardului ca orice câmp, dar păstrează stilul mai discret. Se pot sorta (există) și apar la fel în partajare. Previzualizarea din design le arată.
- [x] E2.4 *(făcut: card colorat în întregime, rândul din PDF-ul listei, formularul primește o bandă și un fond discret în culoarea înregistrării)* **Culoare pe toată înregistrarea**: bifa „Se aplică înregistrării” sub regulile de culoare; unicitate pe tabel; aplicare pe card (fond + text), rândul din PDF-ul listei, antetul formularului; culorile celorlalte câmpuri rămân pe celula lor, deasupra fondului rândului.
- [x] E2.5 *(făcut: confirmare cu numărul și, la filtre / căutare / tab, mențiunea că se șterg doar cele afișate; ștergere într-o tranzacție, cu imaginile. Butonul „Anulează” depinde de propunerea P1, neaprobată încă.)* **Coș de gunoi pe bara grupului** după +: confirmare „Ștergi cele N înregistrări din grupul «X»?”, ștergere într-o singură tranzacție (cu subtabele și imagini), toast cu **Anulează** (vezi propunerea P1).

## Faza E3 – Subtabele (cerința 9)

- [x] E3.1 *(făcut: tipul „Subtabel” (grupa Structură), doar la câmp nou; grupa „Subtabel” din design: designul subtabelului, coloanele din subformular, legăturile master → subtabel. Legătura automată e `pid` pe înregistrare, cu index în baza de date (versiunea 3); sortarea în subformular e ordinea adăugării; totalurile sunt cele din designul subtabelului.)* Elementul **Subtabel** în lista de câmpuri a tabelului (tip `subtable`, fără valoare proprie): nume, câmpurile de legătură (perechi master → copil; implicit legătură automată prin id-ul înregistrării master, într-un câmp ascuns), câmpurile copil afișate în subformular, sortare, totaluri.
- [x] E3.2 *(făcut: tabelul intern se creează la salvarea câmpului și i se deschide designul; nu apare în ecranul colecției și nici ca sursă de valori; numele urmează numele câmpului; merge pe mai multe niveluri)* La creare se face tabelul intern (`parentTid`), cu design propriu (se deschide din elementul Subtabel); nu apare în ecranul „Tabele”. Se pot face subtabele pe mai multe niveluri.
- [x] E3.3 *(făcut: rute `#/t/<subtabel>/p/<master>/r/<id>`; Precedent / Următor merg doar prin liniile aceluiași master; valorile unice și „valoarea precedentă” țin de același master)* **Subformular** în formularul master (până la E4: secțiune la final): lista înregistrărilor copil ca rânduri compacte cu totaluri, + (câmpurile de legătură se completează automat și sunt doar citire), atingere = formularul copilului, ← înapoi la master. Master nou: se salvează automat înainte de primul copil.
- [x] E3.4 *(făcut, fără confirmare: câmpurile legate sunt copii ale master-ului și nu se pot modifica în subtabel, deci se actualizează automat, cu mesaj „N înregistrări din subtabele actualizate”; la fel când se adaugă o legătură nouă în design)* Schimbarea valorii unui câmp de legătură în master actualizează copiii (cu confirmare).
- [x] E3.5 *(făcut: în baza de date, ștergerea unei înregistrări șterge copiii pe toate nivelurile, cu imaginile lor; ștergerea unui tabel îi șterge subtabelele)* Ștergerea master-ului (simplă, selecție, grup) șterge și copiii, cu numărul lor în confirmare.
- [x] E3.6 *(făcut; în editorul de formule apar butoane „SUM(câmp)” pentru fiecare subtabel)* În listă: câmpul Subtabel are ca valoare numărul înregistrărilor copil (se poate arăta în card, filtra, sorta, totaliza). **P4 (aprobată)** în formule: `[Linii]` = numărul înregistrărilor, `SUM([Linii.Total])`, `AVERAGE(...)`, `MIN/MAX(...)` pe valorile unui câmp din subtabel.
- [x] E3.7 *(făcut: câmpul Subtabel bifat la alegerea câmpurilor = subtabelul inclus: liniile sub fiecare înregistrare în text (și la partajarea unei înregistrări), pagini proprii în PDF (fiecare cu orientarea ei), foaie separată în Excel cu prima coloană = înregistrarea master; CSV-ul nu include subtabelele. Tipărirea din browser arată doar numărul.)* Partajare / PDF / Excel: opțiunea „include subtabelele” (rânduri indentate în text și PDF, foaie separată în Excel).

## Faza E4 – Editor de formular: macheta pentru ecran (cerința 10)

- [x] E4.0 *(făcut: grupa „Formulare” în Design, cu Automat + formularele create; meniul fiecăruia: Editează macheta, Folosește-l implicit, Redenumește, Duplică, Șterge. În listă: „Deschide cu…”, alegere reținută pe telefon pentru tabel; în formular: „Formular: …” schimbă macheta păstrând modificările nesalvate)* **Lista formularelor tabelului** (din Design): Formular nou / Redenumește / Duplică / Șterge, alegerea formularului implicit („Automat” rămâne mereu disponibil). În listă: meniul „Deschide cu…” și, opțional, ultimul formular folosit se reține per tabel. În formular: comutare rapidă între formulare fără a pierde modificările nesalvate.
- [x] E4.1 *(făcut în `formview.js`: grilă de 4–24 coloane pe 360 px, rând de 8–40 px; poziții pe sfert de celulă când alinierea e oprită. La completare macheta devine o grilă CSS în care rândurile cresc după conținut, deci nimic nu se taie)* Model formular de ecran `{ id, name, kind: 'screen', cols, rowH, snap, gap, items: [{ id, kind: 'field'|'subform'|'text'|'line', fid, x, y, w, h, showLabel, labelPos: 'top'|'left', labelStyle, valueStyle }] }`. Coordonate în unități de grilă pe o lățime de referință de 360 pt, scalate la ecranul telefonului.
- [x] E4.2 *(făcut în `formeditor.js`: tragere, colț de redimensionare, Grilă (coloane, rând, aliniere), Micșorează / Mărește, Anulează / Refă, poziții exacte în cifre)* Ecranul **Editor formular** (din Design): suprafață cu grilă vizibilă; mutare și redimensionare prin atingere/tragere (mânere în colțuri); **Aliniere la grilă** pornit/oprit; **mărimea grilei** personalizată; zoom; anulare / refacere.
- [x] E4.3 *(făcut: nume da/nu, deasupra / în stânga, stil pentru nume și valoare: mărime, B, I, culoare text, fond, aliniere orizontală, verticală pentru valoare, chenar; „Copiază stilul la…” un element sau toate. Fontul (familia) nu se alege: aplicația folosește fontul telefonului.)* Panou de proprietăți pentru elementul ales: afișare nume câmp da/nu, poziția numelui (deasupra / stânga), stiluri separate pentru **nume** și **valoare**: font, mărime, îngroșat / cursiv, culoare text, fond, aliniere (stânga / centru / dreapta, sus / mijloc / jos), chenar. „Copiază stilul la…” alte elemente.
- [x] E4.4 *(făcut: text fix, linie; subformularul = câmpul Subtabel pus în machetă, cu înălțimea lui; coloanele se aleg în designul câmpului Subtabel)* Elemente suplimentare: text fix (titlu, notă), linie de separare, **subformular** pentru fiecare subtabel (coloane alese, înălțime).
- [x] E4.5 *(făcut, plus **P7**: șabloanele „O coloană”, „Două coloane”, „Etichete în stânga”, „Fișă cu poza sus”; revenirea la Automat = „Folosește-l implicit” la Automat)* „Generează automat” (o coloană / două coloane) și „Revino la formularul automat”; câmpurile noi adăugate în design apar la finalul machetei.
- [x] E4.6 Formularul de completare folosește formularul ales (implicit sau din „Deschide cu…”), iar fără formular creat – formularul automat de acum; validările, culorile, formulele, swipe-ul rămân la fel (controalele din `inputs.js` se refolosesc, doar așezarea diferă).

## Faza E5 – Macheta pentru tipărire A4 (cerința 10)

- [x] E5.1 *(făcut: în Design, grupa „Machete de tipărire (fișa PDF)”; același editor, cu pagina A4 desenată la scară, marginile, rigla în mm și linia de pagină nouă; „Pagina și grila”: A4 portret / vedere, margini, coloane, rând în mm; mărimile textului în puncte; Previzualizare PDF)* Formular de tipărire (pot fi mai multe, ca la ecran) `{ id, name, kind: 'print', page: 'A4P'|'A4L', margins, grid, items }` în milimetri; același editor ca în E4, cu pagina A4 desenată și riglă în mm.
- [x] E5.2 *(făcut: cele 4 șabloane sau „Copiază macheta ecranului «…»”)* Pornire rapidă: „Copiază macheta ecranului” sau „Generează automat”.
- [x] E5.3 *(făcut în `sheetpdf.js`: tabelul crește în jos și împinge elementele de sub el; antetul se repetă pe pagina următoare; totalurile subtabelului la final. Fișa se face deja din formular, „Fișă PDF (A4)”, cu macheta aleasă sau automat – o parte din E6.3)* Subformularul pe pagină = tabel cu înregistrările copil; continuă pe pagina următoare dacă nu încape.

## Faza E6 – PDF: imagini și fișa înregistrării (cerința 8)

- [x] E6.1 *(făcut în E1.11; folosite acum în PDF)* Mărimea imaginilor din setările câmpului (E1.11), cu presetări:
  - Miniatură 20×20 mm · Mică 40×30 mm · Medie 60×45 mm
  - A4 portret: ½ lățime (90×68 mm), lățime întreagă (186×140 mm)
  - A4 vedere (landscape): ⅓ lățime (88×66 mm), ½ lățime (133×100 mm), lățime întreagă (273×180 mm)
  - Personalizat: lățime × înălțime în mm; potrivire „încadrat” / „decupat”; câte imagini pe rând.
- [x] E6.2 *(făcut: imaginile sunt obiecte separate în PDF, la ≈ 200 dpi, peste pagina de text; coloana are lățimea din setări (micșorate împreună dacă depășesc 70% din pagină); „decupat” umple caseta)* **PDF-ul listei**: coloana imaginii are lățimea din setări, rândul crește la înălțimea imaginilor, imaginile multiple se așază pe rânduri în celulă; rândul nu se rupe între pagini. Rezoluție mai mare pentru imagini (≈ 200 dpi) față de text.
- [x] E6.3 *(făcut: din formular „Fișă PDF (A4)”, din listă și din selecție „Fișe PDF (o fișă pe înregistrare)”; fără machetă, așezare automată pe două coloane, cu înălțimea imaginii din setări)* **PDF-ul fișei înregistrării** (din formular și din selecție: o fișă per înregistrare) după macheta de tipărire E5; fără machetă – așezare automată, imaginile la mărimea din setări.
- [x] E6.4 *(făcut: la fișierul gata apare și „Tipărește”; „Tipărește” din listă folosește aceleași pagini ca PDF-ul, nu mai e tabelul HTML de dinainte)* Fișele se pot trimite / salva ca până acum (`deliverFile`); „Tipărește” folosește aceleași pagini.

## Faza E7 – Duplicare / mutare tabel în altă colecție (cerința 6)

- [x] E7.1 *(făcut: „Duplică în altă colecție…” (doar structura / structura și datele) și „Mută în altă colecție…”, cu „Colecție nouă…” în listă)* Meniul tabelului: **Duplică în colecția…** (structură / structură + date) și **Mută în colecția…**; alegerea colecției destinație (sau „Colecție nouă…”).
- [x] E7.2 Se iau și subtabelele (toate nivelurile), fișierele (imaginile se copiază la duplicare), machetele, șablonul de partajare, autonumerotarea; nume unic în destinație.
- [x] E7.3 *(făcut: la mutare, referințele către tabelul mutat primesc colecția și numele noi)* Referințele rămân valide pentru că `tref` conține colecția (E0.3): sursele din colecția veche rămân legate; alte tabele care foloseau tabelul mutat ca sursă continuă să-l găsească.
- [x] E7.4 *(făcut: se cere deblocarea ambelor colecții (sau setarea parolei principale la destinație); dacă utilizatorul renunță, nimic nu se schimbă)* Câmpuri Parolă: dacă cele două colecții au parole principale diferite, se cer ambele și valorile se re-criptează (altfel mutarea se oprește cu explicație).
- [x] E7.5 *(altfel decât în plan: mutarea schimbă doar colecția tabelelor – id-urile rămân, deci nu e nevoie de export/import și nu se poate pierde nimic pe drum; duplicarea pregătește totul în memorie înainte de prima scriere)* Implementat prin `serialize.js` (E0.4) în memorie: export tabel → import în altă colecție → (la mutare) ștergerea sursei, totul în tranzacții.

## Faza E8 – Google Drive (cerința 11)

- [x] E8.1 *(făcut: `GOOGLE-DRIVE.md` și același ghid în aplicație; Client ID-ul se poate pune și din aplicație, Setări Google Drive → Client ID…)* Ghid pentru configurare (o singură dată, făcută de tine): proiect în Google Cloud Console → activare Google Drive API → ecran de consimțământ (tip „External”, fără verificare pentru `drive.file`) → Client ID de tip „Web application” cu originea `https://danixweb.github.io` (și `http://localhost:…` pentru dezvoltare). Client ID-ul se pune în `js/config.js` (nu e secret).
- [x] E8.2 *(făcut: `gdrive.js`; încărcare într-o cerere până la 5 MB, peste – „resumable” în bucăți de 8 MB cu reluare la întreruperi scurte)* Modul `gdrive.js`: autentificare cu Google Identity Services (token în memorie, reînnoit la nevoie), dosarul „Colecții (aplicație)” în Drive, încărcare simplă / „resumable” pentru fișiere mari, listare, descărcare.
- [x] E8.3 *(făcut: din meniul colecției și „Salvează toate colecțiile în Drive”; se păstrează ultimele N copii, N din setări: 1–20, implicit 5)* **Salvează în Drive** (per colecție sau toate): un fișier `Nume.colectie.json` în formatul v2 (structură + date + imagini; parolele rămân criptate). Se păstrează ultimele N copii (setare, implicit 5) sau o singură copie cu istoricul de versiuni al Drive-ului.
- [x] E8.4 *(făcut: și ștergerea unei copii din Drive; înlocuirea păstrează id-ul și numele colecției, scrie întâi colecția nouă, apoi o șterge pe cea veche; legăturile din alte colecții trec pe tabelele restaurate)* **Restaurează din Drive**: lista copiilor cu dată și mărime → restaurare ca colecție nouă sau înlocuirea celei existente (cu confirmare).
- [x] E8.5 *(făcut: „modificări” = conținut diferit față de ultima copie (amprentă SHA-256); fără conectare Google în sesiune apare butonul „Salvează acum” în ecranul Colecții – Google nu permite conectarea fără o atingere)* **Backup automat** opțional: la deschiderea aplicației dacă au trecut X ore și există modificări, doar online; data ultimului backup afișată în ecranul Colecții. Înlocuiește punctul 10.4 din `plan.md` (reamintire backup).
- [x] E8.6 *(făcut: mesaje în română; progresul apare jos, fără a bloca ecranul)* Erori clare: fără internet, permisiune refuzată, spațiu Drive plin; operațiile nu blochează aplicația.

---

## Propuneri (răspuns 10.12.2026: aprobate P1–P7 și P9; P8 respinsă)

- ✅ **P1 Anulare la ștergere**: după orice ștergere (înregistrare, selecție, grup) un toast „Anulează” timp de 10 s; important mai ales pentru coșul de pe grup (E2.5).
- ✅ **P2 Culori pe valorile listei de alegere**: fiecare valoare poate avea o culoare (eticheta colorată în listă și formular, tabul colorat); evită reguli de culoare separate pentru fiecare valoare.
- ✅ **P3 Deblocare cu amprenta / Face ID** (WebAuthn) pentru parola principală, în loc s-o scrii la fiecare sesiune.
- ✅ **P4 Totaluri din subtabel în master**: funcțiile `CHILDCOUNT` / `CHILDSUM` / `CHILDAVG` în formule (ex. total factură = suma liniilor). Sunt deja menționate în E3.6.
- ✅ **P5 Fișier pentru un singur tabel** (`Nume.tabel.json`): trimiți un tabel cuiva fără toată colecția; refolosește `serialize.js`.
- ✅ **P6 Indicator de spațiu**: cât ocupă fiecare colecție (mai ales imaginile) și cât mai e liber pe telefon; opțiune de recomprimare a imaginilor vechi.
- ✅ **P7 Șabloane de machetă**: „Etichete în stânga”, „Două coloane”, „Fișă cu poză sus” pentru E4/E5.
- ❌ *(nu se face)* **P8 Istoric modificări** pe înregistrare (cine/când/ce valoare a fost), util dacă colecțiile ajung partajate prin Drive.
- ✅ **P9 Ordinea fazelor 9.2–9.3 și 10.x din `plan.md`**: șabloanele predefinite și ghidul de utilizare să fie făcute **după** etapa 2, ca să includă tipurile noi, taburile și machetele.

## Faza E9 – Propuneri aprobate și cerințe noi (10.12.2026)

Propunerile aprobate se fac în faza la care țin (P1 la ștergere, P4 în E3, P7 în E4/E5); restul aici.

- [x] E9.1 *(făcut: în listă, selecție, grup și formular; după „Anulează” din formular înregistrarea se redeschide)* **P1 Anulare la ștergere**: toast „Anulează” 10 s după ștergerea unei înregistrări, a selecției sau a unui grup (cu subtabele și imagini).
- [x] E9.2 *(făcut: culoarea se alege din paletă lângă fiecare valoare, în editorul câmpului; valorile fără culoare rămân text simplu)* **P2 Culori pe valorile listei de alegere** (etichetă colorată în listă, formular, taburi).
- [x] E9.3 *(făcut: meniul colecției → „Deblocare cu amprentă / Face ID…”; cu extensia PRF cheia vine din telefon, altfel mod de bază cu cheie ne-exportabilă; se oprește singură la schimbarea parolei principale)* **P3 Deblocare cu amprenta / Face ID** (WebAuthn) pentru parola principală.
- [x] E9.4 *(făcut: meniul tabelului „Salvează tabelul (fișier)…”, meniul colecției „Deschide tabel din fișier…”; parolele se re-criptează cu parola colecției sursă)* **P5 Fișier pentru un singur tabel** (`Nume.tabel.json`, cu subtabelele lui).
- [x] E9.5 *(făcut: Colecții ⋮ → „Spațiu ocupat…”: telefonul și fiecare colecție (date, imagini); recomprimarea imaginilor mari (peste 400 KB sau 1280 px) cu confirmare; semnăturile nu se ating)* **P6 Indicator de spațiu** pe colecție și pe telefon; recomprimarea imaginilor vechi.
- [x] E9.6 **Sortare: favoritele (folosite recent) se pot elimina** din lista de sortare (buton × pe fiecare).
- [x] E9.7 *(făcut: „Șterge șablonul” în meniul de alegere a câmpurilor, la partajare, PDF și Excel)* **Șabloanele de partajare se pot șterge**, nu doar modifica (cu confirmare).
- [x] E9.8 *(făcut: carduri câte 2 pe rând, culoare din paletă; Setările colecției: nume, culoare, parola principală, amprenta, data ultimei copii din Drive; „Redenumește” și parola au trecut din meniu în setări)* **Cardurile colecțiilor**: dreptunghiulare, câte 2 pe rând, fiecare cu culoarea ei. Culoarea se alege din **Setările colecției** (nou, în meniul ⋮ al colecției: nume, culoare, parola principală).
- [x] E9.9 *(făcut: meniul tabelului → „Setările tabelului…”: nume și totaluri pe card – Nr., Total, Medie, Min, Max după tipul câmpului, poziție și rând nou; se păstrează în fișierul de structură)* **Cardurile tabelelor cu agregări**: în **Setările tabelului** se aleg totalurile afișate pe cardul tabelului din ecranul colecției (aceleași opțiuni ca totalurile listei: Nr., Sumă, Medie, Min, Max pe câmpuri), cu font mai mic, potrivit mărimii cardului, așezate după același model (stânga / centru / dreapta, rând nou).
- [x] E9.10 *(făcut: notat în `plan.md` la 9.2, 9.3 și 10.5; 10.4 înlocuit de copia automată în Drive)* **P9**: șabloanele predefinite și ghidul de utilizare (fazele 9.2–9.3 și 10.x din `plan.md`) se fac după etapa 2, ca să includă tipurile noi, taburile și machetele.

## Riscuri și note tehnice

- Migrarea E0 atinge toate datele existente: înainte de prima pornire a versiunii noi aplicația face automat o salvare locală (fișier) și migrarea e testată pe copii ale datelor reale.
- Machetele libere pe ecrane mici: lățimea de referință 360 pt se scalează; pe tablete macheta se centrează (nu se întinde).
- Parola principală nu se poate recupera; backup-urile din Drive conțin valorile criptate, deci fără ea nici restaurarea nu le face citibile.
- Google: aplicația rămâne în modul „Testing” / neverificat – apare un avertisment la prima autentificare și pot folosi aplicația până la 100 de conturi; pentru uz personal e suficient.
- PDF-ul rămâne generat pe canvas (fără bibliotecă); paginile cu multe imagini mari cresc mărimea fișierului – se limitează rezoluția la ~200 dpi.
