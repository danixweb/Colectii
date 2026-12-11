# Plan – Aplicație „Colecții” (bază de date configurabilă pe telefon)

> Legendă: `[ ]` de făcut · `[~]` în lucru · `[x]` gata
> Bifează punctele pe măsură ce se finalizează.
>
> **Stadiu (11.12.2026):** Fazele 0–10 sunt gata, testate automat în Edge (30 de pagini de test) și verificate pe telefon. Etapa 2 este și ea gata ([plan-etapa2.md](plan-etapa2.md)). Rămâne parțial doar 3.16: scanarea codurilor de bare / QR cu camera pe iPhone (acolo deocamdată se introduc de mână), amânată până există un iPhone pentru probă.
>
> **Etapa 2** (cerințele din 10.12.2026: câmpuri Alegere / Parolă / imagini multiple, taburi, subtabele, editor de formular, PDF cu imagini, Google Drive): vezi [plan-etapa2.md](plan-etapa2.md).

> **Etapa 3** (cerința din 11.12.2026: grafice, formulare și rapoarte pe secțiuni ca în Microsoft Access, grupări și sortări, funcții Page / Pages / Date / Time, etichete pe coli A4): vezi [plan-etapa3.md](plan-etapa3.md) – plan aprobat, începe cu graficele.

## Cerința inițială

O aplicație HTML optimizată pentru telefon care să permită crearea unei structuri ca a unei baze de date. La runtime să se poată adăuga toate tipurile de câmpuri cu proprietățile lor. La completarea unor câmpuri să se poată alege din valori deja existente. Din designul la runtime al unui câmp să i se poată stabili „Alege din listă”, să poată fi introduse valorile și să se poată stabili ca valoare default valoarea din înregistrarea precedentă. Tot la câmp, în design, să se poată stabili dacă la finalul listei se afișează Count, Sum, AVG, Min, Max. Să aibă proprietatea Necesar care, dacă este bifată, nu permite trecerea la altă înregistrare.

## Decizii luate

| Subiect | Decizie |
|---|---|
| Terminologie | **Colecție** = o bază de date creată în aplicație. O Colecție conține unul sau mai multe **Tabele**; un Tabel are **Câmpuri** și **Înregistrări**. |
| Stocare | Local pe telefon (IndexedDB), complet offline, fără server |
| Salvare fișiere | Două fișiere separate: **Structura colecției** (tabele + câmpuri) și **Datele colecției** (înregistrările) |
| Tehnologie | HTML + CSS + JavaScript simplu, fără framework și fără build; PWA instalabilă pe ecranul telefonului |
| Tabele | Mai multe tabele per colecție (fără relații între tabele în v1) |
| Liste de valori | Listă fixă definită în design + posibilitatea de a adăuga o valoare nouă la completare (se salvează în listă) |
| Sugestii | Bifă per câmp „Sugerează valori existente” (autocomplete ordonat după frecvență) |
| Totaluri | Calculate pe lista filtrată (sau pe tot tabelul dacă nu există filtru) |
| Navigare | Ecran listă + formular cu ‹ Precedent / Următor › / Nou și swipe |
| Necesar pe înregistrări vechi | Nu se blochează; sunt marcate „incomplet” în listă, regula se aplică la următoarea editare |
| Temă | Doar întunecată |
| Limbă | Română; formate RO (1.234,56 · zz.ll.aaaa) |

---

## Faza 0 – Fundație
- [x] 0.1 Structura proiectului: `index.html`, `css/app.css`, `js/` (module ES), `icons/`
- [x] 0.2 `manifest.json` (nume, iconițe, culoare temă, mod standalone)
- [x] 0.3 Service worker pentru funcționare offline (cache fișiere aplicație)
- [x] 0.4 Temă întunecată, layout mobil (viewport, butoane mari ≥ 44px, zonă sigură notch)
- [x] 0.5 Router simplu între ecrane (hash), bară de sus cu titlu + buton înapoi
- [x] 0.6 Componente UI comune: dialog, meniu acțiuni (bottom sheet), toast, confirmare
- [x] 0.7 Utilitare formatare RO: numere, monedă, dată, oră

