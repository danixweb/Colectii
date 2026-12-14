# Planul R11 – Extinderile graficelor (aprobat, 11.12.2026)

> Continuarea [plan-etapa3.md](plan-etapa3.md), faza R11 („pregătit pentru mai târziu”). Se lucrează pe faze, cu aprobare după fiecare, ca până acum.
>
> **Aprobat (11.12.2026):** ordinea G0 → G7, panoul de bord pe colecție, toate tipurile.

## 1. Ce cerea R11 și ce există deja

| Cerință din R11 | Situația acum | În acest plan |
|---|---|---|
| Combinat (coloane + linie pe axa a doua) | Nu există. Toate seriile au o singură axă și același tip. | G1 |
| Stivuit 100% | **Există deja** (`stack: 'percent'`, „stivuite 100%” în expert). | Nimic de făcut |
| Linie de tendință | Nu există. | G1 |
| Dispersie (scatter) | Nu există. Graficele lucrează doar cu grupe, nu cu înregistrări individuale. | G2 |
| Histogramă | Parțial: gruparea `interval` din `aggregate.js` face grupe de lățime fixă, dar lățimea se alege de mână, iar coloanele au spații între ele. | G2 |
| Pareto | Nu există. Are nevoie de a doua axă din G1. | G3 |
| Cascadă (waterfall) | Nu există. | G3 |
| Indicator (gauge) | Nu există. Cifra-cheie (`kpi`) arată valoarea și variația, fără țintă. | G4 |
| Hartă calendar | Nu există. | G4 |
| Panou de bord | Nu există. | G5 |
| Grafice din mai multe tabele | Nu există. Graficul vede doar câmpurile tabelului lui. | G6 |
| Calculul în fundal (Web Worker) | Nu există. Nu știm încă dacă e nevoie. | G0 (măsurare), G7 (doar dacă e nevoie) |

Ce rămâne neschimbat, ca până acum:
- **fără biblioteci externe;**
- **o singură descriere a graficului** (`buildScene`), cu ieșirea SVG pentru ecran și ieșirea canvas pentru PNG, PDF și rapoarte. Fiecare tip nou merge automat în rapoarte, formulare și PDF, cu tema deschisă la tipărire;
- **regulile de ergonomie pe telefon** din §4 a [plan-etapa3.md](plan-etapa3.md).

## 2. Ordinea propusă și de ce

1. **G0 – Măsurarea vitezei.** Arată dacă e nevoie de Web Worker și unde. E mică și scoate din plan o fază mare dacă nu e nevoie.
2. **G1 – A doua axă, tipul combinat, linia de tendință.** Pe ele se sprijină Pareto (G3) și indicatorul cu țintă.
3. **G2 – Dispersie și histogramă.** Statistica de bază pe valori numerice.
4. **G3 – Pareto și cascadă.** Analize de business, construite pe G1.
5. **G4 – Indicator și hartă calendar.** Tipuri „de afișaj”, utile mai ales pe panou.
6. **G5 – Panoul de bord.** Vine după tipuri, ca să le poată folosi pe toate.
7. **G6 – Grafice din mai multe tabele.** Schimbă felul în care graficul își găsește câmpurile, deci e mai riscantă. De aceea vine la final, cu tipurile deja stabile.
8. **G7 – Calculul în fundal**, doar dacă G0 sau G5 arată că e nevoie.

Fazele G2–G4 nu depind una de alta (doar G3 depinde de G1). Ordinea lor se poate schimba după ce e mai util.

## 3. Fazele

### Faza G0 – Măsurarea vitezei (fără schimbări vizibile)

- [x] G0.1 Pagina de test `test/chart-speed.html`. Măsoară `chartData` și `buildScene` pe 10.000 și pe 50.000 de înregistrări, pentru:
  - coloane pe lună, cu o serie pe categorie;
  - plăcintă cu 8 felii;
  - un panou simulat cu 6 grafice.
- [x] G0.2 **Pragul:** sub ~150 ms pentru un grafic și ~500 ms pentru un panou, pe calculator, ca să rămână rezerva pentru un telefon de ~4 ori mai lent.
  - Sub prag: G7 nu se face. Se adaugă doar ținerea în memorie a datelor calculate, pentru graficul neschimbat.
  - Peste prag: G7 intră în plan înainte de G5.
