# Unde am rămas (11.12.2026, după Etapa 3)

## Stare

- **Planul este terminat:** fazele 0–10 din [plan.md](plan.md) și fazele E0–E9 din [plan-etapa2.md](plan-etapa2.md).
  - Ultimele făcute: 10.5 (ghidul de utilizare, `js/guide.js`), 10.3 (testul de volum `test/volume.html`; căutare mai rapidă; copia în Drive și restaurarea pe bucăți).
  - 10.1–10.3 au fost verificate pe telefon pe 11.12.2026: totul merge.
- **Rămâne parțial doar 3.16:** scanarea codurilor de bare / QR cu camera pe iPhone (acolo deocamdată se introduc de mână). Amânată: nu există un iPhone pentru probă.
- **Etapa 3 e încheiată (11.12.2026):** toate fazele R0–R10 și corecturile C1–C3 din [plan-etapa3.md](plan-etapa3.md) sunt gata și trimise în GitHub (`main` = `2e25b19`). Ce cuprinde:
  - R0–R2: selecțiile salvate, gruparea pe niveluri, graficele (modelul, desenarea, ecranul Grafice);
  - R3–R6: formularele și rapoartele pe secțiuni ca în Access, expresiile, formularul continuu, subformularele / subrapoartele legate, motorul de paginare;
  - R7–R9: Sortare și grupare, expertul de raport, etichetele cu cod de bare / QR, previzualizarea pe ecran;
  - R10: graficele în rapoarte și formulare;
  - C1: corectura „nullnullnull”;
  - C2: coșul de gunoi (baza de date e la versiunea 4, cu depozitul `cos`);
  - C3: glisarea în formular.
- **R11 nu s-a făcut**, intenționat („pregătit pentru mai târziu”).
- **Toate testele trec:** `bash test/run-tests.sh` → R=0 (49 de pagini).
- **`sw.js` CACHE:** `colectii-v52`.
- **Pe calculatorul de acasă (Windows)** s-au instalat Node.js LTS și Python 3.12 pentru teste. Dacă terminalul nu le găsește încă, adaugă în PATH `C:\Program Files\nodejs` și `%LOCALAPPDATA%\Programs\Python\Python312` (sau redeschide VS Code).

## Ce urmează (de ales)

Nu există încă un plan aprobat pentru pasul următor. Variantele, în ordinea recomandată:

1. **Verificarea pe telefon a Etapei 3:** formulare și rapoarte pe secțiuni, expertul de raport, etichetele tipărite pe o coală reală (la „mărime reală”), codurile QR / de bare citite cu un telefon, previzualizarea (glisare, două degete), graficele în rapoarte, coșul de gunoi, glisarea în formular. Ce iese la probă devine o listă de corecturi (C4, C5…).
2. **R11 – extinderi ale graficelor** (din [plan-etapa3.md](plan-etapa3.md)), de ales ce și în ce ordine:
   - tipuri noi: combinat (coloane + linie pe axa a doua), stivuit 100%, dispersie, histogramă, Pareto, cascadă, hartă calendar, indicator, linie de tendință;
   - panou de bord (mai multe grafice și cifre-cheie pe un ecran, cu filtru comun);
   - grafice din mai multe tabele (ex. Facturi + Linii);
   - calculul în fundal (Web Worker) pentru volume foarte mari.
3. **Lucruri lăsate deoparte pe parcurs**, care se pot face la cerere:
   - coșul de gunoi inclus opțional în copiile de siguranță (C2 a făcut doar varianta fără coș);
   - Detaliul pe mai multe coloane în rapoarte (R6.3; etichetele acoperă deocamdată acest caz);
   - text vectorial (selectabil) în PDF, în loc de imagine: cere fonturi încorporate, de studiat separat;
   - ștergerea unui câmp Subtabel din Design să treacă și ea prin coș (acum e definitivă).
4. **3.16 rămâne amânat:** scanarea cu camera pe iPhone, până există un iPhone pentru probă.

Pentru orice variantă nouă: întâi un plan scurt (fișier `plan-*.md`), aprobat, apoi execuția pe faze, ca până acum.

## Reguli de lucru

- **Planul:** se execută punct cu punct, iar după fiecare fază se cere aprobarea („continua” / „go”).
- **Commit:** doar cu toate testele trecute (R=0). Mesajele de commit sunt în română și se termină cu `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **`sw.js`:** la fiecare modificare se mărește `CACHE`, iar fișierele JS noi se adaugă în `FILES`.
- **Testele:**
  - la rularea completă, paginile cu interfață (ex. `cards`, `undo`, `editor-sections`, `subform-link`) pică uneori din încărcare lentă; rulate separat, trec;
  - sunt pagini `test/*.html` rulate în Edge fără fereastră;
  - `--shot` salvează capturi în `test/shots/`;
  - paginile temporare `test/zz-*.html` se șterg după verificare;
  - pagina de test începe cu `<pre id="out">rulează…</pre>`: scriptul așteaptă până când textul nu mai începe cu „rulează”;
  - textele verificărilor nu trebuie să conțină cuvântul „rulează”, pe care scriptul îl tratează ca test neterminat.
