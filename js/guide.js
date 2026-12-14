// Ghid scurt de utilizare (plan 10.5): ecranul #/ghid, cu secțiuni care se deschid la atingere.
import { h, icon } from './ui.js';

// [titlu, iconiță, paragrafe]; un paragraf care e listă (array) devine listă cu puncte
const SECTIONS = [
  ['Pe scurt', 'info', [
    'O colecție este o bază de date cu unul sau mai multe tabele. Fiecare tabel are câmpuri (coloane) și înregistrări (rânduri).',
    'Datele stau doar pe acest telefon. Pentru copii de siguranță folosește Google Drive sau „Salvează datele (fișier)” din meniul colecției.',
    'Butonul rotund + adaugă ce se vede pe ecran: o colecție, un tabel, un câmp sau o înregistrare. Meniul ⋮ are restul opțiunilor.',
    'Butonul mic „?” de lângă un titlu (sau din bara de sus) arată indicațiile acelei zone; îl atingi din nou ca să le ascunzi.',
  ]],
  ['Colecții și tabele', 'db', [
    'În ecranul Colecții, + creează o colecție nouă. Meniul ⋮ al unui card are: Setările colecției (nume, culoare, parola principală, amprenta), salvare și încărcare din fișier, Google Drive, import CSV, duplicare și ștergere.',
    'În colecție, + creează un tabel: gol (alegi tu câmpurile) sau dintr-un șablon (Cheltuieli, Inventar, Contacte, Jurnal ore, Facturi cu linii, Parole, Cărți).',
    'Meniul ⋮ al unui tabel: Design, Setările tabelului (totaluri pe card), duplicare, „Duplică în altă colecție…”, „Mută în altă colecție…”, „Salvează ca șablon…”, ștergere.',
    'Un tabel salvat ca șablon apare la + (Tabel nou) în orice colecție, cu mențiunea „Șablonul meu”.',
    'În cardul unui tabel apar, ca butoane mici, formularele, rapoartele și graficele lui. Atingi unul ca să-l deschizi: formularul arată prima înregistrare din listă, graficul se deschide pe tot ecranul.',
  ]],
  ['Câmpuri (Design)', 'design', [
    'În Design, + adaugă un câmp, iar atingerea unui câmp îl deschide. Ordinea se schimbă trăgând de mânerul din stânga.',
    'Tipuri de câmpuri: text, numere, monedă, dată și oră, Da / Nu, email, telefon, link, imagini, locație GPS, semnătură, cod de bare / QR, parolă criptată, auto-număr, formulă, Alegere și Subtabel.',
    'Setările câmpului sunt pe grupe (General, Afișare, Validare, Evidențiere cu culori, Totaluri…). Atingi titlul unei grupe ca s-o deschizi sau s-o strângi.',
    'La Număr întreg, Număr zecimal și Monedă, grupa Afișare are „Calculator lângă câmp”. În formular apare lângă căsuță iconița unui calculator: pornește de la valoarea din câmp, face + − × ÷, procente („200 + 10%” = 220) și paranteze, iar „Pune în câmp” scrie rezultatul rotunjit la zecimalele câmpului. Pe calculator merge și tastatura (Enter pune rezultatul, Esc închide).',
    'Alegere: valori dintr-o listă proprie (cu categorii) sau din alt tabel, din orice colecție. Poate fi o singură valoare sau mai multe, ca listă, căutare, butoane radio, bife sau etichete.',
    'Formulă: calcule cu alte câmpuri, cu numere, date, texte și condiții. Editorul de formule arată câmpurile și funcțiile disponibile.',
  ]],
  ['Lista înregistrărilor', 'table', [
    'Sus ai Caută, Filtru și Sortare. Meniul ⋮ are partajarea pe WhatsApp, exportul Excel / CSV / PDF, tipărirea, fișele PDF și importul CSV.',
    'Exporturile și partajarea folosesc doar înregistrările afișate: după căutare, filtre și tabul activ.',
    'Gruparea și culorile se aleg în Design, la grupa Afișare, respectiv Evidențiere cu culori, a fiecărui câmp. Bara unui grup are + (înregistrare nouă în grup) și coșul de gunoi (șterge grupul).',
    'Ții apăsat pe o înregistrare ca să intri în selecție: o bifezi pe ea și apoi atingi și altele. Butoanele de sus și meniul ⋮ permit partajarea, tipărirea, exportul sau ștergerea doar a celor bifate.',
    '„Selecții salvate…” din meniul ⋮ păstrează lista așa cum o vezi (filtrele, căutarea, tabul și sortarea), sub un nume, ca s-o redeschizi dintr-o atingere. Înregistrările bifate se pot salva și ele ca selecție (⋮ → „Salvează ca selecție…”).',
    'În fișa unei înregistrări, glisarea spre stânga trece la următoarea, iar spre dreapta la cea precedentă, ca butoanele de jos (modificările se salvează). Glisarea nu pornește din căsuțele de scris, din grafice și din subformulare.',
  ]],
  ['Grafice', 'chart', [
    'Din lista unui tabel, meniul ⋮ → „Grafice…” arată graficele tabelului. + creează unul nou, cu un expert pe 6 pași: tipul, categoria, valorile, împărțirea pe serii, selecția și stilul. Graficul de sus se schimbă la fiecare alegere.',
    'Tipuri: coloane și bare (alăturate, stivuite sau stivuite 100%), linie, arie, combinat (coloane și linie), dispersie, histogramă, Pareto, cascadă, plăcintă, inel, cifră-cheie, indicator și hartă calendar (ultima perioadă, cu variația față de cea dinainte).',
    'Combinat: fiecare valoare e o coloană sau o linie, iar „Axa din dreapta” (pasul Valori) pune o valoare pe altă scară, de exemplu sumele în lei în stânga și numărul înregistrărilor în dreapta.',
    'Dispersie: fiecare înregistrare e un punct, cu un câmp număr sau dată pe orizontală (Axa X) și un câmp număr pe verticală (Axa Y). Opțional: culoarea după un câmp și mărimea punctului după un număr (bule). Atingi un punct ca să-i vezi valorile și „Deschide înregistrarea”.',
    'Histogramă: arată câte înregistrări au valoarea unui câmp numeric în fiecare interval (ex. prețuri 0–100, 100–200…). Intervalele se aleg singure sau le dai lățimea; cu „Serii”, câte o histogramă pe valoare, suprapuse.',
    'Pareto: categoriile de la cea mai mare la cea mai mică, cu procentul cumulat pe axa din dreapta și o linie la 80 %. Coloanele care fac împreună 80 % din total rămân aprinse, iar nota spune câte sunt (regula 80/20: puține cauze, cea mai mare parte din efect).',
    'Cascadă: cum se ajunge la total, pas cu pas: fiecare categorie urcă (verde) sau coboară (roșu) de la totalul de până atunci, iar bara Total arată rezultatul. La pasul Valori, „Scade din total” întoarce semnul pentru înregistrările cu o anumită valoare a unui câmp (ex. Tip = Ieșire). „Creșterea e bună” din Stil schimbă culorile.',
    'Indicator: un semicerc cu ac care arată valoarea ultimei perioade față de o țintă: un număr sau un câmp (ex. Maxim „Bugetul lunii”). Benzile roșu / galben / verde sunt procente din țintă (implicit 70 și 90 %) și se schimbă la Stil; dacă mai puțin e mai bine, verdele trece jos.',
    'Hartă calendar: câte un pătrat pentru fiecare zi (coloanele sunt săptămânile, de luni la duminică), mai închis sau mai deschis după valoarea zilei. Arată ultimele 3, 6 sau 12 luni cu date; atingi o zi pentru valoare și „Vezi înregistrările”.',
    'La coloane, linie, arie și combinat, pasul Stil are „Linie de tendință”: liniară (direcția generală) sau medie mobilă pe 3, 6 sau 12 categorii. Se desenează punctat și apare doar cu categoriile în ordinea lor, fără serii stivuite. La dispersie, tendința e liniară și are R² în legendă: aproape de 1 = punctele stau pe dreaptă.',
    'Categoria grupează înregistrările după un câmp: pe valori, pe primele litere, pe intervale de numere sau, la date, pe zi, săptămână, lună, trimestru ori an. Valorile pot fi numărul înregistrărilor, suma, media, minimul, maximul sau procentul din total.',
    'Câmpuri din alte tabele: la Categorie și Serii, la sfârșitul listei, apar și câmpurile tabelelor legate. Într-un subtabel (ex. Linii), grupa „Din Facturi” are câmpurile înregistrării principale, deci poți arăta suma liniilor pe Client sau pe luna facturii. Prin un câmp „valori din alt tabel” (ex. Furnizor) poți grupa după un câmp al acelui tabel (ex. Tip din Furnizori). Rândurile fără legătură, sau cu o valoare care nu se găsește, intră în „(fără valoare)”.',
    'Din tabelul principal, meniul ⋮ al ecranului Grafice → „Grafic pe Linii…” pornește direct graficul pe subtabel, grupat după un câmp al principalului. Graficele subtabelelor apar și ele în listă, sub „Din Linii (subtabel)”. Dacă un tabel legat e șters, graficul se arată fără acel câmp, cu o notă.',
    'Sursa graficului poate fi tot tabelul, lista afișată (cu căutarea, filtrele și tabul de acum) sau o selecție salvată.',
    '„Grafic din lista afișată…” din meniul ⋮ al listei propune singur graficul după câmpul ales: o dată dă o linie pe lună, un câmp Da / Nu dă un inel, iar celelalte dau coloane.',
    'Pe grafic: atingi o bară, un punct sau o felie ca să vezi valoarea, apoi „Vezi înregistrările” deschide lista doar cu ele. Atingi un nume din legendă ca să ascunzi sau să arăți seria. Cu multe categorii, graficul se derulează în lateral.',
    'Pe graficul deschis, butonul de trimitere dă imaginea PNG (o trimiți pe WhatsApp sau prin e-mail, ori o salvezi). Meniul ⋮ are tabelul cu date și PDF-ul pe o pagină A4.',
  ]],
  ['Panouri de bord', 'dashboard', [
    'Un panou de bord pune pe același ecran grafice din tabelele unei colecții (ex. cheltuielile lunii, veniturile, bugetul). Îl găsești în meniul ⋮ al colecției → „Panouri de bord…”; panourile apar și ca butoane deasupra tabelelor.',
    'În panou, ✎ (Modifică panoul) arată la fiecare placă săgețile (ordinea), ½ / 1 (pe jumătate sau pe toată lățimea) și coșul (scoate placa; graficul rămâne în tabel). „Adaugă un grafic” alege dintre graficele tabelelor sau creează unul nou, care se pune direct pe panou.',
    'Perioada de sus (luna aceasta, luna trecută, ultimele 30 de zile, anul acesta, anul trecut, tot sau între două date) se aplică tuturor plăcilor, după câmpul dată al fiecărui tabel (primul, sau cel ales în ⋮ → „Câmpul dată pentru fiecare tabel”). Plăcile tabelelor fără câmp dată arată „fără filtru”.',
    'Atingi o placă ca să deschizi graficul pe tot ecranul, cu aceeași perioadă. Din ⋮: imaginea PNG a panoului (de trimis) și PDF-ul pe pagini A4.',
    'Pe telefon, plăcile stau una sub alta; cifrele-cheie și indicatoarele „pe jumătate” stau câte două alăturate. Panoul fixat (⋮ al panoului în listă → „Fixează pe cardul colecției”) apare și pe cardul colecției.',
  ]],
  ['Taburi', 'grid', [
    'Taburile împart lista după valorile unui câmp, de exemplu după categorie sau după stare. Fiecare tab arată câte înregistrări are, iar „Toate” le arată pe toate.',
    'Le pornești în Design → câmpul dorit → grupa Afișare → „Afișare ca taburi”. Un tabel poate avea un singur câmp cu taburi.',
    'O înregistrare nouă adăugată dintr-un tab primește automat valoarea tabului.',
  ]],
  ['Subtabele', 'table', [
    'Un subtabel ține mai multe rânduri legate de o singură înregistrare, de exemplu liniile unei facturi.',
    'În Design, + → tipul Subtabel. După salvare se deschide designul subtabelului, unde îi adaugi câmpurile.',
    'Rândurile subtabelului se adaugă din formularul înregistrării master, cu + din dreptul subtabelului.',
    'La „Legături (master → subtabel)” alegi câmpurile copiate automat din master. Când se schimbă în master, se actualizează și în subtabel.',
    'În formule: [Linii] este numărul rândurilor, iar SUM([Linii.Total]) adună un câmp din subtabel. La fel merg AVERAGE, MIN și MAX.',
  ]],
  ['Formulare pentru ecran', 'form', [
    'Fără nicio setare, formularul înregistrării arată câmpurile unul sub altul (Automat).',
    'În Design → grupa Formulare poți crea formulare proprii: câmpurile pe o coloană, pe două coloane, cu etichete în stânga sau cu poza sus.',
    'Editorul de formular este o grilă: tragi un element ca să-l muți, tragi de colț ca să-l mărești, iar panoul de jos schimbă numele, stilul, culorile și chenarul. Ai Anulează și Refă.',
    'În listă, ⋮ → „Deschide cu…” alege formularul folosit, iar „Folosește-l implicit” îl face pe cel standard al tabelului.',
    'Antetul și subsolul formularului apar deasupra și dedesubtul câmpurilor; cu „Fix pe ecran” (proprietățile secțiunii) rămân vizibile la derulare. Casetele calculate din ele pot arăta totaluri, de exemplu =SUM([Sumă]), sau „Înregistrarea [CurrentRecord] din [RecordCount]”.',
    'Formularul continuu (Grilă → Vizualizarea, sau aspectul „Formular continuu (rânduri)”) arată toate înregistrările ca rânduri, cu antetul (numele coloanelor) și subsolul (totalurile) deasupra și dedesubtul listei; căutarea și filtrele schimbă și totalurile. Atingerea unui rând îl deschide.',
    'Subformularul arată înregistrările legate de cea deschisă, chiar din alt tabel sau din altă colecție. + adaugă una nouă cu câmpul legat completat (nu se poate schimba); dacă înregistrarea master e nouă, se salvează mai întâi. Atingerea unui rând îl deschide în formularul lui, iar Înapoi te readuce la master. Cu ⤢ vezi toate rândurile pe tot ecranul.',
    'Totalul din subsolul subformularului poate fi citit de master cu =[Subformular].[Control], de exemplu =[Linii].[Total]. Când schimbi valoarea legată (de exemplu numărul facturii), aplicația te întreabă dacă actualizează și înregistrările legate; la ștergere, cele legate nu se șterg.',
  ]],
  ['Secțiuni și controale (editorul de machete)', 'grid', [
    'Macheta are secțiuni, ca în Access: formularul are Antet, Detaliu și Subsol; raportul are Antet și Subsol raport, Antet și Subsol pagină, Detaliu și secțiunile grupelor. Săgeata din bara secțiunii o strânge sau, dacă e ascunsă, o pornește; ⋮ deschide proprietățile ei (înălțime, culori, poate crește / scădea, pagină nouă), iar marginea de jos îi schimbă înălțimea.',
    'Adaugă pune elementul în secțiunea atinsă ultima dată: casetă legată de un câmp, text fix, casetă calculată, casetă de bifare, imagine fixă (logo), dreptunghi, linie, salt de pagină (în rapoarte), subformular și grafic.',
    'O casetă calculată începe cu „=”: ="Pagina " & [Page] & " din " & [Pages], =DATE(), =FORMAT([Sumă]; "lei"). În antete și subsoluri, =SUM([Sumă]) sau =COUNT(*) se fac pe toate înregistrările. Editorul de expresii are categoria „Raport / formular”.',
    'Subformularul arată un formular al altui tabel (din orice colecție), legat prin una–trei perechi de câmpuri cu valori egale; pentru subtabelul tabelului, legătura e automată. Expertul propune câmpurile cu același nume.',
    'Un element trece în altă secțiune dacă îl tragi peste ea (sau peste bara ei) ori din proprietăți → Altele → Secțiunea. „Selectează mai multe” alege mai multe elemente: le aliniezi, le dai aceeași mărime, le distribui, le copiezi și le lipești în altă secțiune. „Structură” arată toate elementele, pe secțiuni.',
    'Proprietățile au trei taburi: Format (poziție, stil, formatul numărului sau al datei, poate crește), Date (câmpul sau expresia, totalul cumulat în rapoarte) și Altele (numele controlului, vizibil, secțiunea).',
    'În Format, stilul e o bară de iconuri: mărimea, aldin (B) și cursiv (I), culoarea textului (A) și a fondului (găleata) ca pătrate colorate (pătratul tăiat = fără culoare; × de pe colț o scoate), apoi alinierea textului (stânga, centru, dreapta) și pe verticală (sus, mijloc, jos). Un buton de aliniere atins din nou revine la implicit. Pe calculator, cu mouse-ul deasupra unui icon îi vezi numele.',
    'Tot în Format: „Mută” (săgețile mută cu un pas) și „Adâncime”, pentru elementele suprapuse: Adu în față, Un nivel mai în față, Un nivel mai în spate, Trimite în spate. Ordinea se vede în editor și se păstrează în formular și în raport (de exemplu un text peste un dreptunghi colorat sau un câmp peste o imagine). Pe pagină, un element fără culoare de fond e transparent: ca să acopere ce e sub el, dă-i o culoare de fond (găleata). Cu mai multe elemente alese, alinierea, aceeași lățime / înălțime și distribuirea sunt tot iconuri.',
    'Marginile se aleg în „Grilă”: la raport, marginile paginii în mm (sus, jos, stânga, dreapta; implicit 12 mm), la formular spațiul în px din jurul câmpurilor (implicit 0). „La fel pe toate” le face egale cu cea de sus.',
  ]],
  ['Machete A4 și PDF', 'save', [
    'O machetă de tipărire este o fișă A4 (portret sau vedere) pentru o înregistrare. O creezi în Design → „Rapoarte și machete de tipărire” → „Raport nou”, de la zero sau ca o copie a unui formular de ecran. Tot de acolo (sau din listă: ⋮ → „Rapoarte…”) pornesc expertul de raport (câmpuri, grupări, totaluri; aspect tabelar, în trepte, bloc sau pe coloane), etichetele pe coli A4 (cu cod de bare sau QR din câmp) și „Raport din lista afișată”.',
    'Din formularul înregistrării: ⋮ → „Fișă PDF (A4)”. Din listă: ⋮ → „Fișe PDF (o fișă pe înregistrare)” pentru toate înregistrările afișate.',
    'Imaginile intră în PDF la mărimea aleasă în Design → câmpul imagine → grupa Imagini.',
    'PDF-ul se poate tipări, trimite (WhatsApp, e-mail…) sau salva pe telefon. Rapoartele se văd întâi pe ecran (vezi „Rapoarte”).',
    'O machetă poate fi și un raport cu toate înregistrările: în editor, butonul „Raport” alege sursa (tot tabelul, lista afișată acum sau o selecție salvată), paginile cu antetul / subsolul de pagină și parametrii ceruți la deschidere (ex. „Între datele…”, „Categoria…”). Raportul se deschide din listă: ⋮ → „Rapoarte…”, sau din cardul lui din ecranul colecției.',
    'Raportul se așază pe pagini ca în Access: Antetul raportului o dată, Antetul și Subsolul paginii pe fiecare pagină, Antetul și Subsolul grupei la fiecare grupă, Detaliul pentru fiecare înregistrare, Subsolul raportului la final. În subsoluri, =SUM([Sumă]) sau =COUNT(*) dau totalul grupei sau al raportului, [Grupa] numele grupei, iar ="Pagina " & [Page] & " din " & [Pages] numerotarea.',
    'Subraportul arată, pentru fiecare înregistrare, înregistrările legate din alt tabel (cu antetul și totalurile raportului lui); dacă nu încape, continuă pe pagina următoare cu capul de tabel repetat. Fără înregistrări legate, se ascunde („Poate scădea”) sau scrie textul ales.',
    'La deschidere alegi calitatea: Normală sau Înaltă (text mai clar, fișier mai mare).',
  ]],
  ['Rapoarte', 'report', [
    'Din listă: ⋮ → „Rapoarte…” arată rapoartele tabelului, plus „Raport din lista afișată” (tabelar, cu coloanele, gruparea și ordinea listei), „Raport nou cu expertul…” și „Etichete noi…”.',
    'Expertul are 6 pași scurți: sursa, câmpurile, grupările, sortarea și totalurile, aspectul (tabelar, în trepte, bloc sau pe coloane), orientarea și titlul. Raportul creat se poate modifica apoi în editor.',
    'La deschidere, raportul apare pe ecran: glisezi stânga / dreapta între pagini, apropii cu două degete (sau cu − / +), „Potrivește” arată pagina întreagă, iar „Pagina x din y” sare la o pagină. Rapoartele lungi apar pe măsură ce sunt gata; „Oprește” le oprește și păstrează paginile gata.',
    'Sus ai Tipărește și Trimite / salvează PDF. La un raport salvat, butonul Design deschide direct macheta lui în editor. Din ⋮, „Fixează în meniul listei” pune raportul direct în meniul ⋮ al listei, ca să-l deschizi dintr-o atingere.',
    'Șabloanele Cheltuieli, Facturi și Inventar vin cu câte un raport: cheltuielile pe luni cu totaluri, fișa facturii cu liniile, etichete cu cod de bare.',
  ]],
  ['Sortare și grupare', 'sort', [
    'În editorul raportului, butonul „Sortare și grupare” arată nivelurile, ca în Access: „Grupare după [Câmp]” (cel mult 4) și „Sortare după [Câmp]” (cel mult 4). Săgețile schimbă ordinea, coșul șterge nivelul.',
    'O grupare se face pe fiecare valoare, pe primele litere, pe intervale de numere sau, la date, pe zi, săptămână, lună, trimestru ori an. „cu antet” și „cu subsol” adaugă secțiunile grupei în editor, cu numele grupei deja pus.',
    '„mai multe” are „Ține împreună pe pagină” (toată grupa sau antetul cu primul rând) și totalul rapid: alegi Sumă, Medie, Număr, Minim sau Maxim pe un câmp, iar aplicația pune caseta în subsolul grupei, sub coloana câmpului, opțional și totalul general în Subsolul raportului și procentul grupei din total.',
    'Sortările ordonează rândurile din fiecare grupă. Orice schimbare se poate anula cu Anulează.',
  ]],
  ['Etichete', 'grid', [
    '„Etichete noi…” (din listă sau din Design → Raport nou) creează etichete pe coli A4: alegi coala (2 × 7, 3 × 7, 3 × 8, 2 × 4), câmpurile și, dacă vrei, un cod de bare sau un cod QR dintr-un câmp.',
    'În editor, butonul „Etichete” schimbă coala, inclusiv „Personalizat” (mărimea etichetei, marginile colii și distanțele, în mm), ordinea (pe rânduri sau pe coloane) și numărul de copii.',
    'La deschidere alegi eticheta de la care începe (pentru coli folosite parțial), copiile pentru fiecare înregistrare și pagina de probă cu contururile etichetelor: o tipărești pe hârtie obișnuită și o pui peste coală, în lumină.',
    'Tipărește PDF-ul la „mărime reală” (100%), fără „potrivire în pagină”, altfel etichetele nu cad exact pe coală.',
    'Orice casetă dintr-un raport se poate arăta ca cod de bare sau cod QR: în editor, Format → „Afișează ca”.',
  ]],
  ['Coșul de gunoi', 'trash', [
    'Ce ștergi (înregistrări, cu subtabelele și imaginile lor, tabele sau colecții întregi) ajunge în coșul de gunoi. Imediat după ștergere, „Anulează” din mesaj pune totul înapoi.',
    'Coșul se deschide din meniul ⋮ al ecranului Colecții (tot coșul) sau din meniul colecției (doar ce s-a șters din ea). Atingi un element pentru „Restabilește” sau „Șterge definitiv”; cu casetele din stânga alegi mai multe deodată.',
    'Restabilirea păstrează aceleași înregistrări, deci legăturile, subformularele și valorile din alt tabel merg din nou. Dacă tabelul a fost și el șters, îl poți restabili odată cu înregistrarea sau poți pune înregistrarea în alt tabel cu aceleași câmpuri.',
    'Coșul se golește singur după 30 de zile; din ⋮ → „Golirea automată…” alegi 7, 30, 90 de zile sau niciodată. Sus vezi cât spațiu ocupă. Copiile de siguranță (fișiere, Google Drive) nu includ coșul.',
  ]],
  ['Parole și amprentă', 'lock', [
    'Câmpul Parolă (criptată) păstrează valorile criptate cu parola principală a colecției, cerută la prima parolă salvată. Fără parola principală, valorile nu se mai pot citi: păstreaz-o în siguranță.',
    'Parolele se blochează singure după câteva minute fără activitate. Pe telefoanele care permit, deblocarea se poate face cu amprenta sau Face ID (Setările colecției).',
    'La partajare și export, parolele apar „•••••”, cu excepția cazului în care alegi să le incluzi.',
  ]],
  ['Google Drive', 'cloud', [
    'Meniul ⋮ din ecranul Colecții → Google Drive: salvezi toate colecțiile, restaurezi o copie sau deschizi setările.',
    'În Setări Google Drive poți porni copia automată (la 6 ore, 12 ore, o zi, 3 zile sau o săptămână). Se face doar dacă ceva s-a schimbat și doar când telefonul e online.',
    'Pe cardul colecției apare data ultimei copii. O copie se restaurează ca o colecție nouă sau înlocuiește colecția existentă.',
    'Aplicația vede în Drive doar fișierele create de ea.',
  ]],
  ['Instalare și lucru fără internet', 'download', [
    'Din Chrome (Android): meniul ⋮ → „Adaugă pe ecranul de pornire” sau „Instalează aplicația”. Din Safari (iPhone): Partajează → „Adaugă pe ecranul principal”.',
    'După prima deschidere, aplicația funcționează și fără internet. Ai nevoie de internet doar pentru Google Drive și hărți.',
    '„Spațiu ocupat…” din meniul ⋮ arată cât ocupă datele și imaginile pe telefon.',
  ]],
];

export function screenGhid(ctx, el) {
  ctx.setTitle('Ghid de utilizare');
  ctx.back = '#/';
  ctx.setActions([]);
  el.append(h('p', { class: 'muted small guide-intro' }, 'Atinge un titlu ca să deschizi secțiunea.'));
  SECTIONS.forEach(([title, ic, paras], i) => {
    el.append(h('details', { class: 'sec guide', open: i === 0 },
      h('summary', { class: 'sec-h' }, icon(ic), h('h3', {}, title)),
      h('div', { class: 'sec-b' }, paras.map(p => Array.isArray(p)
        ? h('ul', {}, p.map(x => h('li', {}, x)))
        : h('p', {}, p)))));
  });
}

export const GUIDE_SECTIONS = SECTIONS; // pentru teste