- [x] **Teste:** pagina de măsurare scrie timpii. Verificările sunt largi, ca să nu pice din cauza unui calculator încărcat.

  > **Făcut (11.12.2026).** Timpii măsurați pe calculator, cu `test/chart-speed.html`, înainte → după optimizare:
  >
  > | | 10.000 | 50.000 |
  > |---|---|---|
  > | Coloane pe lună × categorie | 96 → 34 ms | 358 → 126 ms |
  > | Plăcintă | 12 → 7 ms | 63 → 41 ms |
  > | Panou de 6 grafice | 104 → 72 ms | 588 → 202 ms |
  >
  > Desenul (SVG sau canvas pentru PDF la 200 dpi) durează 1–3 ms. Aproape tot timpul se ducea pe cheile de grupare, calculate pentru fiecare înregistrare (textul afișat, normalizarea, perioada).
  >
  > Ce s-a schimbat:
  > - `aggregate.js` le calculează acum o singură dată pentru fiecare valoare distinctă a nivelului (valorile multiple rămân fără cache);
  > - pe ecranul graficului, atingerea legendei și schimbarea mărimii ecranului refac doar desenul, nu și datele.
  >
  > **Concluzia:** amândouă volumele sunt sub prag, deci **G7 nu se face** acum. Rămâne de verificat la G5, unde panoul citește mai multe tabele. Cel mai lent pas e citirea din baza de date: ~0,2 s la 10.000 și ~1 s la 50.000 de înregistrări, o dată pe tabel, înainte de calcul. Citirea e deja asincronă (nu blochează ecranul) și se păstrează în memorie între ecrane.

### Faza G1 – A doua axă, tipul combinat, linia de tendință

- [x] G1.1 **Modelul:** fiecare serie (`values[i]`) primește:
  - `as`: `'column' | 'line'` – cum se desenează seria;
  - `axis`: `'y' | 'y2'` – axa din stânga sau a doua axă, din dreapta.

  Tipul nou `combo` („Combinat”). Graficele vechi nu se schimbă: valorile lipsă înseamnă „ca tipul graficului” și axa din stânga.
- [x] G1.2 **Desenarea:**
  - a doua axă, în dreapta, cu diviziunile și formatul ei (ex. lei în stânga, % în dreapta);
  - coloanele întâi, liniile deasupra;
  - legenda arată la fiecare serie forma (coloană / linie);
  - pe telefon, a doua axă se scurtează (`fmtCompact`) ca să rămână loc pentru grafic.
- [x] G1.3 **Linia de tendință** pentru coloane, linie și arie (`style.trend`):
  - „liniară” (cele mai mici pătrate);
  - „medie mobilă” pe 3, 6 sau 12 puncte.

  Se desenează punctat, în culoarea seriei, și are numele ei în legendă („Tendință Sumă”). Nu se calculează pe categoria „Altele” și nici când categoriile nu sunt ordonate (ordinea „după valoare”). Atunci expertul arată de ce lipsește.
- [x] G1.4 **Expertul:**
  - la pasul „Valori”, fiecare serie are „Coloană / Linie” și „Axa din dreapta”;
  - la pasul „Stil”, „Linie de tendință”;
  - „Combinat” apare la Tip.
- [x] **Teste:**
  - `test/charts.html` primește combinatul (scena: numărul coloanelor și al liniilor, a doua axă cu diviziunile ei);
  - tendința: panta și interceptul pe date cunoscute, media mobilă la capete;
  - un grafic vechi salvat arată la fel ca înainte.

  > **Făcut (11.12.2026).**
  > - Combinatul: implicit prima valoare e coloană, celelalte linie. La alegerea tipului, dacă e o singură valoare, se adaugă „Număr de înregistrări” ca linie pe a doua axă.
  > - Dacă toate seriile sunt pe aceeași axă, ea rămâne în stânga.
  > - Combinatul nu se împarte pe serii după un câmp (pasul Serii explică de ce) și nu arată categoria „(fără valoare)”, ca linia.
  > - Tendința sare peste „Altele” și „(fără valoare)”. Liniara se desenează între primul și ultimul punct cu valoare. Media mobilă apare doar unde sunt toate cele N valori.
  > - Fără tendință și cu explicație în expert: ordinea „după valoare”, serii stivuite, mai puțin de două categorii.
  > - SVG-ul și canvasul (PNG, PDF) desenează liniile punctate.
  > - Teste: `test/charts.html` (+23 verificări), `test/charts-screen.html` (expertul: tendința, Combinat, a doua axă, Coloană / Linie).

