# Verificarea pe telefon (Etapa 3, R11 și corecturile din 14.12.2026)

Aplicația: **https://danixweb.github.io/Colectii/**

**Înainte de fiecare rundă:**
- Închide aplicația complet și redeschide-o, ca să ia versiunea nouă.
- La fiecare punct notează **OK** sau ce nu merge, cu o captură dacă poți.
- Problemele se corectează pe loc. Rundele se reiau doar acolo unde s-a schimbat ceva.

Starea rundelor:

| Runda | Ce verifică | Stare |
|---|---|---|
| 1 | Editorul de machete | **OK** (14.12.2026) |
| 2 | Graficele și panourile de bord | de făcut |
| 3 | Formularele și rapoartele pe secțiuni | de făcut |
| 4 | Lista, meniurile și corecturile mici | de făcut |

---

## Runda 1: editorul de machete (OK, 14.12.2026)

Editorul se deschide din Design → „Rapoarte și machete de tipărire” → un raport, sau din „Formulare” → un formular.

1. **„?”** lângă titlurile „Formulare” și „Rapoarte…”: atingerea deschide explicația, a doua atingere o închide.
2. **Marginea secțiunii:** când tragi de marginea de jos a Detaliului, mânerul se colorează, secțiunea e conturată punctat, apare eticheta „Detaliu: … mm” și telefonul vibrează scurt.
3. **Bara de stil** (atingi un element → tabul Format):
   - culorile textului (A) și ale fondului (găleata) sunt pătrate colorate;
   - pătratul tăiat înseamnă fără culoare; × de pe colț scoate culoarea;
   - alinierea textului e doar cu iconuri, iar a doua atingere a butonului apăsat o anulează;
   - totul încape pe ecran.
4. **Adâncimea:**
   - pui un dreptunghi cu fond peste un câmp, sau un câmp peste o imagine;
   - încerci „Adu în față” și „Trimite în spate”;
   - previzualizezi raportul (ochiul) și verifici că ordinea e aceeași ca în editor.

   *(Corectat pe 14.12.2026: câmpul pus în fața unei imagini se vede peste ea.)*
5. **Marginile:** „Grilă” → Sus / Jos / Stânga / Dreapta.
   - La raport se văd în previzualizare.
   - La formularul de ecran deschizi o înregistrare și verifici spațiul de pe margini.
6. **Mai multe elemente:** „Selectează mai multe”, alegi 2–3 elemente, apoi încerci iconurile de aliniere, „Aceeași lățime / înălțime” și distribuirea.

---

## Runda 2: graficele și panourile de bord

**Unde sunt graficele:**
- **Creare:**
  - Deschizi tabelul → ⋮ → „Grafice…”.
  - Pe ecranul Grafice, butonul rotund **+** pornește expertul „Grafic nou”.
  - Din ⋮ ai și „Grafic din lista afișată…”, iar la un tabel cu subtabel ai și „Grafic pe [subtabel]…”.
- **Unde apar:** graficele salvate sunt carduri pe ecranul Grafice al tabelului. Le deschizi prin atingere.
- **În Design:** în editorul de machete, „+” (Adaugă) are două variante:
  - „Grafic” pune unul dintre graficele salvate;
  - „Grafic nou (după un câmp)…” îl creează direct; graficul apare apoi și în Grafice.
- **Panourile de bord:** în ecranul Colecții, ⋮ de pe cardul colecției → „Panouri de bord…”.

Ce se verifică:

1. **Grafic combinat (G1):**
   - coloane plus o linie, cu a doua axă în dreapta;
   - linia de tendință (liniară sau medie mobilă);
   - legenda corectă.
2. **Dispersie și histogramă (G2):**
   - la dispersie, atingerea unui punct arată înregistrarea;
   - linia de tendință, cu R² explicat sub „?”;
   - la histogramă, alt număr de intervale.
3. **Pareto și cascadă (G3):** la Pareto apare pragul de 80 %; la cascadă merge „scade din total”.
4. **Indicator și hartă calendar (G4):**
   - la indicator: ținta și benzile de culoare;
   - la harta calendar, atingerea unei zile arată înregistrările ei.