## Faza 1 – Stocare (IndexedDB)
- [x] 1.1 Strat de acces la date (`db.js`): stores `colectii`, `tabele`, `inregistrari`
- [x] 1.2 Model date câmp (id, nume, tip, ordine, proprietăți) – documentat în cod
- [x] 1.3 CRUD Colecții (creare, redenumire, ștergere cu confirmare, duplicare)
- [x] 1.4 CRUD Tabele în colecție (creare, redenumire, ștergere, duplicare structură)
- [x] 1.5 CRUD Înregistrări (cu dată creare/modificare automate)
- [x] 1.6 Cerere stocare persistentă (`navigator.storage.persist`) ca datele să nu fie șterse de browser

## Faza 2 – Designer de structură (runtime)
- [x] 2.1 Ecran „Colecții” (listă colecții + buton Nou)
- [x] 2.2 Ecran „Tabele” din colecție
- [x] 2.3 Ecran „Design tabel”: listă câmpuri, adăugare, editare, ștergere
- [x] 2.4 Reordonare câmpuri prin drag (touch)
- [x] 2.5 Editor câmp: nume, tip, proprietăți afișate în funcție de tip
- [x] 2.6 Schimbare tip câmp cu avertisment dacă există date incompatibile
- [x] 2.7 Ștergere câmp cu confirmare (datele acelui câmp se pierd)

## Faza 3 – Tipuri de câmpuri
**De bază**
- [x] 3.1 Text (o linie)
- [x] 3.2 Text lung (mai multe linii)
- [x] 3.3 Număr întreg
- [x] 3.4 Număr zecimal
- [x] 3.5 Monedă (simbol configurabil, ex. „lei”)
- [x] 3.6 Dată
- [x] 3.7 Oră
- [x] 3.8 Dată + Oră
- [x] 3.9 Da/Nu (comutator)

**Contact**
- [x] 3.10 Email (link mailto)
- [x] 3.11 Telefon (apel la atingere)
- [x] 3.12 URL (deschide link)

**Media / speciale**
- [x] 3.13 Imagine / foto din cameră (comprimată înainte de salvare)
- [x] 3.14 Locație GPS (preluare poziție curentă + link hartă)
- [x] 3.15 Semnătură (desen pe canvas)
- [~] 3.16 Cod de bare / QR (scanare cu camera pe Android – gata; pe iPhone deocamdată doar introducere manuală – *amânat 11.12.2026: nu există un iPhone pentru probă*)

**Calculate**
- [x] 3.17 Auto-număr (incremental, doar citire)
- [x] 3.18 Formulă (ex. `[Cantitate] * [Preț]`; operatori + - * / și paranteze, funcții simple), recalculată la modificare