### Faza G2 – Dispersie și histogramă

- [x] G2.1 **Dispersie** (`scatter`), primul tip în care **fiecare înregistrare e un punct**, fără grupare:
  - axa X și axa Y sunt câmpuri numerice sau dată;
  - opțional, culoarea după un câmp (câte o serie pe valoare, cel mult 8 + „Altele”) și mărimea punctului după un câmp numeric (bule);
  - peste ~3.000 de puncte, punctele se desenează mai mici și transparente, iar nota spune câte sunt;
  - linia de tendință din G1 (liniară) se poate pune și aici, cu R² afișat;
  - atingerea unui punct arată valorile și „Deschide înregistrarea”.
- [x] G2.2 **Histogramă** (`histogram`) pe un câmp numeric:
  - intervalele se aleg singure (regula Freedman–Diaconis, cu rotunjire la 1, 2, 5 × 10ⁿ), sau se dă lățimea;
  - coloanele se ating, fără spații, iar eticheta arată intervalul („100–200”);
  - opțional, o serie pe valoare a unui câmp (histograme suprapuse, transparente);
  - atingerea unei coloane deschide lista cu înregistrările ei, ca la celelalte grafice.

  Se refolosește gruparea `interval` din `aggregate.js`, cu o lățime calculată, nu un cod nou de grupare.
- [x] G2.3 Expertul: la Tip apar „Dispersie” și „Histogramă”. Pașii lor sunt mai puțini: „Categorie” devine „Axa X”, iar „Serii” devine „Culoare după”.
- [x] **Teste:** `test/charts.html`:
  - punctele (număr, poziții pe axe, înregistrările fără valoare lăsate deoparte);
  - lățimea intervalelor alese singure pe date cunoscute;
  - suma coloanelor histogramei = numărul înregistrărilor cu valoare.

  > **Făcut (11.12.2026).**
  > - Dispersia: `cat.fid` = axa X (număr sau dată), `values[0].fid` = axa Y, `split` = culoarea, `size` = mărimea bulelor. Pe axa X, datele au diviziuni la început de an, lună sau zi. Bula cea mai mare are 6–18 px, după câte puncte sunt.
  > - R² stă în legendă, lângă „Tendință (liniară)”, sau în colț dacă legenda e oprită. Înregistrările fără valori pe axe sunt numărate în notă.
  > - Histograma: lățimea aleasă singură (`binWidth`) sau dată. Intervalele goale dintre cel mai mic și cel mai mare apar și ele. Peste 200 de intervale cu lățimea dată, se revine la cea automată, cu notă.
  > - Gruparea e `interval` din `aggregate.js`, ca în plan, iar coloanele au înregistrările lor („Vezi înregistrările”).
  > - Expertul are pașii pe tip (`stepsFor`). De la Histogramă la Dispersie, câmpul histogramei trece pe axa Y. „Grafic din lista afișată” propune histograma pentru câmpurile numerice.
  > - Tabelul cu date al dispersiei: un rând pe punct (cel mult 1.000).
  > - Teste: `test/charts.html` (+33), `test/charts-screen.html` (+13).

### Faza G3 – Pareto și cascadă

- [x] G3.1 **Pareto** (`pareto`):
  - coloanele ordonate descrescător (ordinea e fixă);
  - linia procentului cumulat pe a doua axă (0–100%);
  - o linie orizontală la 80%;
  - categoriile care fac 80% din total sunt evidențiate, iar nota spune câte sunt („3 din 12 categorii fac 80%”).

  Folosește a doua axă și linia din G1.
- [x] G3.2 **Cascadă** (`waterfall`): pornește de la 0 și fiecare categorie urcă sau coboară cu valoarea ei. Bara finală e totalul. Culorile:
  - creștere și scădere după „creșterea e bună” (`upGood`, există deja la cifra-cheie);
  - totalul neutru.

  Utilă pentru venituri și cheltuieli pe luni sau pe categorii. Cu un câmp Da / Nu sau o alegere „Intrare / Ieșire”, valorile se pot întoarce cu semnul minus. Asta e o opțiune a seriei („scade din total”).
