# Plan – Etapa 3: grafice, formulare și rapoarte pe secțiuni (ca în Microsoft Access)

> Legendă: `[ ]` de făcut · `[~]` în lucru · `[x]` gata
> Continuă [plan.md](plan.md) (fazele 0–10) și [plan-etapa2.md](plan-etapa2.md) (E0–E9). Fazele de aici se numesc **R0–R11**.
> Ca la etapele anterioare, planul se execută punct cu punct, cu aprobare după fiecare fază, iar commit-ul se face doar cu toate testele trecute.
> **Ordinea fazelor** (aprobată pe 11.12.2026): întâi fundația graficelor (selecțiile de înregistrări și motorul de grupare), apoi **graficele** (R1–R2), apoi formularele și rapoartele pe secțiuni (R3–R9). La final, graficele intră în rapoarte și formulare (R10), **refolosind codul de desenare** scris în R1.

## 1. Cerințele (11.12.2026) → faza în care se fac

| # | Cerință | Faza |
|---|---|---|
| 1 | **Fundația pentru grafice profesionale**, făcute din selecții de înregistrări, cu vizualizare directă și în rapoarte | R0, R1, R2, R10 (R11 = extinderi ulterioare) |
| 2 | Formulare cu **Antet formular / Detaliu / Subsol formular** (Form Header, Detail, Form Footer), ca în Access, inclusiv **formular continuu** | R3.1, R4, R5 |
| 3 | Rapoarte (fișe) cu **Antet raport, Antet pagină, Detaliu, Subsol pagină, Subsol raport** (Report Header, Page Header, Detail, Page Footer, Report Footer) | R3.1, R6 |
| 4 | **Grupări și ordonări după câmpuri** în rapoarte, cu antet și subsol pe fiecare grupă (ca panoul „Group, Sort, and Total” din Access) | R0.2, R7 |
| 5 | **Funcții**: Page, Pages, Date, Time (și Now, Format, totaluri pe grupă / raport) | R3.2 |
| 6 | Pagini **A4** (portret / vedere) și **etichete** pe coli A4 | R6.3, R8.2 |
| 7 | **Ergonomie pe telefon** la editare, previzualizare și grafice | §4 (reguli) și fiecare fază |
| 8 | **Subformular** în formular: se inserează un alt formular existent (al oricărui tabel), legat prin **perechi de câmpuri** master = copil. La fel **subraport** în raport (cerință din 11.12.2026) | R3.3, R4.3, R5.6, R6.6 |

## 2. Ce există acum (analiză) și ce lipsește

| Parte | Acum | Lipsește față de cerințe |
|---|---|---|
| Lista (`rows.js`, `records.js`) | Căutare, filtre, taburi, **un singur** câmp de grupare, **o singură** sortare și sortări recente. Selecția manuală a înregistrărilor e folosită pentru partajare și export. | Selecții salvate cu nume. Grupare pe mai multe niveluri și pe intervale (lună, trimestru, an, primele litere). Agregări pe grupe. |
| Grafice | Nu există. Nu se folosește nicio bibliotecă externă: aplicația merge offline și e servită ca PWA. | Totul: modelul graficului, datele, desenarea, ecranul de grafice, graficul ca element în raport. |
| Formular de ecran (`formview.js`, `formeditor.js`) | O singură zonă de elemente pe grilă (`items`: câmp, text, linie). Grila are 4–24 coloane pe 360 px. Panoul de proprietăți are stiluri pentru nume și valoare. Există Anulează / Refă. | Secțiunile Antet / Detaliu / Subsol. Controale calculate (`=expresie`). Imagine fixă (logo). Dreptunghi. Formular continuu. Totaluri în subsol. |
| Machetă de tipărire (`sheetpdf.js`, `kind: 'print'`) | O fișă pe înregistrare, pe A4 portret sau vedere, cu grilă în mm. Subsolul „titlu · Pagina x / y” e fix, în cod. Subformularul crește și continuă pe pagina următoare. | Secțiunile raportului. Mai multe înregistrări pe pagină (Detaliu repetat). Grupări pe niveluri. Sortare proprie. Câmpuri calculate cu Page / Pages / Date. Proprietăți de paginare. Etichete. |
| PDF (`pdf.js` → `buildPdf`) | Fiecare pagină e desenată pe canvas și pusă în PDF ca imagine JPEG. Imaginile câmpurilor sunt puse separat, la 200 dpi. | Nimic esențial: graficele (ca imagini separate, la rezoluție mare) și rapoartele folosesc tot acest mecanism. |
| Subtabel (`subtable.js`) | Subformularul există doar pentru **subtabelul intern** al tabelului. Legătura e id-ul înregistrării master (`pid`), plus câmpuri copiate din master (`link: [{ pf, cf }]`). | Subformular / subraport dintr-un **formular sau raport existent al altui tabel** (din orice colecție), legat prin perechi de câmpuri cu valori egale, ca „Link Master Fields / Link Child Fields” din Access. |
| Formule (`formula.js`) | Limbaj ca în Excel: `[Câmp]`, separator `;`. Are TODAY, NOW, DATE(an; lună; zi), funcții de text, logice și SUM / AVERAGE pe subtabel. | Referințele `[Page]` și `[Pages]`. `DATE()` fără argumente, `TIME()`, `FORMAT()`. Totaluri pe domeniu (grupă, raport, formular). Total cumulat (Running Sum). |

## 3. Decizii

**Aprobate (11.12.2026):**

| Subiect | Decizie |
|---|---|
| Secțiunile raportului | Antet raport, Antet pagină, Antet / Subsol grupă, Detaliu, **Subsol pagină** (Page Footer), Subsol raport, ca în Access. |
| Formular continuu | **Da**: Detaliul se repetă pentru fiecare înregistrare, iar formularul se poate folosi și ca afișare a listei („Deschide lista cu formularul X”), ca alternativă la carduri. |
| Pagini | **A4 portret și vedere** pentru rapoarte și fișe, plus **coli A4 de etichete** (presetări uzuale și personalizat). Fără A5 sau Letter. |
| Subformular / subraport | **Un formular (sau raport) existent al oricărui tabel se inserează ca element** în alt formular (sau raport). Legătura se face prin **1–3 perechi de câmpuri** master = copil: copilul arată înregistrările lui care au aceleași valori ca înregistrarea master, ca în Access. Subtabelul intern de acum rămâne și devine un caz particular (legătura prin `pid`). |
| Ordinea | **Graficele înaintea formularelor și rapoartelor.** Desenarea graficelor (R1) are de la început două ieșiri: SVG pentru ecran și canvas pentru PDF / PNG. Rapoartele și formularele (R10) le refolosesc așa cum sunt. |

**Propuse (fără obiecții până acum):**

| Subiect | Propunere |
|---|---|
| Grafice | **Motor propriu, fără bibliotecă externă**, ca aplicația să rămână offline și mică. Desenarea pornește de la o descriere comună a graficului. |
| Selecții de înregistrări | **Obiect nou, „Selecție”, cu nume:** filtre, căutare, tab, sortare sau o listă fixă de înregistrări alese manual. Aceeași selecție alimentează listele, graficele și rapoartele. |
| Model comun pentru formulare și rapoarte | `sections: [{ key, h, items, props }]`, plus `groups` și `sorts` la rapoarte. Formularele vechi trec cu elementele lor în **Detaliu**, fără nicio schimbare vizibilă. |
| Machetele de tipărire vechi | Devin **rapoarte** cu un singur Detaliu și „Pagină nouă după fiecare înregistrare”, ca fișa să arate exact ca acum. Subsolul fix devine un Subsol pagină cu `="Pagina " & [Page] & " / " & [Pages]`, pe care utilizatorul îl poate modifica. |
| Expresii | Controalele calculate încep cu `=`, ca în Access. Folosesc limbajul din `formula.js`, cu separatorul `;` (ca acum în aplicație). Se adaugă variantele din Access: `Date()`, `Time()`, `Now()`, `[Page]`, `[Pages]`, `Format()`, `Sum / Count / Avg / Min / Max` pe domeniu. |
| Grupări | Cel mult **4 niveluri** de grupare și 4 de sortare, din cauza ecranului telefonului (Access are 10). |