## Faza 4 – Proprietăți câmp
- [x] 4.1 **Necesar** – blochează salvarea și trecerea la altă înregistrare / ieșirea din formular până la completare (câmpul se evidențiază)
- [x] 4.2 **Alege din listă** – editor de valori (adăugare, ștergere, reordonare)
- [x] 4.3 Listă: permite adăugare valoare nouă la completare (se adaugă automat în lista câmpului)
- [x] 4.4 Listă: opțiune multi-selecție
- [x] 4.5 **Sugerează valori existente** (autocomplete după frecvență)
- [x] 4.6 **Valoare default**: niciuna / fixă / din înregistrarea precedentă / data-ora curentă
- [x] 4.7 **Totaluri la finalul listei**: Count, Sum, AVG, Min, Max (bife, doar cele valabile pentru tip)
- [x] 4.8 Validări: min/max (numere, date), lungime maximă (text), valoare unică
- [x] 4.9 Afișare: vizibil în listă da/nu, număr zecimale, prefix/sufix, text ajutător (hint)
- [x] 4.10 **Doar citire** după salvare
- [x] 4.11 **Valori din alt tabel** (cerință adăugată): în design se alege tabelul și câmpul sursă; la completare, după 2 caractere apare dedesubt lista valorilor găsite (varianta 1) sau, opțional, câmpul are săgeată de combobox cu toate valorile (varianta 2); opțiune „doar valori existente”
- [x] 4.12 **Poziție în listă** (cerință adăugată): pentru fiecare câmp vizibil se alege rândul în card și poziția (stânga / centru / dreapta); pe un rând sunt cel mult 3 valori, iar cele prezente împart lățimea egal; opțional numele câmpului lângă valoare. Totalurile de la final: „Câmp: agregări” formează un bloc pus întreg în poziția aleasă; se așază în ordinea câmpurilor, până la 3 pe rând; opțiunea „Rând nou” începe obligatoriu un rând nou. Eticheta sumei este „Total”. Previzualizare în ecranul Design.
- [x] 4.13 **Da/Nu ca bifă** (cerință adăugată): la câmpurile Da/Nu se alege afișarea „Comutator” sau „Casetă de bifare”, în listă și în formular
- [x] 4.14 **Editabil în listă** (cerință adăugată): atingerea valorii în listă deschide un dialog de editare potrivit tipului, cu aceleași reguli (Necesar, min/max, unic, valori din alt tabel); bifa se schimbă direct; câmpurile „Doar citire” nu se editează
- [x] 4.15 **Grupat** (cerință adăugată): un câmp pe tabel; lista se ordonează întâi după el, valoarea apare ca subtitlu centrat, îngroșat, pe bară colorată, cu numărul de înregistrări; butonul + de pe bară deschide o înregistrare nouă cu valoarea grupului completată; săgeata strânge/desface grupul; valorile multiple formează un singur grup; „(fără valoare)” la final; fond alternant pentru carduri. Un singur panou de totaluri, jos: arată grupul activ (ultimul subtitlu sau element atins), cu × pentru toată lista
- [x] 4.16 **Evidențiere cu culori** (cerință adăugată): reguli pe câmp (Da/Nu, în afara limitelor min/max, mai mic / mai mare / între / egal, conține, dată trecută / azi / viitoare, gol / completat) cu fond și text alese; se aplică în listă și în formular
- [x] 4.17 **Locație GPS → Google Maps** (cerință adăugată): în formular butonul hartă și în listă valoarea sunt link Google Maps (pe telefon se deschide aplicația); același link apare în textul partajat
- [x] 4.18 La intrarea într-un câmp de scris (formular, dialoguri) tot conținutul se selectează, ca să se poată scrie direct peste el; atingerile următoare poziționează cursorul normal
- [x] 4.19 **Valori asociate** (cerință adăugată): la un câmp „din alt tabel” se pot afișa și alte câmpuri ale înregistrării găsite în tabelul sursă (ex. Client → Telefon, Oraș): în Design se bifează cele afișate în listă (apar sub valoare); la partajare, tipărire, PDF și Excel se aleg în dialogul „Alege câmpurile…”
- [x] 4.20 **Sortare după lună și zi** (cerință adăugată): la câmpurile de tip dată (și dată + oră), în meniul Sortare apare și „– după lună și zi”: ordonare după LL.ZZ fără an (ex. aniversări); la egalitate decide anul; atingerea din nou inversează sensul
- [x] 4.21 **Câmpuri calculate** (cerință adăugată): formule cu numere, date calendaristice, text și condiții; tipul rezultatului (Număr, Text, Dată, Da/Nu) decide afișarea, totalurile, filtrele, sortarea și exportul. Funcții (nume ca în Excel): matematice (ROUND, ROUNDUP, ROUNDDOWN, INT, ABS, SQRT, POWER, MOD, SUM, AVERAGE, MIN, MAX, PERCENT, PI), date (TODAY, NOW, DATE, YEAR, MONTH, DAY, WEEKDAY, DAYNAME, MONTHNAME, WEEKNUM, ADDDAYS, ADDMONTHS, ADDYEARS, ENDOFMONTH, DAYS, MONTHS, YEARS, AGE, WORKDAYS, NEXTANNIV, DAYSTOANNIV, FORMATDATE), text (CONCAT, LEN, UPPER, LOWER, PROPER, TRIM, LEFT, RIGHT, MID, FIND, CONTAINS, SUBSTITUTE, WORD, INITIALS, REPT, TEXT, PADLEFT, VALUE), logice (IF, AND, OR, NOT, ISEMPTY, IFEMPTY, IFERROR, CHOOSE); operatori + - * / ^ % &, comparații. Editor: verificare pe loc cu poziția erorii, rezultatul pe ultimele înregistrări, propunerea tipului, câmpuri și funcții pe categorii cu descriere și exemplu, operatori, formule gata făcute (vârstă, zile până la aniversare, scadență, TVA, nume complet, inițiale…). Formulele vechi merg în continuare
- [x] 4.22 **Sortare după valorile asociate** (cerință adăugată): în meniul Sortare apar și valorile asociate afișate în listă (ex. Client › Oraș), inclusiv „după lună și zi” la date
- [x] 4.23 **Sortări recente primele** (cerință adăugată): în meniul Sortare, ultimele criterii folosite (până la 5, cel mai recent sus, marcate cu ceas) apar primele; se păstrează pe telefon, per tabel