5. **Panoul de bord (G5):** adaugi 2–3 grafice, apoi încerci filtrul de perioadă, „PNG” și „PDF”.
6. **Grafice din mai multe tabele (G6):**
   - „Grafic pe [subtabel]…” (de exemplu suma liniilor pe client);
   - într-un tabel cu „valori din alt tabel”, la Categorie apare grupa „Din [alt tabel], prin [câmp]”;
   - atingi o bară, apoi „Vezi înregistrările”.
7. **Meniurile fără comenzi dublate:**
   - în ecranul Grafice, ⋮ nu mai are „Grafic nou…”;
   - pe graficul deschis, ⋮ nu mai are „Imagine PNG” și nici „Modifică (expertul)” (sunt butoane sus);
   - pe cardul graficului, ⋮ nu mai are „Deschide”.
8. **Graficul în machetă:** un grafic pus într-un formular sau raport se vede în completare și în PDF. Dacă îl modifici în Grafice, se schimbă și în machetă.

---

## Runda 3: formularele și rapoartele pe secțiuni

1. **Secțiunile formularului:**
   - Antetul și Subsolul formularului apar deasupra și dedesubtul câmpurilor;
   - cu „Fix pe ecran” rămân vizibile la derulare;
   - o casetă calculată cu `=SUM([Sumă])` arată totalul.
2. **Formularul continuu:** în Grilă → Vizualizarea, alegi „Formular continuu”. Lista arată rândurile cu antetul și subsolul; căutarea și filtrele schimbă totalurile.
3. **Subformularul:**
   - arată înregistrările legate;
   - „+” adaugă una nouă, cu câmpul legat completat;
   - atingerea unui rând îl deschide, iar Înapoi te întoarce la master;
   - ⤢ deschide subformularul pe tot ecranul.
4. **Rapoartele:**
   - „Raport nou” și expertul de raport (grupări, totaluri, aspect);
   - „Sortare și grupare”;
   - parametrii la deschidere (de exemplu „Între datele…”).
5. **Paginarea:**
   - Antetul / Subsolul paginii, „Pagina x din n”;
   - totalurile pe grupă;
   - un subraport care continuă pe pagina următoare, cu capul de tabel repetat.
6. **Previzualizarea:**
   - se deschide din listă: ⋮ → „Rapoarte…”, sau din cardul tabelului;
   - butonul **„Design”** (sus) deschide macheta în editor;
   - „Tipărește” și „Trimite / salvează PDF”;
   - „Fixează în meniul listei”.
7. **Etichetele:** coala (inclusiv „Personalizat”), codul de bare sau QR, mărimea reală la tipărire.
8. **Fișa PDF:** din formularul înregistrării, ⋮ → „Fișă PDF (A4)”; din listă, ⋮ → „Fișe PDF”.

---

## Runda 4: lista, meniurile și corecturile mici

1. **Selecția în listă:**
   - intri în selecție ținând apăsat pe o înregistrare (⋮ nu mai are „Selectează înregistrări…”);
   - în selecție, „Selectează tot” și „Partajează” sunt butoane, nu se repetă în ⋮.
2. **Ieșirea fără salvare:** ieși din formularul înregistrării sau din expertul graficului fără să salvezi.
   - Confirmarea are două butoane diferite: „Continuă editarea” și „Renunță la modificări” (roșu), respectiv „Renunță la înregistrare” (roșu) la o înregistrare nouă.
3. **Indicațiile sub „?”:** verifici în Design (grupele câmpului: Subtabel, Imagini, Afișare, Evidențiere cu culori, Auto-număr, Totaluri), în expertul de grafic și în expertul de raport.
   - Avertismentele rămân la vedere.
4. **Calculatorul (C9):** lângă câmpurile numerice deschide calculatorul, iar rezultatul trece în câmp.
5. **Coșul de gunoi (C2):** o înregistrare ștearsă apare în coș (⋮ pe cardul colecției) și se poate restaura.
6. **Glisarea în formular (C3):** glisarea stânga / dreapta trece la înregistrarea următoare / precedentă; derularea în sus și în jos nu o pornește din greșeală.

---

## Probleme găsite și corectate

| Data | Runda | Problema | Corectura |
|---|---|---|---|
| 14.12.2026 | 1 | Adâncimea se vedea în Design, dar nu în previzualizare (câmpul pus peste o imagine nu se vedea) | `577d8de`: imaginile respectă adâncimea; în editorul de rapoarte, casetele fără fond sunt transparente, ca la tipărire |