## 4. Ergonomia pe telefon (reguli pentru toate fazele)

1. **Ținte de atingere de cel puțin 44 × 44 px.** Comenzile rare stau în meniuri de jos (`sheet`), iar acțiunile principale se ating cu degetul mare.
2. **Expertul înaintea designului liber.** Pe telefon e greu să desenezi un grafic sau un raport de la zero, așa că fiecare are un expert în pași scurți, cu previzualizare imediată. Rezultatul se poate ajusta apoi.
3. **Graficele:**
   - se văd pe toată lățimea, cu text de cel puțin 12 px;
   - pe axa orizontală stau cel mult ~8 etichete (restul se rotesc sau se rarefiază);
   - atingerea arată valoarea, pentru că pe telefon nu există trecere cu mouse-ul;
   - legenda se atinge pentru a ascunde o serie;
   - în modul vedere, graficul ocupă tot ecranul.
4. **Editorul pe secțiuni:** secțiunile apar una sub alta, ca benzi, fiecare cu bara ei: nume, mâner de înălțime (tragere pe verticală), ⋮ pentru proprietăți. Secțiunile goale sau ascunse se pot strânge într-o bară subțire. Există zoom, „Potrivește lățimea” și lucru în modul vedere (landscape).
5. **Precizie fără mouse.** Lângă tragerea cu degetul există trei alternative:
   - panoul **„Structură”**: lista secțiunilor și a elementelor, din care alegi, muți între secțiuni și ordonezi;
   - **săgeți de deplasare** pas cu pas;
   - **poziția exactă în cifre** (există deja).

   Selecția multiplă se face cu un mod „Selectează mai multe” (nu cu Shift / Ctrl). Pentru selecția multiplă există comenzile din Access: aliniere și aceeași lățime / înălțime.
6. **Foaia de proprietăți** se deschide de jos, cu taburi ca în Access: **Format / Date / Altele**. Pe telefon acoperă cel mult 60% din ecran, iar elementul ales rămâne vizibil deasupra.
7. **Antetul și subsolul formularului fixe** pe ecran ocupă împreună cel mult ~35% din înălțimea ecranului. Peste această limită se derulează odată cu formularul, ca să rămână loc pentru Detaliu și pentru tastatură.
8. **Previzualizarea** paginilor:
   - glisare stânga / dreapta între pagini și apropiere cu două degete;
   - butonul „Potrivește”, plus „Pagina x din y” cu salt la o pagină;
   - rapoartele lungi se generează cu bara de progres și butonul „Oprește”, câte o pagină odată în memorie (ca acum).
9. **Performanță:** 10.000 de înregistrări se grupează și se agregă în mai puțin de 0,3 s pe calculator (verificat în `test/volume.html`). Un grafic se redesenează sub 0,1 s după o alegere în expert. Raportul arată prima pagină înainte să fie gata toate.

## 5. Fazele

### Faza R0 – Fundația graficelor (comună cu rapoartele)

- [x] **R0.1 Selecții de înregistrări salvate** (modul nou `selections.js`; în tabel `t.selections`). *Făcut 11.12.2026: în listă, ⋮ → „Selecții salvate…” (deschide, salvează lista afișată, ⋮ pe fiecare: înlocuiește, redenumește, șterge) și în modul selecție ⋮ → „Salvează ca selecție…”; selecția fixă activă apare ca etichetă cu ×; fișiere, copia Drive, duplicare și șabloane: selecțiile fixe trec pe noile id-uri sau dispar fără date. Testat în `test/selections.html`.*
  - Ce se salvează din listă: „Salvează selecția…” păstrează filtrele, căutarea, tabul și sortarea, sau înregistrările bifate în modul de selecție.
  - Unde apar: la „Deschide selecția” din listă, ca sursă pentru grafice și rapoarte și în partajare / export.
  - Selecțiile „dinamice” (după filtre) se recalculează la fiecare deschidere. Cele „fixe” (bifate) țin id-urile înregistrărilor.
  - Ce se mai actualizează: fișierele de structură, copia Drive, duplicarea tabelului și șabloanele.
  - **Teste:** `test/selections.html`.
- [x] **R0.2 Motorul de grupare și agregare** (modul nou `aggregate.js`). *Făcut 11.12.2026: `aggregate()` (până la 4 niveluri, măsurile count / sum / avg / min / max / distinct / pct, sortare după cheie sau după o măsură), `topN()` cu „Altele”, `bysFor()`; 10 000 de înregistrări, 2 niveluri, 4 măsuri în ~0,1 s. Testat în `test/aggregate.html` și `test/volume.html`.*
  - Grupare pe mai multe niveluri:
    - pe fiecare valoare, pe primele n caractere sau pe interval numeric;
    - pentru date: zi, săptămână ISO, lună, trimestru, an;
    - valorile multiple ale unui câmp Alegere se numără în fiecare grupă.
  - Sortare pe fiecare nivel, după cheie sau după un total.
  - Agregări: sumă, număr, medie, min, max, număr distinct și procent din total.
  - Rezultatul e un arbore de grupe, cu înregistrări și totaluri.
  - Folosit de: grafice (R1), rapoarte (R6) și, opțional, de gruparea din listă.
  - Ținta de viteză: sub 0,3 s la 10.000 de înregistrări.
  - **Teste:** `test/aggregate.html` și o verificare de viteză în `test/volume.html`.

### Faza R1 – Grafice: modelul și desenarea

- [x] R1.1 **Modelul graficului**, în tabel, ca `t.charts`:
  - **sursa:** tabel, selecție (R0.1) sau lista afișată;
  - **categoria:** câmp, cu grupare pe interval sau perioadă;
  - **valorile:** una sau mai multe serii, fiecare cu agregare pe un câmp (sumă, număr, medie, min, max, procent);
  - **împărțirea pe serii** după un al doilea câmp (ex. Cheltuieli pe lună, câte o serie pe categorie);
  - **ordinea:** după categorie sau după valoare. „Primele N” + „Altele”;
  - **stilul:** paletă, etichete de valori, legendă, titluri, format număr, axe (zero, minim / maxim, scară logaritmică).
  - Se salvează în fișierele de structură și în copia Drive, iar la duplicarea tabelului se copiază.
- [x] R1.2 **Datele graficului** (modul nou `charts.js`) vin din motorul R0.2. Funcția întoarce seriile gata de desenat și e independentă de unde se afișează graficul (ecran, raport, formular).
- [x] R1.3 **Desenarea** (modul nou `chartdraw.js`): o descriere comună a graficului, cu **două ieșiri**:
  - SVG pentru ecran;
  - canvas la rezoluția cerută, pentru PNG și PDF. Rapoartele (R10) o folosesc exact așa.

  Calitatea desenului:
  - axe cu diviziuni rotunde (1, 2, 5 × 10ⁿ) și format românesc (1.234,50; „ian. 2026”);
  - etichete care nu se suprapun, legendă, temă întunecată / deschisă;
  - paletă ușor de deosebit și pentru daltoniști;
  - margini calculate după textul etichetelor.