- [x] **Teste:**
  - procentul cumulat ajunge la 100%, iar pragul de 80% cade pe categoria corectă;
  - la cascadă, capetele barelor și totalul final sunt corecte, inclusiv cu valori negative.

  > **Făcut (11.12.2026).**
  > - Pareto se desenează ca un grafic combinat (coloane + linia „% cumulat” pe a doua axă). Axa din dreapta are mereu diviziunile 0, 20, …, 100 %, iar pragul de 80 % e o linie punctată.
  > - Coloanele de după prag sunt estompate. Valorile negative nu intră în procent (nota spune).
  > - Cascada folosește doar suma sau numărul, care se pot aduna pas cu pas. Categoria „(fără valoare)” nu intră, ca la linie.
  > - „Scade din total” se alege la pasul Valori: un câmp (text, alegere, Da / Nu) și valoarea lui (`values[0].minus`).
  > - Pașii au culori după „creșterea e bună”, iar Totalul e albastru. Liniile subțiri leagă pașii.
  > - Expertul: Pareto și Cascadă au 5 pași (fără Serii); la Pareto, ordinea nu se alege.
  > - Teste: `test/charts.html` (+21), `test/charts-screen.html` (+8).

### Faza G4 – Indicator și hartă calendar

- [x] G4.1 **Indicator** (`gauge`): un semicerc cu valoarea, ținta și benzile de culoare (ex. roșu / galben / verde).
  - ținta e un număr fix sau o valoare dintr-un câmp (ex. „Bugetul lunii”);
  - benzile: procente din țintă (implicit 0–70–90–100%), modificabile;
  - aceeași perioadă ca la cifra-cheie: ultima lună sau ultimul an, cu variația față de perioada dinainte.
- [x] G4.2 **Harta calendar** (`calendar`): pe un câmp dată, câte un pătrat pentru fiecare zi, colorat după valoare (număr de înregistrări sau sumă).
  - pe telefon arată ultimele 3, 6 sau 12 luni, pe coloane de săptămâni, cu zilele de la luni la duminică;
  - paleta e o singură culoare în trepte (5 nuanțe), verificată pe fundalul întunecat și pe alb;
  - atingerea unei zile arată data și valoarea, iar „Vezi înregistrările” deschide lista zilei;
  - mai lungă decât ecranul: se derulează lateral, ca graficele pe perioade lungi (R2.4).
- [x] **Teste:**
  - unghiul acului indicatorului și benzile, pe valori cunoscute;
  - harta: numărul pătratelor, ziua de început a săptămânii, zilele fără valoare, valorile pe zile.

  > **Făcut (11.12.2026).**
  > - Indicatorul: scala merge până la ținta + 25 % (sau până la valoare, dacă o trece). Acul stă la capăt peste scală.
  > - Ținta dintr-un câmp se adună (sumă / medie / maxim / minim) pe înregistrările aceleiași perioade. „Mai mult e mai bine” oprit pune verdele jos.
  > - Harta calendar numără lunile până la ultima zi cu date, nu până azi, ca datele vechi să se vadă. Zilele mai vechi sunt numărate în notă.
  > - Nuanțele hărții sunt 5 trepte egale din maxim. Zilele fără valoare sunt gri. Tabelul cu date arată doar zilele cu valoare.
  > - Cifra-cheie a primit și ea pașii fără Serii.
  > - Teste: `test/charts.html` (+22), `test/charts-screen.html` (+8).

### Faza G5 – Panoul de bord

- [x] G5.1 **Modelul:** panourile stau în colecție (`c.dashboards`), ca să poată aduna grafice din **tabele diferite ale aceleiași colecții**. Forma unui panou:
  ```
  { id, name,
    tiles: [{ tid, chartId, size: 'half' | 'full' }],
    filter: { period, dates: { tid: fid } } }
  ```
  Se salvează în fișierele de structură și în copia Drive, iar la duplicarea colecției se copiază.
- [x] G5.2 **Ecranul** `#/c/<colecție>/panou/<id>`, din meniul colecției („Panouri…”). Panoul fixat apare și pe cardul colecției. Așezarea pe ecran:
  - pe telefon: o coloană, iar „jumătate” înseamnă două cifre-cheie / indicatoare alăturate;
  - pe tabletă și pe calculator: două coloane.

  Atingerea unei plăci deschide graficul pe tot ecranul, cu filtrul panoului.
