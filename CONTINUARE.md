# Unde am rămas (11.12.2026)

## Stare

- **Planul este terminat:** fazele 0–10 din [plan.md](plan.md) și fazele E0–E9 din [plan-etapa2.md](plan-etapa2.md).
  - Ultimele făcute: 10.5 (ghidul de utilizare, `js/guide.js`), 10.3 (testul de volum `test/volume.html`; căutare mai rapidă; copia în Drive și restaurarea pe bucăți).
  - 10.1–10.3 au fost verificate pe telefon pe 11.12.2026: totul merge.
- **Rămâne parțial doar 3.16:** scanarea codurilor de bare / QR cu camera pe iPhone (acolo deocamdată se introduc de mână). Amânată: nu există un iPhone pentru probă.
- **Etapa 3 – planul e aprobat (11.12.2026); R0–R2 sunt gata (selecții, grupare, grafice: modelul, desenarea și ecranul Grafice), R3–R6 sunt gata (machetele pe secțiuni, expresiile, legăturile subformularelor, editorul pe secțiuni, formularele cu Antet / Subsol, formularul continuu, subformularul legat, rapoartele cu motorul de paginare și subrapoartele), R7 e gata (panoul Sortare și grupare, totalurile rapide), R8 e gata (expertul de raport, aspectele, etichetele cu cod de bare / QR, raportul din listă, rapoartele din șabloane), R9 e gata (previzualizarea rapoartelor pe ecran, rapoartele fixate în meniul listei, ghidul), R10 e gata (graficele în rapoarte și formulare). R11 nu se face acum, deci urmează corecturile din §8 a planului (C1 „nullnullnull”, C2 coșul de gunoi și C3 glisarea în formular sunt gata: Etapa 3 e încheiată; R11 rămâne pentru mai târziu):** [plan-etapa3.md](plan-etapa3.md). Ordinea: fundația graficelor (selecții, grupare) → grafice → formulare și rapoarte pe secțiuni ca în Access (cu etichete pe coli A4) → grafice în rapoarte.
- **Toate testele trec:** `bash test/run-tests.sh` → R=0 (49 de pagini).
- **`sw.js` CACHE:** `colectii-v52`.
- **Pe calculatorul de acasă (Windows)** s-au instalat Node.js LTS și Python 3.12 pentru teste. Dacă terminalul nu le găsește încă, adaugă în PATH `C:\Program Files\nodejs` și `%LOCALAPPDATA%\Programs\Python\Python312` (sau redeschide VS Code).

## Reguli de lucru

- **Planul:** se execută punct cu punct, iar după fiecare fază se cere aprobarea („continua” / „go”).
- **Commit:** doar cu toate testele trecute (R=0). Mesajele de commit sunt în română și se termină cu `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **`sw.js`:** la fiecare modificare se mărește `CACHE`, iar fișierele JS noi se adaugă în `FILES`.
- **Testele:**
  - la rularea completă, paginile cu interfață (ex. `cards`, `undo`, `editor-sections`) pică uneori din încărcare lentă; rulate separat, trec;
  - sunt pagini `test/*.html` rulate în Edge fără fereastră;
  - `--shot` salvează capturi în `test/shots/`;
  - paginile temporare `test/zz-*.html` se șterg după verificare;
  - textele verificărilor nu trebuie să conțină cuvântul „rulează”, pe care scriptul îl tratează ca test neterminat.