- [x] R1.4 **Primele tipuri:**
  - coloane și bare, simple, grupate sau stivuite;
  - linie și arie;
  - plăcintă și inel;
  - cifră-cheie (KPI), cu valoarea și variația față de perioada anterioară.
- [x] **Teste:** `test/charts.html`:
  - datele (sume, grupe pe lună, primele N + Altele);
  - axele (diviziuni) și formatul;
  - structura SVG (numărul de bare, puncte, felii);
  - aceeași descriere desenată pe canvas, fără erori și cu aceleași dimensiuni relative.

  > **Făcut (11.12.2026).** `charts.js` (modelul, datele, sursa: tabel / selecție / listă), `chartdraw.js` (scena comună → SVG și canvas / PNG). Paleta cu 8 culori e verificată pentru daltoniști pe fundalul aplicației și pe alb; peste 8 serii sau felii, restul intră în „Altele”. Etichetele de valori apar toate sau niciuna (în formă scurtă dacă nu încap); etichetele lungi de categorii se înclină la 45° și se scurtează cu „…”. Pe hârtie (tema deschisă) unele culori au contrast mic: de aceea graficele au etichete de valori, iar în R2 vor avea și tabelul cu date.

### Faza R2 – Grafice: vizualizare directă

- [x] R2.1 **Ecranul „Grafice”** al tabelului, din meniul listei: lista graficelor salvate, cu miniaturi. Graficul se deschide pe tot ecranul, iar în modul vedere folosește toată lățimea.
- [x] R2.2 **Expertul de grafic** (panou de jos, pe pași):
  1. tipul;
  2. categoria;
  3. valorile;
  4. împărțirea pe serii;
  5. selecția;
  6. stilul.

  Previzualizarea se actualizează la fiecare alegere.
- [x] R2.3 **„Grafic din lista afișată”:** propune singur tipul (dată → linie pe lună; categorie → coloane; Da / Nu → inel), cu filtrele și tabul actuale.
- [x] R2.4 **Interacțiune:**
  - atingerea unui punct arată valoarea; atingerea legendei ascunde seria;
  - **atingerea unei bare deschide lista cu înregistrările ei** (detaliere / drill-down), ca selecție temporară;
  - glisare pe axă pentru perioade lungi.
- [x] R2.5 **Ieșiri:** imagine PNG, PDF (o pagină A4 cu graficul și titlul) și partajare (WhatsApp, e-mail…).
- [x] R2.6 Ghidul de utilizare primește secțiunea „Grafice”.
- [x] **Teste:** `test/charts-screen.html`.

  > **Făcut (11.12.2026).** `chartscreen.js`: ecranul „Grafice” (din ⋮ al listei), graficul pe toată lățimea, expertul pe 6 pași cu previzualizare, „Grafic din lista afișată…”. Atingerea arată valoarea și „Vezi înregistrările”, care deschide lista doar cu ele (selecție temporară). Atingerea legendei ascunde seria, iar culorile celorlalte rămân. Perioadele lungi: graficul se lărgește și se derulează în lateral. Ieșiri: PNG pe alb, PDF A4 (graficul la 200 dpi), tabelul cu date.

### Faza R3 – Fundația formularelor și rapoartelor

- [x] **R3.1 Modelul pe secțiuni și trecerea machetelor existente** (`formview.js`, `sheetpdf.js`, `serialize.js`).
  - **Formular de ecran:** `{ kind: 'screen', view: 'single' | 'continuous', sections: { header, detail, footer } }`.
  - **Raport:** `{ kind: 'report', page: 'A4P' | 'A4L' | 'labels', margins, labels, source, groups, sorts, sections: [reportHeader, pageHeader, groupHeader[i], detail, groupFooter[i], pageFooter, reportFooter] }`.
  - **Proprietăți ale secțiunii:**
    - vizibilă, înălțime, fundal și fundal alternativ;
    - poate crește / scădea (Can Grow / Can Shrink);
    - pagină nouă înainte / după (Force New Page);
    - ține împreună (Keep Together);
    - repetă secțiunea pe pagina nouă (Repeat Section);
    - antet / subsol pagină pe toate paginile sau fără paginile cu Antet / Subsol raport.
  - **Trecerea machetelor existente:**
    - `items` → `sections.detail.items`;
    - `kind: 'print'` → `kind: 'report'` (vezi §3), cu aceeași fișă PDF la ieșire.
  - **Ce se mai actualizează:** fișierele de structură (`version: 3`), copia Drive, duplicarea tabelului și șabloanele. Fișierele vechi se deschid în continuare.
  - **Teste:** `test/sections.html` (trecerea fără pierderi: aceeași fișă, octet cu octet unde se poate) și testele existente pentru formulare și tipărire.

  > **Făcut (11.12.2026).** `sections.js`: pe disc, elementele stau în secțiuni (versiunea 3 a fișierelor); machetele vechi trec automat la citire (tabel, fișier, copie Drive, șablon). Fosta machetă de tipărire devine raport cu sursa „o fișă pe înregistrare” (pagină nouă înaintea fiecărei fișe). În memorie, `fm.items` rămâne tabloul Detaliului, ca editorul și tipărirea de acum să lucreze neschimbate până la R4. Fișa PDF iese identică, octet cu octet.
  > **Adăugat la cerere:** în ecranul colecției, cardul tabelului are carduri mici pentru formularele, rapoartele și graficele lui, care se deschid dintr-o atingere.
- [x] **R3.2 Expresii pentru controalele calculate** (`formula.js`, modul nou `expr.js`).
  - Făcut (11.12.2026): `evalExpr / exprText / checkExpr / runningSums / EXPR_HELP` în `expr.js`; în `formula.js`: `DATE()`, `TIME()`, `FORMAT`, `IIF`, `COUNT`, `AVG`, `COUNT(*)`, `[A].[B]`, ora tipăririi prin context, totalurile pe domeniu; la eroare caseta arată „#Eroare”. Căutarea câmpurilor după nume e păstrată în memorie (SUM pe 10.000 de înregistrări: ~20 ms). Editorul de formule are categoria „Raport / formular” (cu `opts.report`), folosită de editorul de controale din R4.
  - Context: înregistrarea curentă, `[Page]`, `[Pages]`, data și ora tipăririi, domeniul (formular, grupă, raport).
  - Funcții noi sau extinse:
    - `DATE()` fără argumente;
    - `TIME()`;
    - `FORMAT(valoare; "dd.mm.yyyy" | "0,00" | "lei"…)`;
    - `SUM / COUNT / AVG / MIN / MAX([Câmp])` și `COUNT(*)` pe domeniul secțiunii;
    - `IIF` ca alias pentru IF.
  - Total cumulat (Running Sum: pe grupă / pe tot raportul) ca proprietate a controlului.
  - Editorul de formule existent primește categoria „Raport / formular”, cu exemple ca `="Pagina " & [Page] & " din " & [Pages]`.
  - Referințe la totalurile unui subformular sau subraport (ca în Access): `=[Linii].[Total]` citește caseta „Total” din subsolul subformularului „Linii”.
  - **Teste:** `test/expr.html`.
