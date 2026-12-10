# Configurarea Google Drive (o singură dată)

Aplicația salvează colecțiile în Google Drive-ul tău direct din browser. Pentru asta Google cere un **Client ID**: un identificator public al aplicației (nu este o parolă și nu e secret). Se creează gratuit, o singură dată.

## Pași

1. Intră pe <https://console.cloud.google.com> cu contul tău Google și creează un **proiect nou** (de exemplu „Colecții”).
2. **APIs & Services → Library**: caută **Google Drive API** și apasă **Enable**.
3. **APIs & Services → OAuth consent screen** (în versiunile noi: **Google Auth Platform → Branding / Audience**):
   - tip **External**;
   - numele aplicației („Colecții”), emailul tău pentru suport și pentru contact;
   - la **Data access / Scopes** nu e nevoie de nimic special: aplicația cere doar `drive.file`;
   - la **Audience → Test users** adaugă contul (sau conturile) Google cu care vei folosi aplicația.
     Cât timp aplicația este „In testing”, doar aceste conturi se pot conecta. Dacă apeși **Publish app**, se poate conecta oricine; pentru `drive.file` Google nu cere verificare.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**;
   - **Authorized JavaScript origins**: `https://danixweb.github.io`
     (pentru teste pe calculator poți adăuga și `http://localhost:8765`);
   - **Authorized redirect URIs**: nu e nevoie.
5. Copiază **Client ID**-ul (se termină cu `.apps.googleusercontent.com`).
6. Pune Client ID-ul într-unul din aceste locuri:
   - în aplicație: **Colecții ⋮ → Google Drive… → Setări Google Drive… → Client ID…** (rămâne pe telefonul respectiv);
   - sau în fișierul `js/config.js` (`GOOGLE_CLIENT_ID = '…'`), ca să fie valabil pe toate telefoanele.

## Ce face aplicația în Drive

- Folosește doar permisiunea **`drive.file`**: vede și modifică **numai fișierele create de ea**, nu restul Drive-ului tău.
- Copiile stau în dosarul **„Colecții (aplicație)”**, câte un fișier pentru fiecare copie: `Nume.colectie.AAAA-LL-ZZ OO-MM.json`. Fișierul conține structura, datele și imaginile. Valorile câmpurilor Parolă rămân criptate: fără parola principală nu pot fi citite nici din Drive.
- Pentru fiecare colecție se păstrează ultimele N copii (implicit 5). Cele mai vechi se șterg automat.
- **Copia automată** (opțională, din Setări): când pornești aplicația (și apoi la fiecare jumătate de oră), dacă a trecut intervalul ales, colecțiile modificate se salvează. Colecțiile nemodificate nu se mai încarcă.
  Google păstrează conectarea doar cât timp aplicația este deschisă (aproximativ o oră, apoi se reînnoiește). După repornirea aplicației, primul salvat cere o atingere: în ecranul Colecții apare butonul **„Salvează acum”**.
- **Restaurarea** (din meniul aplicației sau al colecției) se poate face în două feluri:
  - ca **colecție nouă**;
  - prin **înlocuirea** colecției existente, cu confirmare. Colecția nouă se scrie întâi și abia apoi se șterge cea veche.
