# Unde am rămas (14.12.2026, verificarea pe telefon: runda 1 OK, urmează runda 2)

## De unde continuăm

- **De făcut mai târziu (cerere din 14.12.2026): dictarea vocală în câmpurile de text.** Un buton opțional cu microfon lângă câmpurile de text (Text, Text lung), pornit din Design → câmp → Afișare (ca „Calculator lângă câmp”). Atingerea pornește recunoașterea vocii în română (`SpeechRecognition` / `webkitSpeechRecognition`, `lang: 'ro-RO'`); textul dictat se adaugă la cursor; se oprește la a doua atingere sau la pauză. Unde browserul nu are recunoaștere vocală, butonul nu apare (tastatura telefonului are oricum microfon). Valabil în formularul înregistrării, în editarea din listă și în formularele pe secțiuni. Comanda: „facem dictarea vocală”. Se face după ce se încheie verificarea pe telefon sau când o ceri.
- **R11 e încheiat (14.12.2026):** G0–G6 sunt gata și trimise în GitHub (G6 = commit `8a0b99d`). G7 (Web Worker) nu e necesar: toate măsurătorile au fost sub prag.
- **În lucru: verificarea pe telefon**, pe runde, după [VERIFICARE-TELEFON.md](VERIFICARE-TELEFON.md) (runda 1, editorul de machete, e OK; **urmează runda 2, graficele și panourile de bord**; comanda: „continuăm verificarea pe telefon”). Problemele găsite se trec în tabelul de la finalul fișierului. Pe scurt, de încercat:
  - formularele și rapoartele pe secțiuni, subformularele / subrapoartele, previzualizarea și PDF-ul;
  - tipurile noi de grafice (combinat, dispersie, histogramă, Pareto, cascadă, indicator, hartă calendar);
  - panourile de bord (filtrul de perioadă, PNG, PDF);
  - G6: în Facturi → Grafice → ⋮ → „Grafic pe Linii…”; în Cheltuieli, gruparea după un câmp din Furnizori (la Categorie, grupa „Din Furnizori, prin Furnizor”); atingerea unei bare → „Vezi înregistrările”;
  - corecturile de azi: confirmarea „Continuă editarea” / „Renunță la modificări” și meniurile fără comenzile dublate (vezi mai jos);
  - editorul de machete: „?” la indicații, marginea secțiunii prinsă, marginile pe laturi din „Grilă”, adâncimea (în față / în spate) și bara de iconuri a stilului (pătratele de culoare).
- **Corecturi făcute după R11 (14.12.2026), trimise în GitHub:**
  - `b64a9af`: confirmarea la ieșirea din formularul înregistrării și din expertul graficului nu mai are două butoane „Renunță”. Acum are „Continuă editarea” (negru) și „Renunță la modificări” / „Renunță la înregistrare” (roșu). `confirmBox` primește textul butonului de închidere (al patrulea parametru).
  - `1d8fee0`: comenzile dublate (buton + meniu pe același ecran) au fost scoase din meniuri, după confirmarea fiecăreia:
    - pe graficul deschis: „Imagine PNG” și „Modifică (expertul)” din ⋮;
    - în ecranul Grafice: „Grafic nou…” din ⋮ și „Deschide” din ⋮ al cardului;
    - în modul selecție al listei: „Partajează ca text” și „Selectează tot / Deselectează tot” din ⋮;
    - în previzualizarea raportului: „Tipărește” și „Trimite / salvează PDF” din „Mai multe”;
    - în lista formularelor și a machetelor: „Editează macheta” din ⋮.
  - `281593c`: în lista înregistrărilor, „Selectează înregistrări…” a fost scos din ⋮ (în selecție se intră ținând apăsat pe o înregistrare).
  - `3598777`: previzualizarea unui raport salvat (deschis din listă sau din cardul tabelului) are butonul „Design”, care deschide macheta în editor.
  - `dbc1709`: indicațiile de utilizare lungi sunt sub un „?” lângă titlul zonei (Design, expertul de grafic, editorul de machete, Sortare și grupare, etichete, expertul de raport etc.).
  - `8df8e3d`: în editorul de machete se vede când ai prins marginea unei secțiuni (mânerul colorat, conturul punctat, eticheta „Detaliu: 84 mm” / „… rânduri”).
  - `5f054bb`, pentru formulare și rapoarte:
    - marginile pe laturi în „Grilă” (raport în mm, implicit 12; formular în px, implicit 0); `fm.margins` = număr sau `{ t, r, b, l }` (`marginsOf` în `formview.js`);
    - adâncimea elementelor (`it.z`; Adu în față, Un nivel mai în față / în spate, Trimite în spate), desenată în ordinea (z, rând, coloană) în editor, în formular și în raport (`stackOrder` / `zOf`);
    - stilul ca bară de iconuri în grupe: mărime, B / I, culorile ca pătrate, alinierea textului doar cu iconuri; Mută și Adâncime cu iconuri; alinierea între mai multe elemente cu iconuri; testul `test/editor-tools.html`.
  - `577d8de` (găsit la verificarea pe telefon): imaginile din raport (fotografii, logo, grafice) respectă adâncimea: un câmp pus în fața unei imagini se vede peste ea (imaginea acoperită rămâne doar pe pagină; cea de deasupra merge separat în PDF, la rezoluție mare; `pageImages` / `P.cover` în `report.js`). În editorul de rapoarte, casetele fără fond sunt transparente, ca la tipărire. Verificat pe telefon: merge.
  - `0dc3eea`: [VERIFICARE-TELEFON.md](VERIFICARE-TELEFON.md) cu rundele verificării și tabelul problemelor găsite.
  - **Păstrat intenționat:** Renunță / Salvează apar și sus, și în bara de jos a formularului înregistrării (sus sunt la îndemână când tastatura acoperă bara de jos).