- [x] **R3.3 Legăturile între formulare / rapoarte prin perechi de câmpuri** (modul nou `links.js`).
  - Făcut (11.12.2026): `makeLinker` (index pe valorile legate, o dată pe deschidere; `rowsFor`, `values` pentru copilul nou), `checkLinks`, `pairProblem`, `suggestLinks` (pid, câmpul cu valori din master, același nume), `nestProblem` / `nestDepth` (cicluri, cel mult 3 niveluri), `formGetter`, `resolveSubform`, `fillSubformNames`; la deschiderea unui fișier, subformularele trec pe id-urile noi (`remapLookups`). 10.000 de copii: indexul în câteva zeci de ms. Interfața vine în R4 / R5.
  - Elementul `{ kind: 'subform', ref: { cid, tid, formId }, links: [{ m, c }], ... }`: `m` e câmpul din master, `c` câmpul din tabelul copil.
    - Între 1 și 3 perechi, cu valori egale.
    - Sau, pentru subtabelul intern, legătura automată `pid`.
  - Tabelul copil poate fi din orice colecție. Se găsește după id sau după nume (`tableref.js`), ca sursele „din alt tabel”.
  - Înregistrările copilului pentru un master:
    - un index pe valorile legate, construit o dată pe deschidere;
    - aceeași regulă de potrivire ca la „Valori din alt tabel”: fără diacritice și majuscule la text, numere ca numere, date ca date;
    - valorile multiple ale unui câmp Alegere se potrivesc pe oricare valoare.
  - Ce se verifică:
    - **ciclurile:** formularul A nu poate conține B dacă B îl conține pe A;
    - **adâncimea:** cel mult 3 niveluri de subformulare;
    - **tipurile perechilor**, care trebuie să fie compatibile;
    - un formular sau câmp șters ori redenumit e semnalat clar în editor.
  - Fișierele de structură păstrează numele tabelelor, formularelor și câmpurilor legate, ca legătura să se refacă pe alt telefon.
  - **Teste:** `test/links.html` (potrivire, mai multe perechi, cicluri, tabel din altă colecție, viteză la 10.000 de înregistrări).

### Faza R4 – Editorul comun pe secțiuni (formulare și rapoarte)

- [x] R4.1 Benzile secțiunilor în editor: bara cu numele (ex. „Antet grupă: Categorie”), mânerul de înălțime și ⋮ cu proprietățile secțiunii. Secțiunile goale se pot strânge.
- [x] R4.2 Un element se mută dintr-o secțiune în alta prin tragere peste bara secțiunii sau din panoul „Structură”.
- [x] R4.3 Controale noi, ca în Access:
  - **etichetă** (text fix);
  - **casetă de text** legată de un câmp sau calculată (`=…`);
  - **casetă de bifare**;
  - **imagine fixă** (logo, păstrată în `fisiere`);
  - **dreptunghi**, **linie** și **salt de pagină** (doar în rapoarte);
  - **subformular / subraport**:
    - din câmpul Subtabel (există deja ca subformular);
    - sau **dintr-un formular / raport existent al oricărui tabel**, legat prin perechi de câmpuri (R3.3).

    Expertul de inserare are trei pași:
    1. alegi tabelul, apoi formularul sau raportul lui;
    2. alegi perechile de câmpuri; aplicația propune perechile cu același nume sau câmpul Alegere care ia valori din tabelul master;
    3. alegi mărimea.

    În editor, elementul arată numele formularului inserat și legătura („Linii · Nr factură = Factura”).
  - **grafic** (locul lui se pregătește aici; se completează în R10 cu desenarea din R1).
- [x] R4.4 Foaia de proprietăți cu taburile **Format / Date / Altele**.
  - Format: stiluri (există), format număr / dată, poate crește / scădea, ascunde duplicatele.
  - Date: sursa (câmp sau expresie), total cumulat.
  - Altele: nume, vizibil.
- [x] R4.5 Panoul „Structură”, modul „Selectează mai multe”, aliniere, aceeași mărime, distribuire, săgeți de deplasare, „Copiază / Lipește” între secțiuni.
- [x] R4.6 Previzualizare în editor: valorile reale ale ultimei înregistrări (există), plus exemple pentru `[Page]` / `[Pages]` și pentru totaluri.
- [x] **Teste:** `test/editor-sections.html` (adăugare, mutare între secțiuni, Anulează / Refă, salvare).
- Făcut (11.12.2026): editorul e în modulul nou `sectioneditor.js` (`formeditor.js` păstrează lista machetelor). Imaginea fixă (logo) se păstrează micșorată (max 600 px) **în machetă**, nu în „fisiere”: așa ajunge și în fișierele de structură, care nu conțin imaginile. Până la R5 / R6, formularul și PDF-ul afișează doar câmpurile, textele și liniile din Detaliu; controalele noi și Antetul / Subsolul se văd deocamdată doar în editor.

### Faza R5 – Formulare: Antet formular / Detaliu / Subsol formular

- [x] R5.1 Afișarea la completare:
  - Antetul sus și subsolul jos, fixe sau derulante (proprietatea „Fix pe ecran”), în limita a ~35% din ecran (§4.7).
  - Subsolul stă deasupra barei Salvează / Renunță.
- [x] R5.2 Conținut tipic:
  - titlu și logo;
  - câmpuri ale înregistrării curente;
  - calcule: `=COUNT(*)` și `=SUM([Sumă])` pe înregistrările din lista din care s-a deschis formularul (filtrele și tabul activ);
  - poziția: `="Înregistrarea " & [CurrentRecord] & " din " & [RecordCount]`.
- [x] R5.3 Vizualizarea **„Formular continuu”**:
  - Detaliul se repetă pentru fiecare înregistrare, cu Antetul și Subsolul o singură dată, ca în Access.
  - Se încarcă în bucăți de câte 60 la derulare, ca lista de acum.
  - În listă, „Deschide cu…” oferă și formularele continue, ca alternativă la carduri. Atingerea unui Detaliu deschide înregistrarea.
  - Fundalul alternativ al Detaliului face rândurile ușor de urmărit.
- [x] R5.4 Formularele automate („Câmpurile pe o coloană”…) primesc din start un Antet cu numele tabelului. Există și o machetă automată nouă, „Formular continuu (rânduri)”.
- [x] R5.5 Ghidul de utilizare: secțiunea „Formulare pentru ecran” se actualizează.
- [x] R5.6 **Subformularul din alt formular**, la completare:
  - **Afișarea:**
    - se arată formularul inserat, cu înregistrările copil legate de înregistrarea master;
    - formularul continuu (rândurile) e cel mai potrivit;
    - un formular simplu are „‹ 1 din 3 ›” pentru trecerea între înregistrări.
  - **Lucrul cu înregistrările:**
    - **+** adaugă o înregistrare copil, cu câmpurile legate completate din master, doar de citit;
    - atingerea unei înregistrări o deschide în ecran complet, în formularul ei;
    - ștergerea se face din formularul copilului, cu confirmare.
  - **Master nou:** se salvează automat înainte de primul copil, ca la subtabel.
  - **Când se schimbă o valoare legată în master:**
    - întâi se afișează câte înregistrări copil sunt legate;
    - apoi se cere confirmarea pentru actualizarea lor;
    - dacă nu confirmi, copiii rămân cu valoarea veche și nu mai sunt legați. La subtabelul intern actualizarea e automată, ca acum.
  - **Ștergerea master-ului nu șterge copiii** din alt tabel, spre deosebire de subtabelul intern; confirmarea spune câți copii rămân fără master.
  - **Subsolul subformularului** (ex. `=SUM([Sumă])`) arată totalul copiilor. Master-ul îl poate citi cu `=[Linii].[Total]` (R3.2).
  - **Pe telefon:**
    - subformularul are o înălțime maximă, iar rândurile se derulează în interiorul lui;
    - „Deschide pe tot ecranul” arată toți copiii, ca listă filtrată.
