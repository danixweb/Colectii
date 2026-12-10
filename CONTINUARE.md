# Unde am rămas (10.12.2026)

## Stare

- **Etapa 2 este terminată** ([plan-etapa2.md](plan-etapa2.md)): fazele E0–E9.
- **Din [plan.md](plan.md) sunt făcute 9.2, 9.3 și 10.4.**
  - 9.2: 7 șabloane predefinite.
  - 9.3: „Salvează ca șablon…”.
  - 10.4: înlocuit de copia automată în Google Drive.
- **Ultimul commit de cod:** `8642f18`.
- **Toate testele trec:** `bash test/run-tests.sh` → R=0 (26 de pagini).
- **`sw.js` CACHE:** `colectii-v31`.

## De făcut întâi mâine

1. **Urcarea pe GitHub.** Ultimele 3 commit-uri (`cc6f19e`, `8642f18` și acest fișier) **nu sunt încă urcate**: `git push` a fost blocat de permisiuni. Ai două variante:
   - rulezi `git push` în terminal;
   - adaugi o regulă de permisiune, ca să-l pot rula eu.

   Până atunci, pe https://danixweb.github.io/Colectii/ nu apar șabloanele, nici corecturile editorului de formulare, nici butonul Renunță.
2. **Verificări pe telefon, după urcare:**
   - **Editorul de formulare:** grila nu mai e acoperită de bară, colțul mărește câmpul, iar câmpurile de dedesubt sunt împinse în jos. Dacă grila tot apare acoperită, trimite o captură de ecran: pe calculator nu am reprodus exact problema.
   - **Butonul Renunță** (✕) în formularul înregistrării.
   - **Proba reală cu Google Drive:**
     1. Pe un card de colecție: ⋮ → „Salvează în Google Drive”.
     2. Apoi „Restaurează din Google Drive…” → ca colecție nouă.

     Condiții: în Google Cloud Console, originea `https://danixweb.github.io` trebuie trecută la Client ID, iar contul tău trebuie să fie în „Test users” (vezi [GOOGLE-DRIVE.md](GOOGLE-DRIVE.md)).

## Rămas din plan

- **10.1** Testare pe Android (Chrome) și iPhone (Safari), inclusiv amprenta / Face ID (E9.3).
- **10.2** Testare instalare PWA și funcționare offline.
- **10.3** Testare cu volum mare de date și imagini (limite de spațiu; „Spațiu ocupat…” ajută).
- **10.5** Ghid scurt de utilizare în aplicație: taburi, subtabele, formulare, machete A4, Google Drive, șabloane.

## Reguli de lucru

- **Planul:** se execută punct cu punct, iar după fiecare fază se cere aprobarea („continua” / „go”).
- **Commit:** doar cu toate testele trecute (R=0). Mesajele de commit sunt în română și se termină cu `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **`sw.js`:** la fiecare modificare se mărește `CACHE`, iar fișierele JS noi se adaugă în `FILES`.
- **Testele:**
  - sunt pagini `test/*.html` rulate în Edge fără fereastră;
  - `--shot` salvează capturi în `test/shots/`;
  - paginile temporare `test/zz-*.html` se șterg după verificare;
  - textele verificărilor nu trebuie să conțină cuvântul „rulează”, pe care scriptul îl tratează ca test neterminat.