- **Întrebări rămase deschise:**
  - cele două texte „Nume” suprapuse din raportul tău (de lămurit cu o captură);
  - al doilea filtru comun al panoului (§5 din plan-r11.md);
  - dacă se scoate și „Alege înregistrările de salvat…” din ⋮ → „Selecții salvate…” (pornește tot selecția, dar spune că urmează ⋮ → Salvează ca selecție; deocamdată rămâne).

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
- **R11 e încheiat (14.12.2026):** G0–G6 și corecturile C4–C9 (C9 = calculatorul lângă câmpurile numerice) sunt gata și trimise în GitHub. G7 nu e necesar. Module noi: `js/calc.js`, `js/dashmodel.js`, `js/dashboard.js`, `js/chartfields.js` (câmpurile din alte tabele în grafice).
- **GitHub:** totul e trimis (ultimele: `038ae93` opțiunile Design primele în meniuri; salvarea câmpului din Design fără „Ieși fără salvare” după o salvare reușită, `test/field-save.html`).
- **Toate testele trec:** `bash test/run-tests.sh` → R=0 (57 de pagini, 1363 verificări).
- **`sw.js` CACHE:** `colectii-v73`.
- **Pe calculatorul de acasă (Windows)** s-au instalat Node.js LTS și Python 3.12 pentru teste. Dacă terminalul nu le găsește încă, adaugă în PATH `C:\Program Files\nodejs` și `%LOCALAPPDATA%\Programs\Python\Python312` (sau redeschide VS Code).

## Ce urmează

- **R11 – extinderile graficelor (încheiat)**, după planul aprobat [plan-r11.md](plan-r11.md). Deciziile: ordinea G0 → G7, panoul de bord pe colecție, toate tipurile.
  - **G0 e gata:** măsurarea vitezei (`test/chart-speed.html`) și cheile de grupare calculate o singură dată pentru fiecare valoare. Totul e sub prag, deci G7 (Web Worker) nu se face acum; se reverifică la G5.
  - **Între G0 și G1 s-au făcut corecturile C4–C6** (§8 din plan-etapa3.md): punctele ⋮ vizibile pe barele raportului, barele la jumătate, derularea editorului cu două degete.
  - **G1 e gata:** a doua axă, graficul combinat (coloane + linie) și linia de tendință (liniară, medie mobilă 3 / 6 / 12).
  - **C9 e gata:** calculatorul lângă câmpurile numerice (§8 din plan-etapa3.md).
  - **G2 e gata:** dispersia (cu bule, culoare și tendința cu R²) și histograma.
  - **G3 e gata:** Pareto (cu pragul de 80 %) și cascada (cu „scade din total”).
  - **G4 e gata:** indicatorul cu țintă și benzi, harta calendar.
  - **G5 e gata:** panourile de bord (pe colecție, cu filtrul de perioadă, PNG și PDF). Al doilea filtru (câmpul comun) a trecut în §5 din plan-r11.md.
  - **G6 e gata:** grafice din mai multe tabele (câmpurile înregistrării principale și ale tabelului legat prin „valori din alt tabel”). Câmpurile din alte tabele apar la Categorie, Serii, Perioadă, data calendarului și axa X a dispersiei, dar nu la Valori (suma unui câmp al facturii s-ar aduna o dată pe fiecare linie).
  - **G7 nu se face:** măsurătorile din G0 și G5 au rămas sub prag.
- **Acum:** verificarea pe telefon a Etapei 3 și a lui R11. Lucrurile lăsate deoparte rămân la cerere:
  - coșul de gunoi inclus opțional în copiile de siguranță;
  - Detaliul pe mai multe coloane în rapoarte (R6.3);
  - text selectabil în PDF;
  - ștergerea unui câmp Subtabel din Design să treacă prin coș.
- **3.16 rămâne amânat:** scanarea cu camera pe iPhone.

## Reguli de lucru

- **Planul:** se execută punct cu punct, iar după fiecare fază se cere aprobarea („continua” / „go”).
- **Butoanele de format din editor:** iconuri în grupe încadrate (`pbtn` / `tgroup` în `sectioneditor.js`), cu numele în `aria-label` și `title`; culorile ca pătrate `input.fe-sw`.
- **Indicațiile de utilizare:** cele lungi stau sub un „?” lângă titlul zonei (`helpPair` / `helpTitle` / `modal({ help })` / `helpAction` în `ui.js`); avertismentele, stările și textele de un rând rămân la vedere.
- **Butoanele:** o fereastră de confirmare nu are două butoane cu același text; o comandă care are buton pe ecran nu se repetă în meniul ⋮ al aceluiași ecran.
- **Commit:** doar cu toate testele trecute (R=0). Mesajele de commit sunt în română și se termină cu `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **`sw.js`:** la fiecare modificare se mărește `CACHE`, iar fișierele JS noi se adaugă în `FILES`.
- **Testele:**
  - la rularea completă, paginile cu interfață (ex. `cards`, `undo`, `editor-sections`, `subform-link`, `sections`, `selections`, `rows`, `forms`, `tableref`) pică uneori din încărcare lentă; rulate separat, trec;
  - sunt pagini `test/*.html` rulate în Edge fără fereastră;
  - `--shot` salvează capturi în `test/shots/`;
  - paginile temporare `test/zz-*.html` se șterg după verificare;
  - pagina de test începe cu `<pre id="out">rulează…</pre>`: scriptul așteaptă până când textul nu mai începe cu „rulează”;
  - textele verificărilor nu trebuie să conțină „rulează”, nici în alte cuvinte (ex. „derulează”), pentru că scriptul tratează textul ca test neterminat.