- [ ] **Teste:** `test/forms.html` (extins), `test/form-continuous.html` și `test/subform-link.html` (adăugare cu legătura completată, schimbarea valorii legate, ștergerea master-ului, cicluri).
- Făcut (11.12.2026): modulul nou `subformview.js` (subformularul legat: rândurile copiilor cu antetul și subsolul formularului lor, „‹ 1 din n ›” la formularul simplu, +, „Deschide pe tot ecranul” ca selecție, actualizarea copiilor la schimbarea valorii legate, nota la ștergere). În `formview.js`: secțiunile pe ecran (`sectionEl`), casetele calculate, imaginea fixă, dreptunghiul, graficul inserat; formularul continuu înlocuiește cardurile listei când e ales în „Deschide cu…”. Proprietatea secțiunii „Fix pe ecran”, iar Grila are „Vizualizarea” (simplu / continuu). Teste: `test/form-continuous.html`, `test/subform-link.html`.

### Faza R6 – Rapoarte: secțiunile și motorul de paginare

- [x] R6.1 Sursa raportului: tabelul cu o selecție salvată (R0.1) sau „lista afișată acum”, plus sortarea și gruparea proprii (R7).
  - Opțional, **parametri la deschidere**, ca în Access: „Între datele…”, „Categoria…”.
- [x] R6.2 Motorul de paginare (modul nou `report.js`), în două treceri.
  - Prima trecere măsoară: textul care crește, subrapoartele și imaginile.
  - Așezarea în pagini respectă regulile din Access:
    - Antet raport o dată, la început; Antet / Subsol pagină pe fiecare pagină;
    - Antet / Subsol grupă la schimbarea valorii (grupele vin din R0.2);
    - Detaliu pentru fiecare înregistrare;
    - Subsol raport o dată, la final, înaintea ultimului Subsol pagină.
  - Proprietățile secțiunilor (R3.1) se aplică la așezare, inclusiv „ține grupa împreună cu primul Detaliu” și antetul de grupă repetat cu „(continuare)”.
  - A doua trecere desenează, știind deja `[Pages]`.
- [x] R6.3 Paginile: **A4 portret și A4 vedere**, cu margini. Opțional, Detaliul pe mai multe coloane.
- [x] R6.4 Ieșiri: PDF (cu `buildPdf` existent), tipărire, partajare.
  - Imaginile intră ca imagini separate, la rezoluție mare.
  - Calitate aleasă: normală 127 dpi (ca acum) sau înaltă ~200 dpi, pentru text mai clar și fișier mai mare.
- [x] R6.5 Unde se deschid: meniul listei, **„Rapoarte…”**, cu lista rapoartelor tabelului; „Fișă PDF” din formular folosește raportul ales.
- [x] R6.6 **Subraportul dintr-un raport existent**, ca în Access:
  - se inserează în Detaliu (sau într-un antet / subsol de grupă), legat prin perechi de câmpuri (R3.3);
  - pentru fiecare înregistrare master se tipărește raportul copil, cu înregistrările legate, grupările, sortarea și totalurile lui;
  - antetul și subsolul de pagină ale copilului nu se tipăresc, ca în Access;
  - poate crește, continuă pe pagina următoare cu antetul de coloane repetat și împinge în jos elementele de sub el;
  - fără înregistrări legate, se ascunde („Poate scădea”) sau arată un text ales;
  - totalurile subraportului se pot citi în master cu `=[Subraport].[Total]`.
- [x] **Teste:** `test/report.html`:
  - paginarea: număr de pagini, pagini noi, „ține împreună”, antet repetat;
  - totalurile pe grupă și pe raport;
  - `[Page] / [Pages]`;
  - trecerea machetelor vechi;
  - subraportul legat: înregistrările potrivite, continuarea pe pagina următoare, ascunderea când e gol, totalul citit în master.
- Făcut (11.12.2026): modulul nou `report.js` (sursa, parametrii, sortarea, gruparea prin `aggregate`, motorul în două treceri) și `reportui.js` (meniul „Rapoarte…”, dialogul de deschidere cu parametrii și calitatea, cardul raportului din colecție). Fișa veche („o fișă pe înregistrare”) trece și ea prin motor: fiecare înregistrare e o „rulare” de la pagină nouă, cu numerotarea ei; `sheetpdf.js` păstrează doar macheta automată și numele vechi. Fără Subsol de pagină, raportul are subsolul automat de până acum (titlul și „Pagina x / n”). În editor: butonul „Raport” (sursa, antetul / subsolul paginii, parametrii, al căror răspuns se citește cu [Întrebarea]); expresiile au [Grupa]. Opțional, Detaliul pe mai multe coloane nu s-a făcut (vine cu etichetele, R8.3). Graficele din rapoarte se desenează în R10; previzualizarea pe ecran în R9 (acum: PDF, Tipărește, Trimite).

### Faza R7 – Sortare și grupare (panoul „Group, Sort, and Total” din Access)

- [x] R7.1 Panou de jos cu nivelurile: „Grupare după **[Câmp]** · de la A la Z · cu antet · cu subsol · mai multe ▾” și „Sortare după **[Câmp]** · descrescător”. Butoanele „+ Adaugă o grupare” și „+ Adaugă o sortare”, ordonare cu săgeți, ștergere.
- [x] R7.2 Opțiuni pe nivel:
  - grupare pe valoare / prefix / interval / perioadă (R0.2);
  - „ține grupa împreună”: nu / toată grupa / cu primul Detaliu.
- [x] R7.3 Totaluri rapide: „cu total Sumă pe [Câmp]”. Aplicația creează singură caseta calculată în subsolul grupei, plus totalul general în Subsol raport și, opțional, procentul din total.
- [x] R7.4 Antetul și subsolul de grupă apar automat în editor când se bifează „cu antet” / „cu subsol”, cu numele grupei și câmpul de grupare deja puse.
- [x] **Teste:** `test/report-groups.html`.
- Făcut (11.12.2026): modulul nou `groupsort.js`, butonul „Sortare și grupare” din editorul raportului. Modificările se aplică pe loc, cu Anulează / Refă, iar secțiunile grupelor apar imediat în editor. O grupare nouă are din start antetul cu „Câmp: [Grupa]”, iar subsolul nou are „Total [Grupa] (n)”. Totalul rapid se aliniază sub câmpul din Detaliu. Totalul general din Subsol raport are nume (ex. „Total Sumă”), iar procentul din subsolul grupei îl citește: `=SUM([Sumă]) / [Total Sumă]`. Pentru asta, motorul (și previzualizarea din editor) face vizibile în toate secțiunile casetele cu nume din Antetul / Subsolul raportului, ca în Access. Sortările ordonează înregistrările din fiecare grupă. Sortarea grupelor după un total (din R0.2) nu e în panou.

### Faza R8 – Expertul de raport, machetele automate și etichetele

- [x] R8.1 Expertul, în pași scurți pe telefon:
  1. sursa (tabel și selecție);
  2. câmpurile;
  3. grupările;
  4. sortarea și totalurile;
  5. aspectul;
  6. orientarea și titlul.
- [x] R8.2 Aspectele, ca în Access:
  - **Tabelar** (coloane, câte un rând pe înregistrare);
  - **În trepte** (Stepped) și **Bloc** (cu grupări);
  - **Pe coloane** (fișă: câmp sub câmp).
- [x] R8.3 **Etichete pe coli A4**, ca expertul de etichete din Access:
  - Presetări uzuale, cu mărimea etichetei, marginile colii și distanțele dintre etichete:
    - 2 × 7, cu etichete de 99,1 × 38,1 mm;
    - 3 × 7, de 63,5 × 38,1 mm;
    - 3 × 8, de 70 × 37 mm;
    - 2 × 4, de 105 × 74 mm.
  - „Personalizat”, cu toate mărimile în mm.
  - Opțiuni:
    - **„Începe de la eticheta nr. …”**, pentru coli folosite parțial;
    - **numărul de copii** pentru fiecare înregistrare;
    - ordinea pe rânduri sau pe coloane.
  - Conținutul etichetei se editează ca Detaliul, cu câmpuri, texte, expresii și cod de bare / QR din câmp.
  - Previzualizarea colii arată conturul etichetelor (conturul nu apare la tipărire).