## Faza 5 – Completare date (formular)
- [x] 5.1 Formular generat dinamic din structura tabelului
- [x] 5.2 Butoane ‹ Precedent · Următor › · Nou · Salvare · Ștergere
- [x] 5.3 Swipe stânga/dreapta între înregistrări
- [x] 5.4 Aplicare default-uri la „Nou” (inclusiv valoarea din înregistrarea precedentă)
- [x] 5.5 Validare la ieșire: Necesar + validări → blocare cu mesaj clar
- [x] 5.6 Tastatură potrivită pe telefon pentru fiecare tip (numeric, email, tel)
- [x] 5.7 Duplicare înregistrare

## Faza 6 – Listă înregistrări
- [x] 6.1 Afișare ca listă de carduri (doar câmpurile „vizibile în listă”)
- [x] 6.2 Marcaj „incomplet” pentru înregistrările vechi cărora le lipsește un câmp Necesar
- [x] 6.3 **Rând totaluri** fix la final (Count/Sum/AVG/Min/Max pe câmpurile configurate)
- [x] 6.4 Căutare globală în tabel
- [x] 6.5 Filtre pe câmpuri (egal, conține, între, da/nu, din listă)
- [x] 6.6 Sortare după orice câmp (crescător/descrescător)
- [x] 6.7 Totalurile se recalculează pe lista filtrată
- [x] 6.8 Performanță: listă fluentă la câteva mii de înregistrări (randare incrementală)

## Faza 7 – Salvare / Deschidere fișiere
- [x] 7.1 **Salvare structură colecție** → fișier `NumeColectie.structura.json` (tabele + câmpuri + liste valori)
- [x] 7.2 **Deschidere structură** → creează colecție nouă goală din fișier
- [x] 7.3 **Salvare date colecție** → fișier `NumeColectie.date.json` (înregistrări + imagini)
- [x] 7.4 **Deschidere date** → încărcare în colecția potrivită (verificare compatibilitate structură; opțiuni: înlocuire / adăugare)
- [x] 7.5 Versiune format fișier, pentru compatibilitate viitoare

## Faza 7B – Import CSV → tabel nou (cerință adăugată)
- [x] 7B.1 Citire CSV: detectare separator (`,` `;` Tab `|`), ghilimele, rânduri pe mai multe linii, diacritice (UTF-8 / Windows-1250)
- [x] 7B.2 Detectare automată tip coloană: text, text lung, număr întreg/zecimal, monedă (după zecimale și nume), dată, oră, dată+oră (cu secunde), Da/Nu, email, telefon, link
- [x] 7B.3 Detectare automată proprietăți: „Alege din listă” pentru valori care se repetă (cu lista de valori), Necesar dacă nu există celule goale, sugestii pentru text, totaluri Sum pentru numere, primele 4 coloane vizibile în listă
- [x] 7B.4 Ecran de verificare înainte de import: nume tabel, primul rând = antet, pentru fiecare coloană: nume, tip, includere, Necesar, listă, multi-selecție, sugestii, vizibil, totaluri; avertisment pentru valori incompatibile cu tipul ales
- [x] 7B.5 Creare tabel + încărcarea valorilor convertite; la final se deschide Design-ul pentru finalizarea proprietăților
- [x] 7B.6 Testat cu `Bani.csv` (6 coloane, 8 rânduri: Stare→listă, Suma→monedă cu Sum 240,00 lei, „in”→dată+oră)

