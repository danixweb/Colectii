# Unde am rămas (11.12.2026)

## Stare

- **Etapa 2 este terminată** ([plan-etapa2.md](plan-etapa2.md)): fazele E0–E9.
- **Din [plan.md](plan.md) sunt făcute 9.2, 9.3, 10.4 și 10.5.**
  - 9.2: 7 șabloane predefinite.
  - 9.3: „Salvează ca șablon…”.
  - 10.4: înlocuit de copia automată în Google Drive.
  - 10.5: ecranul „Ghid de utilizare” (meniul ⋮ din Colecții), în `js/guide.js`.
- **Toate testele trec:** `bash test/run-tests.sh` → R=0 (30 de pagini).
- **`sw.js` CACHE:** `colectii-v35`.
- **Pe calculatorul de acasă (Windows)** s-au instalat Node.js LTS și Python 3.12 pentru teste. Dacă terminalul nu le găsește încă, adaugă în PATH `C:\Program Files\nodejs` și `%LOCALAPPDATA%\Programs\Python\Python312` (sau redeschide VS Code).

## De verificat pe telefon (după urcarea pe GitHub)

- **Ghidul de utilizare:** ⋮ → „Ghid de utilizare”; textele se pot corecta în `js/guide.js`.
- **Editorul de formulare:** grila nu mai e acoperită de bară, colțul mărește câmpul, iar câmpurile de dedesubt sunt împinse în jos. Dacă grila tot apare acoperită, trimite o captură de ecran.
- **Butonul Renunță** (✕) în formularul înregistrării.
- **Proba reală cu Google Drive:**
  1. Pe un card de colecție: ⋮ → „Salvează în Google Drive”.
  2. Apoi „Restaurează din Google Drive…” → ca colecție nouă.

  Condiții: în Google Cloud Console, originea `https://danixweb.github.io` trebuie trecută la Client ID, iar contul tău trebuie să fie în „Test users” (vezi [GOOGLE-DRIVE.md](GOOGLE-DRIVE.md)).

## Rămas din plan

- **10.1** Testare pe Android (Chrome) și iPhone (Safari), inclusiv amprenta / Face ID (E9.3).
- **10.2** Testare instalare PWA și funcționare offline.
- **10.3** Volum mare: partea automată e făcută (`test/volume.html`, 10 000 de înregistrări + 300 de imagini, toate operațiile sub 5 s pe calculator; căutarea și exporturile sunt de ~3–4 ori mai rapide după corectura din `fmtNum`). Rămâne proba pe telefon. Copia pentru Drive și „Salvează datele” se construiesc pe bucăți, iar restaurarea din Drive și deschiderea fișierelor se citesc tot pe bucăți (imaginile una câte una, `readJsonBlob`); copia automată verifică schimbările fără să citească imaginile. Corectat: lista se oprea uneori la primele 60 de înregistrări după o derulare rapidă.

## Reguli de lucru

- **Planul:** se execută punct cu punct, iar după fiecare fază se cere aprobarea („continua” / „go”).
- **Commit:** doar cu toate testele trecute (R=0). Mesajele de commit sunt în română și se termină cu `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **`sw.js`:** la fiecare modificare se mărește `CACHE`, iar fișierele JS noi se adaugă în `FILES`.
- **Testele:**
  - sunt pagini `test/*.html` rulate în Edge fără fereastră;
  - `--shot` salvează capturi în `test/shots/`;
  - paginile temporare `test/zz-*.html` se șterg după verificare;
  - textele verificărilor nu trebuie să conțină cuvântul „rulează”, pe care scriptul îl tratează ca test neterminat.