- [x] R8.4 „Raport din lista afișată” dintr-o singură atingere: aspect tabelar cu câmpurile vizibile, grupat și sortat ca lista.
- [x] R8.5 Șabloanele de tabel (etapa 9.2) primesc câte un raport potrivit. Exemple: Cheltuieli → pe lună, cu totaluri; Facturi → factura cu liniile; Inventar → etichete.
- [x] **Teste:** `test/report-wizard.html` și `test/labels.html` (poziția etichetelor pe coală, „începe de la”, copii, mai multe coli).
- Făcut (11.12.2026): modulele noi `reportbuild.js` (machetele automate, fără interfață), `reportwizard.js` (expertul pe 6 pași și expertul de etichete), `labels.js` (presetările, geometria, „Personalizat”, dialogul) și `barcode.js` (Code 128 cu seturile B / C; QR propriu: octeți UTF-8, corecție M, versiunile 1–10, până la 213 octeți; verificat cu codurile de corecție cunoscute, informațiile de format / versiune și citirea înapoi în test). Casetele de câmp / calculate au „Afișează ca: Text / Cod de bare / Cod QR”, în orice raport. Expertul se deschide din Design („Raport nou”) și din listă (⋮ → „Rapoarte…”, unde sunt și „Raport din lista afișată” și „Etichete noi…”). La deschiderea etichetelor se aleg „Începe de la eticheta nr.”, copiile și pagina de probă cu contururi. Corectură în motor: pe prima pagină, Antetul paginii vine sub Antetul raportului, ca în Access. Detaliul pe mai multe coloane (R6.3) nu s-a făcut: etichetele acoperă acest caz.

### Faza R9 – Previzualizarea rapoartelor în aplicație

- [x] R9.1 Ecran de previzualizare: paginile ca imagini, glisare între pagini, apropiere cu două degete, „Potrivește”, „Pagina x din y” cu salt la o pagină.
- [x] R9.2 Generarea pe rând:
  - prima pagină se vede imediat, celelalte apar pe măsură ce sunt gata;
  - bara de progres are butonul „Oprește”;
  - în memorie stă câte o pagină desenată (ca acum).
- [x] R9.3 Din previzualizare: PDF, Tipărește, Trimite. Rapoartele se pot și „fixa” în meniul tabelului, pentru acces rapid.
- [x] R9.4 Ghidul de utilizare primește secțiunile „Rapoarte”, „Sortare și grupare” și „Etichete”.
- [x] **Teste:** `test/report-preview.html`.
- Făcut (11.12.2026): modulul nou `reportview.js`. Motorul anunță numărul paginilor după așezare (`onLayout`), fiecare pagină gata (`onPage`) și se poate opri între pagini (`stop`). Dialogul de deschidere are acum „Deschide”, iar raportul apare pe ecran, cu paginile pe măsură ce sunt gata. Sus: Tipărește, Trimite / salvează PDF și ⋮ cu „Fixează în meniul listei” (raportul fixat apare direct în ⋮ al listei). Jos: ‹ „1 din n” ›, −, „Potrivește”, +. Când pagina e apropiată, glisarea între pagini se oprește, iar pagina se mută cu degetul. După „Oprește”, paginile gata rămân și se pot tipări sau trimite. Editorul are „Previzualizare” (la etichete, cu contururile). Ghidul are secțiunile „Rapoarte”, „Sortare și grupare” și „Etichete”. Corectură: la sursele „Tot tabelul” și „O selecție salvată”, rândurile vin în ordinea adăugării.

### Faza R10 – Grafice în rapoarte și formulare (cu codul din R1)

- [x] R10.1 Controlul **Grafic** în orice secțiune de raport, ca în Access. Folosește un grafic salvat (R1.1) sau unul nou, făcut cu expertul din R2.2.
  - În Antet / Subsol raport arată toate înregistrările raportului.
  - În Antet / Subsol grupă arată **doar înregistrările grupei**: de exemplu, pe fiecare categorie, graficul ei pe luni.
  - Datele se calculează cu `charts.js` (R1.2), iar desenul cu ieșirea canvas din `chartdraw.js` (R1.3). Codul pentru grafice nu se duplică.
- [x] R10.2 Graficul în Antetul / Subsolul formularului (ieșirea SVG, interactivă), pe înregistrările listei din care s-a deschis formularul.
- [x] R10.3 În PDF, graficul intră ca imagine separată, la 200 dpi, clară la tipărire.
- [x] **Teste:** `test/report-charts.html`, care verifică și că raportul și ecranul „Grafice” dau aceleași valori pentru același grafic.

- Făcut (11.12.2026): elementul Grafic din raport se desenează cu `chartData` (din `charts.js`) pe rândurile contextului: tot raportul în Antet / Subsol raport, doar grupa în Antet / Subsol grupă, înregistrarea în Detaliu. Desenul vine din `chartdraw.js` (tema deschisă), ca imagine separată la 200 dpi. Dacă graficul salvat a fost șters, apare „#Eroare: graficul nu mai există”. În formular, graficul din Antet / Subsol arată rândurile listei din care s-a deschis formularul și se redesenează când se schimbă valorile. În editor, graficul are previzualizare reală, iar „Adaugă” are „Grafic nou (după un câmp)…”. Corectură în motor: când un rând se rupe între pagini, toate elementele de pe același rând trec împreună pe pagina următoare (eticheta „Total …” nu se mai desparte de sumă).

### Faza R11 – Pregătit pentru mai târziu (nu se face acum)

- Tipuri avansate:
  - combinat (coloane + linie pe axa a doua);
  - stivuit 100%;
  - dispersie (scatter);
  - histogramă;
  - Pareto;
  - cascadă (waterfall);
  - hartă calendar;
  - indicator (gauge);
  - linie de tendință.
- Panou de bord (dashboard): mai multe grafice și cifre-cheie pe un ecran, cu filtru comun.
- Grafice din mai multe tabele (ex. Facturi + Linii) prin subtabel sau prin valorile asociate.
- Calculul în fundal (Web Worker) pentru volume foarte mari.

## 6. Ghid, teste, fișiere

- `guide.js`: secțiunile noi se adaugă pe măsură ce sunt gata (R2.6, R5.5, R9.4).
- `sw.js`: modulele noi (`selections.js`, `aggregate.js`, `charts.js`, `chartdraw.js`, `expr.js`, `links.js`, `report.js`) se adaugă în `FILES`, iar `CACHE` se mărește.
- Formatul fișierelor de structură:
  - din R0–R1 primește `selections` și `charts`;
  - din R3 trece la `version: 3`, cu `sections`, `groups`, `sorts`, `labels` și subformularele legate (cu numele tabelelor, formularelor și câmpurilor);
  - fișierele cu versiunea 1–2 se deschid în continuare.

## 7. Riscuri și note tehnice