- [x] G5.3 **Filtrul comun:** perioada. Variantele: luna aceasta, luna trecută, ultimele 30 de zile, anul acesta, anul trecut, tot, „între datele…”.
  - Pentru fiecare tabel se alege o singură dată câmpul dată după care se filtrează; panoul îl propune pe primul câmp dată.
  - Plăcile ale căror tabele n-au câmp dată nu se filtrează, iar pe ele apare „fără filtru”.
  - Un al doilea filtru, după valoarea unui câmp cu același nume în toate tabelele (ex. „Categorie”), se poate adăuga în aceeași fază, dacă rămâne timp. Altfel trece în §5.
- [x] G5.4 **Editarea panoului:** „Adaugă un grafic” (din graficele salvate ale tabelelor colecției sau „Grafic nou…”), săgeți sus / jos, jumătate / întreg, scoate. Nu există tragere liberă, după regula 5 din §4.
- [x] G5.5 **Ieșiri:** panoul ca PDF A4 (plăcile așezate pe pagini, la 200 dpi) și ca imagine PNG, ca să poată fi trimis.
- [x] G5.6 Ghidul primește secțiunea „Panouri de bord”. Cu G1–G4, secțiunea „Grafice” primește tipurile noi.
- [x] **Teste:** `test/dashboard.html`:
  - plăcile din două tabele;
  - filtrul pe perioadă dă aceleași valori ca graficul deschis singur cu aceeași selecție;
  - ordinea și mărimea plăcilor;
  - panoul se păstrează la salvarea și deschiderea structurii;
  - PDF-ul are numărul așteptat de pagini.

  > **Făcut (11.12.2026).**
  > - Modulele: `js/dashmodel.js` (modelul, perioadele, trecerea pe tabelele noi; fără interfață, ca `serialize.js` să-l poată folosi) și `js/dashboard.js` (ecranele, plăcile, PNG, PDF). `c.dashPin` = panoul fixat.
  > - Rutele: `#/c/:cid/panouri` și `#/c/:cid/panou/:id` (`?edit` deschide direct editarea, după „Panou nou”). Panourile apar ca butoane și deasupra tabelelor colecției.
  > - Filtrul: perioada se alege dintr-un select și se salvează în panou. „Între datele…” are două câmpuri dată. Câmpul dată al fiecărui tabel se alege în ⋮ → „Câmpul dată pentru fiecare tabel”.
  > - Placa deschisă pe tot ecranul primește filtrul prin `state.dashFilter`, o singură dată. Textul de sub grafic spune perioada, iar „Înapoi” duce la panou.
  > - „Grafic nou…” din panou trece prin expert (`state.dashAdd`), iar după salvare graficul se pune pe panou.
  > - Plăcile se desenează ca imagini (SVG) la lățimea plăcii, fără lărgire. Atingerea deschide graficul interactiv.
  > - PDF: A4 portret, rândurile de plăci (două jumătăți alăturate), cât încap pe pagină. PNG: 1200 px lățime, la rezoluție dublă.
  > - **Al doilea filtru** (după un câmp cu același nume în toate tabelele) **nu s-a făcut**: trece în §5.
  > - Teste: `test/dashboard.html` (41).

### Faza G6 – Grafice din mai multe tabele

- [x] G6.1 **Câmpurile înregistrării principale** în graficul unui subtabel. Exemplu: graficul pe Linii (subtabelul facturii), grupat după „Client” sau „Data” din Facturi.
  - în expert, câmpurile apar într-o grupă separată: „Din Facturi (înregistrarea principală): Client, Data…”;
  - în model, câmpul are id-ul `^idCâmp` (în loc de `{ fid, via: 'parent' }`: aceeași informație, dar trece neschimbată prin gruparea, sortarea și măsurile existente). Înaintea grupării, fiecare rând își găsește înregistrarea principală după `pid` (un index, o singură dată pe încărcare).