## Faza 8 – Export și partajare
- [x] 8.1 Export CSV (deschidere în Excel, separator `;`, diacritice corecte)
- [x] 8.2 Export Excel (.xlsx)
- [x] 8.3 Import CSV în tabel existent (potrivire coloane cu câmpuri)
- [x] 8.4 Export PDF (listă filtrată + totaluri; prin ecran de tipărire optimizat „Salvează ca PDF”)
- [x] 8.5 Partajare ca text adaptat pentru WhatsApp (*bold*, liste, totaluri) prin Web Share; fallback copiere în clipboard
- [x] 8.6 Partajare o singură înregistrare ca text
- [x] 8.7 **Selectarea înregistrărilor** (cerință adăugată): mod selecție din meniu sau prin apăsare lungă pe card; bife pe carduri, „selectează tot”, totaluri pe selecție; doar cele selectate se partajează, se tipăresc, se exportă sau se șterg; Înapoi iese din selecție
- [x] 8.8 **Export PDF pe telefon**: PDF-ul se generează în aplicație (pagini A4 desenate cu fonturile telefonului, diacritice corecte, antet repetat, totaluri, numerotare pagini), apoi se trimite (WhatsApp, e-mail) sau se salvează. Excel și CSV se pot trimite la fel. „Tipărește” rămâne separat.
- [x] 8.9 Versiunile noi apar imediat: service worker-ul ia întâi din rețea (limită 4 s) și folosește cache-ul doar offline
- [x] 8.10 **Partajare WhatsApp ca în listă** (cerință adăugată): rândurile și ordinea valorilor din cardurile listei, primul rând îngroșat, bifele ca ☑/☐, subtitlurile grupurilor, totalurile așezate ca în subsol
- [x] 8.11 **Alegerea câmpurilor** la partajare, tipărire și PDF: cele vizibile în listă, toate, sau „Alege câmpurile…” (dialog cu bife; cele din afara listei se adaugă câte unul pe rând)
- [x] 8.12 **Șablonul de partajare**: alegerea din „Alege câmpurile…” (inclusiv valorile asociate) se păstrează în tabel și în fișierul cu structura colecției și apare prima în meniu („Șablonul salvat: …”) până la modificare; se folosește la text, tipărire, PDF și Excel

## Faza 9 – Șabloane
- [x] 9.1 Duplicare tabel (doar structură sau structură + date)
- [x] 9.2 *(făcut: Cheltuieli, Inventar, Contacte, Jurnal ore, Facturi cu linii în subtabel, Parole, Cărți – la + „Tabel nou”; folosesc culori pe valori, taburi, grupuri, formule și totaluri pe card)* Șabloane predefinite (ex. Cheltuieli, Inventar, Contacte, Jurnal ore) – *după etapa 2 (P9): includ tipurile noi, taburile, subtabelele și machetele*
- [x] 9.3 *(făcut: meniul tabelului → „Salvează ca șablon…”; șabloanele mele apar la + „Tabel nou” în orice colecție și se pot șterge)* Salvare tabel propriu ca șablon – *după etapa 2 (P9); fișierul unui tabel (`Nume.tabel.json`, E9.4) este baza*

## Faza 10 – Finalizare
- [x] 10.1 *(verificat pe telefon de utilizator, 11.12.2026)* Testare pe Android (Chrome) și iPhone (Safari)
- [x] 10.2 *(verificat pe telefon de utilizator, 11.12.2026)* Testare instalare PWA și funcționare offline
- [x] 10.3 *(verificat și pe telefon de utilizator, 11.12.2026; partea automată făcută în `test/volume.html`: 10 000 de înregistrări + 300 de imagini (18 MB) – salvare ~3 s, citire ~0,4 s, listă ~0,6 s, căutare ~0,1–0,2 s (după păstrarea formatoarelor de numere în `fmtNum`; înainte ~0,7 s), Excel ~0,2 s, copia completă pentru Drive 26 MB în ~1 s, construită pe bucăți (o imagine în memorie odată), verificarea „s-a schimbat ceva?” fără citirea imaginilor ~0,3 s, restaurare ~4 s cu citirea fișierului pe bucăți (~0,6 s), pe calculator. Corectat: încărcarea la derulare se oprea uneori după primele 60 de carduri.)* Testare volum mare de date + imagini (limite spațiu)
- [x] 10.4 *(înlocuit de copia automată în Google Drive, etapa 2 – E8.5)* Mesaj de reamintire backup (salvare date) periodic
- [x] 10.5 *(făcut: ecranul „Ghid de utilizare” (`js/guide.js`, `#/ghid`), din meniul ⋮ al ecranului Colecții și din ecranul gol; 11 secțiuni care se deschid la atingere; testat în `test/guide.html`)* Ghid scurt de utilizare în aplicație
- [x] 10.6 Publicare pe GitHub Pages: https://danixweb.github.io/Colectii/ (HTTPS, necesar pentru cameră, GPS, PWA)

---

## Note tehnice
- Camera, GPS și instalarea PWA funcționează doar prin **HTTPS** (sau `localhost` la dezvoltare), nu prin deschiderea fișierului direct de pe telefon.
- Datele rămân doar pe telefonul respectiv; backup-ul se face cu „Salvare date colecție” (Faza 7).
- Scanare cod de bare: `BarcodeDetector` nativ unde există (Android); pe iPhone e nevoie de o bibliotecă inclusă local.
- Export Excel: bibliotecă mică inclusă local (fără CDN, pentru offline).