| Risc | Măsură |
|---|---|
| Grafic „profesionist” fără bibliotecă | Desenarea pornește de la o descriere comună, testată separat (date, axe, etichete). Tipurile se adaugă pe rând (R1.4, apoi R11). |
| Același grafic desenat diferit pe ecran și în PDF | O singură descriere a graficului, cu două ieșiri (SVG și canvas). Testul din R10 compară valorile. |
| Designul liber pe ecran mic e greu | Expertul pentru grafice, rapoarte și etichete, panoul „Structură”, săgețile și pozițiile în cifre. Designul se poate face și pe tabletă sau calculator: aplicația e aceeași. |
| Text în PDF ca imagine (nu se poate selecta sau căuta) | Rămâne ca acum, ca PDF-ul să arate exact ca pe ecran și să meargă cu orice font al telefonului. Calitatea înaltă (R6.4) face textul clar la tipărire. Textul vectorial ar cere fonturi încorporate (sute de KB); se poate studia separat. |
| Etichetele nu cad exact pe coală la tipărire | Tipărirea din PDF la „mărime reală” (fără „potrivire în pagină”). Ghidul explică asta. Există o pagină de probă cu contururile etichetelor, de tipărit pe hârtie obișnuită și pus peste coală. |
| Subformulare legate prin valori (nu prin id): valoarea legată se schimbă în master și copiii rămân „orfani” | Confirmarea din R5.6 arată numărul copiilor și propune actualizarea lor. „Verifică legăturile” găsește copiii fără master. |
| Subformulare încuibate sau circulare | Ciclurile sunt verificate la inserare, cu cel mult 3 niveluri (R3.3). |
| Subformulare / subrapoarte lente la multe înregistrări | Indexul pe valorile legate se construiește o dată pe deschidere (R3.3). Ținta: 10.000 de copii potriviți în sub 0,2 s. |
| `[Pages]` cere toată paginarea înaintea desenului | Două treceri (R6.2): măsurarea e rapidă (fără desen), iar desenul se face o pagină odată. |
| Rapoarte foarte lungi (mii de pagini) pe telefon | Bara de progres cu „Oprește”, o pagină în memorie, avertisment peste ~300 de pagini. |
| Trecerea machetelor existente | Testele compară fișa veche cu cea nouă. Machetele vechi se păstrează în fișierul de structură până la confirmarea noului format. |

## 8. Corecturi și cerințe noi (după terminarea fazelor R0–R11, cerute pe 11.12.2026)

- [x] C1 **„nullnullnull” în lista valorilor din alt tabel.** Când textul scris în căsuță este exact una dintre valori (ex. „Coros Irina”), sub valoare apare „nullnullnull”.
  - Cauza: în `inputs.js` (`attachLookup` → `open`), `box.replaceChildren(...)` primește trei `null` (mesajul „Nicio valoare găsită”, „Adaugă …” și „încă N valori”, care nu se aplică), iar DOM-ul le scrie ca text „null”.
  - Corectura: elementele `null` se scot înainte (`.filter(Boolean)`). Se verifică și celelalte apeluri `replaceChildren` / `append` cu valori opționale. Test: valoarea exactă nu mai lasă text în plus.
  - Făcut (11.12.2026, înainte de R6, la cerere): aceeași greșeală era în încă 4 locuri, corectate și ele: butoanele expertului de grafice (la primul și ultimul pas), un rând din Design (valori din alt tabel), alegerea doar de citit (afișa „Roșunull”) și lista perechilor de legături (la 3 perechi). Test: `test/lookup-list.html`.
- [x] C2 **Coșul de gunoi (înregistrări șterse, de restabilit):**
  - ștergerea mută înregistrarea (cu fișierele ei și rândurile subtabelelor) în coș, nu o șterge definitiv;
  - ecranul „Coș de gunoi” (din meniul colecției și din meniul principal): lista celor șterse, cu tabelul, data ștergerii și un rezumat; căutare; „Restabilește” și „Șterge definitiv”, pe una sau pe mai multe; „Golește coșul”;
  - restabilirea pune înregistrarea înapoi cu același id (legăturile, subformularele și valorile din alt tabel funcționează din nou); dacă tabelul a fost șters între timp, se spune și se oferă alegerea altui tabel cu aceleași câmpuri sau renunțarea;
  - ștergerea unui tabel întreg sau a unei colecții ajunge și ea în coș;
  - golirea automată după 30 de zile (setare: 7 / 30 / 90 de zile / niciodată), cu spațiul ocupat afișat;
  - „Anulează” din mesajul de după ștergere restabilește imediat;
  - copia de siguranță și Drive-ul nu includ coșul (sau îl includ opțional).
  - Făcut (11.12.2026): modulul nou `trash.js` și depozitul `cos` în baza de date (versiunea 4). Fiecare înregistrare ștearsă e o intrare în coș, cu rândurile din subtabele și imaginile ei; tabelele (cu subtabelele) și colecțiile sunt intrări separate. Mutarea și restabilirea se fac într-o singură tranzacție. Ecranul `#/cos` (din ⋮ al ecranului Colecții, cu numărul elementelor) și `#/cos/<colecție>` (din meniul colecției) are căutare, alegerea mai multora, Restabilește / Șterge definitiv, iar în ⋮ „Golește coșul” și „Golirea automată…” (7 / 30 / 90 de zile / niciodată, implicit 30, la pornire). Sus se vede spațiul ocupat. La restabilire: dacă tabelul e și el în coș, se restabilește odată cu înregistrarea; dacă a fost șters definitiv, se alege alt tabel cu aceleași câmpuri (cele cu valori), cu valorile mutate după numele câmpurilor; rândul de subtabel fără înregistrarea principală se restabilește doar împreună cu ea; colecția sau tabelul cu nume existent primește „(2)”. Copiile de siguranță nu includ coșul (varianta opțională nu s-a făcut). Amprenta colecției se uită abia la ștergerea definitivă. Ștergerea unui câmp Subtabel din Design rămâne definitivă. Test: `test/trash.html`.
- [x] C3 **Glisare laterală în formularul simplu (Single Form):** glisarea spre stânga trece la înregistrarea următoare, spre dreapta la cea anterioară, ca butoanele Următor / Anterior (cu salvarea modificărilor, ca acum).
  - Pragul: o deplasare orizontală clară (ex. ≥ 60 px și mai mare decât cea verticală), ca derularea paginii să nu fie afectată.
  - Nu pornește din căsuțele de text în timp ce selectezi text, din grafice, din subformulare (care au „‹ ›” proprii) sau din zonele care se derulează lateral.
  - O animație scurtă de alunecare. La prima sau ultima înregistrare, o mică „opritoare” elastică.
  - Făcut (11.12.2026): glisarea exista deja, dar doar pe mijlocul formularului (prag 80 px, fără animație). Acum merge pe tot formularul (Antet, Detaliu, Subsol), cu excepția barei de jos. Formularul urmează degetul după ce mișcarea e clar orizontală. Pragul e de 60 px. La capete, rezistența e de cel mult 40 px, apoi formularul revine. Înregistrarea nouă intră din partea glisării (fără animație dacă telefonul cere mișcare redusă). Dacă salvarea nu merge (de ex. un câmp necesar gol), formularul revine la loc. Glisarea nu pornește din căsuțele de scris, listele, pânzele (semnătura), subformulare, grafice, zonele derulate lateral sau când e text selectat. Ghidul o pomenește la „Lista înregistrărilor”. Test: `test/form-swipe.html`.
- [x] C4 **Punctele ⋮ din barele secțiunilor nu se văd (editorul de rapoarte).** În macheta de tipărire barele sunt gri-deschis (`#eef1f5`), dar butoanele lor au culoarea textului din tema întunecată (aproape alb), așa că ⋮ și săgeata „strânge / deschide” sunt invizibile. Se apasă doar pe ghicite, la marginea din dreapta.
  - Corectura: în macheta de tipărire, butoanele barelor primesc culoarea textului de pe pagină (închisă). În editorul de formulare (tema aplicației) se văd deja; se verifică și pe tema deschisă.