- [x] G6.2 **Câmpurile din tabelul legat prin „valori din alt tabel”.** Exemplu: graficul pe Cheltuieli, grupat după „Tip” din tabelul Furnizori, prin câmpul Furnizor.
  - în model, câmpul are id-ul `idCâmp>idCâmpSursă`, la fel ca valorile asociate (`related.js`), în loc de `{ fid, via: 'lookup', lf }`;
  - legătura se face după valoarea scrisă (fără majuscule și diacritice), la fel ca lista valorilor. Valorile care nu se găsesc intră în „(fără valoare)”.
- [x] G6.3 **Măsuri din subtabel** pe tabelul principal: în ecranul Grafice al principalului, meniul ⋮ are „Grafic pe Linii…”. Comanda deschide expertul subtabelului cu categoria = un câmp al principalului și Suma liniilor. Graficele subtabelelor apar în lista principalului, sub „Din Linii (subtabel)”.
- [x] G6.4 Detalierea deschide lista tabelului graficului (ex. Liniile din bară). Un tabel legat șters sau o legătură schimbată → graficul se arată fără acel câmp, cu o notă (fără eroare). Rapoartele, formularele, editorul și panourile încarcă aceleași câmpuri.
- [x] **Teste:** `test/charts-multi.html` (21).

  > **Cum s-a făcut (14.12.2026):**
  > - Modulul nou `js/chartfields.js` face câmpurile virtuale (cu `relGet`, citite de `getVal` ca oricare altele) și le ține în memorie pe tabel. `loadExt(t, ids)` le încarcă înainte de calcul, cu datele de acum. `chartData` le găsește singur.
  > - Graficele încarcă doar câmpurile pe care le folosesc (`chartExtIds`); expertul le încarcă pe toate, ca să le poată arăta.
  > - În expert, câmpurile din alte tabele apar la Categorie, Serii, Perioadă, data hărții calendar și axa X / culoarea dispersiei. La valori (sumă, medie) nu apar: suma unui câmp al facturii pe fiecare linie s-ar aduna de mai multe ori.
  > - Nu e nevoie de remapare la deschiderea unui fișier: id-urile câmpurilor se păstrează, se schimbă doar cele de tabel.

### Faza G7 – Calculul în fundal (doar dacă G0 sau G5 arată că e nevoie)

- [ ] G7.1 `aggregate` și `chartData` rulează într-un Web Worker. Cât se calculează, pe grafic apare „Se calculează…”, iar ecranul nu se blochează. Dacă worker-ul nu e disponibil, calculul se face ca acum.
- [ ] G7.2 Ținerea în memorie a datelor calculate, cheia fiind graficul și versiunea datelor tabelului. La panou, graficele neschimbate nu se recalculează.
- [ ] **Teste:** aceleași valori cu și fără worker; ecranul răspunde în timpul calculului pe 50.000 de înregistrări.

## 4. Fișiere și compatibilitate

- `charts.js`:
  - modelul (`normChart`) primește noile câmpuri cu valori implicite, ca graficele vechi să arate identic;
  - tipurile noi intră în `CHART_TYPES` / `TYPE_LABELS`.
- `chartdraw.js`: noile desene, ca funcții separate ale scenei (`combo`, `scatter`, `gauge`, `calendar`…). Ieșirile SVG și canvas rămân aceleași.
- Module noi:
  - `dashboard.js` (G5);
  - un modul pentru câmpurile din alte tabele, dacă G6 o cere (ex. `chartfields.js`);
  - `chartworker.js`, doar cu G7.
- `sw.js`: modulele noi intră în `FILES`, iar `CACHE` se mărește la fiecare fază.
- **Fișierele de structură:**
  - `charts` primește câmpurile noi, iar colecția primește `dashboards`;
  - o versiune mai veche a aplicației care deschide un fișier nou arată graficele de tip necunoscut ca „Coloane” (așa face deja `normChart`) și ignoră panourile. Nu se pierde nimic la salvarea înapoi din versiunea nouă.

## 5. Ce nu intră (de discutat separat)

- Hărți geografice (puncte GPS pe hartă): ar cere hărți de pe internet, deci aplicația n-ar mai merge complet offline.
- Grafice animate și „cursa barelor”.
- Panouri care adună date din mai multe colecții.
- Al doilea filtru comun pe panou, dacă nu încape în G5.3.

## 6. Decizii (11.12.2026)

1. Ordinea G0 → G7 rămâne cum e propusă.
2. Panoul de bord e **pe colecție** (graficele din tabelele unei colecții).
3. Se fac **toate tipurile**.