- [x] C5 **Barele secțiunilor la jumătate din înălțime** (acum 38 px → ~20 px), în ambele editoare.
  - Butoanele (săgeata, ⋮) se desenează mai mici, dar zona lor de atingere rămâne de 44 px. Ea iese peste marginile barei, fără să mărească bara, ca să se nimerească la fel de ușor.
  - Numele secțiunii și numărul elementelor rămân pe un rând, cu litere de 12 px.
- [x] C6 **Derularea editorului cu două degete.** Problema are trei părți:
  - elementele machetei preiau orice atingere (`touch-action: none`), ca să poată fi trase. Când machetele au casete late (ex. raportul tabelar), aproape toată suprafața e acoperită de elemente, iar un deget pus pe ele mută elementul, nu derulează;
  - zona machetei are înălțimea ei și se derulează în interior; când ajunge la capăt, derularea nu trece mai departe la pagină (`overscroll-behavior: contain`), deci proprietățile elementului ales, aflate sub machetă, nu se pot aduce pe ecran;
  - același lucru în editorul de formulare și în cel de etichete (același modul, `sectioneditor.js`).

  Corectura:
  - **două degete pe machetă derulează**: în orice parte (și pe elemente), mutarea cu două degete derulează zona machetei. Când zona ajunge la capăt, derularea continuă cu pagina, deci se ajunge la proprietăți. Dacă primul deget începuse să tragă un element, mutarea lui se anulează (elementul revine) când apare al doilea deget;
  - **un deget pe un loc gol** (grila, fără element) derulează ca acum, iar la capătul machetei derularea trece la pagină (fără `contain` pe verticală);
  - indiciul de sub machetă spune „două degete derulează”.
- **Alte locuri verificate:**
  - lista subformularului în formular (`.lsub-b`, max. 45% din ecran) are același `contain`: la capătul listei, derularea nu trece la pagină. Se scoate pe verticală, ca la editor;
  - semnătura (220 px, fără derulare), mânerele de tragere din Design și previzualizarea rapoartelor (are deja glisare și două degete) nu au problema.
- **Teste:** `test/editor-sections.html` primește:
  - culoarea butoanelor barei pe pagina de tipărire (contrast suficient);
  - înălțimea barei;
  - două degete pe un element: zona se derulează, elementul nu se mută;
  - derularea continuă la pagină la capătul zonei.
  - Făcut (11.12.2026):
    - **C4:** pe pagina de tipărire, butoanele barelor sunt închise la culoare (contrast 13:1).
    - **C5:** barele au 22 px în loc de 38 px, cu litere de 12 px. Zona de atingere a butoanelor iese puțin peste bară.
    - **C6, derularea cu două degete:** două degete, oriunde pe machetă, derulează zona, iar la capătul ei continuă cu pagina. Tragerea începută cu primul deget se anulează. Zona machetei și lista subformularului nu mai opresc derularea paginii pe verticală.
    - **C6, deselectarea:** atingerea unui loc gol deselectează acum la atingerea scurtă (click), nu la apăsare. Altfel desenul se refăcea sub degete și derularea se oprea.
    - Indiciul de sub machetă pomenește cele două degete.
    - Test: `test/editor-touch.html`. `editor-sections` și `report-charts` aleg secțiunea prin click.
- [x] C7 **„Pagină nouă: Nu” pe Detaliu nu are efect când sursa e „O fișă pe înregistrare”.** Cu această sursă, fiecare înregistrare e un raport separat și începe pe o pagină nouă. Editorul nu spunea asta, așa că setarea părea că nu merge.
  - Făcut (11.12.2026): proprietățile secțiunilor raportului au acum un avertisment: „Sursa raportului este «O fișă pe înregistrare»…”. El arată ce sursă trebuie aleasă și are butonul „Schimbă sursa…”, care deschide alegerea sursei.
  - Motorul a fost verificat cu sursele „Tot tabelul” și „Lista afișată acum”, cu grupare, cod QR și „Poate scădea”: înregistrările vin una sub alta. Test: `test/editor-touch.html`.
- [x] C8 **Bara de unelte a editoarelor (formular, raport, etichete) doar cu iconițe.** Înainte avea butoane cu text, într-un rând care se derula lateral, fără bară de derulare: pe calculator, butoanele din dreapta nu se puteau vedea.
  - Făcut (11.12.2026): butoanele au doar iconița, iar numele apare la trecerea mouse-ului (`title`) și e citit de cititorul de ecran. Bara trece pe al doilea rând dacă nu încape. Iconițe noi, ca fiecare buton să aibă alta:
    - Structură: straturi;
    - Selectează mai multe: două casete bifate;
    - Lipește: clipboard;
    - Etichete: etichetă;
    - Generează: baghetă;
    - Micșorează / Mărește: lupă cu − / +.
  - Testele găsesc butoanele după nume (`aria-label`). `test/editor-touch.html` verifică iconițele diferite și că toate butoanele încap pe ecran.
- [x] C9 **Calculator lângă câmpurile numerice** (cerut pe 11.12.2026; se face după G1):
  - **Proprietatea:** în Design, la câmpurile Număr întreg, Număr zecimal și Monedă, grupa „Afișare” primește comutatorul „Calculator lângă câmp” (implicit oprit). Se salvează în structură (`f.calc`), ca celelalte proprietăți.
  - **Butonul:** în formular, lângă căsuța câmpului apare iconița unui calculator, cu ținta de cel puțin 44 × 44 px. Nu apare la câmpurile doar de citit și nici la cele calculate (formulă, numerotare automată).
  - **Calculatorul** se deschide ca panou de jos, cu valoarea din câmp ca punct de pornire. Are:
    - tastele 0–9, virgula zecimală, + − × ÷, %, paranteze, ⌫, C;
    - rândul cu expresia scrisă și rezultatul parțial, actualizat pe loc (ex. „125,50 + 3 × 12 = 161,50”);
    - pe calculator, tastatura (cifre, operatori, Enter = rezultat, Esc = închide).

    Calculul folosește un analizor propriu, fără `eval`, cu ordinea operațiilor corectă.
  - **„Pune în câmp”** scrie rezultatul în căsuță, rotunjit la zecimalele câmpului (întreg la Număr întreg). Respectă minimul / maximul câmpului și altfel arată mesajul de validare obișnuit. Modificarea se salvează ca orice schimbare din formular (Anulează / Salvează). „Renunță” nu schimbă nimic.
  - **Unde:**
    - în formularul simplu și în cel continuu;
    - în căsuțele câmpurilor numerice din subformulare;
    - la editarea direct în listă (dacă e pornită), lângă căsuța care se deschide.
  - **Teste:** `test/calculator.html`:
    - calculele (ordinea operațiilor, procentul, paranteze, împărțirea la zero ca eroare, virgula românească);
    - rotunjirea la zecimalele câmpului;
    - butonul apare doar când proprietatea e pornită;
    - „Pune în câmp” schimbă valoarea, „Renunță” nu.
  - **Făcut (11.12.2026):**
    - `js/calc.js` (analizorul și panoul); butonul e în `inputs.js`, deci apare oriunde se completează câmpul: formularul, înregistrările din subformulare (se deschid tot ca formular) și editarea din listă;
    - formularul continuu deschide înregistrarea în formular, așa că folosește același buton;
    - procentul: „a + b%” = a + a × b / 100, „a × b%” = a × b / 100;
    - peste minim / maxim, calculatorul avertizează; la salvare apare mesajul de validare obișnuit;
    - `test/calculator.html`: 48 de verificări.
