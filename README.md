# dentivo

Kartoni pacijenata za privatnu stomatološku ordinaciju. Aplikacija za Windows koja radi bez interneta;
podaci su u fajlovima na računaru ordinacije, ne u pregledaču i ne na serveru.

## Šta radi danas

- **Prvo pokretanje** pita da li je potrebna zaštita pristupa.
  - **Bez zaštite**: aplikacija se otvara odmah, baza je običan SQLite fajl.
  - **Sa zaštitom**: upiše se koliko korisnika ima i njihova imena. Svako dobija **kod za prvi ulazak**
    (prikazuje se jednom, može da se odštampa) i pri prvom ulasku postavlja svoju lozinku. Baza je na disku
    **šifrovana** (SQLCipher 4). Uz to se pravi **ključ za oporavak** za zaboravljenu lozinku.
- **Podešavanja**: uključivanje i isključivanje zaštite (baza se šifruje ili dešifruje na mestu), dodavanje i
  uklanjanje korisnika, nova lozinka za drugog korisnika (novi kod), promena svoje lozinke, novi ključ za oporavak.
- **Pacijenti**: lista sa pretragom po prezimenu, imenu, RB-u, MBG-u i telefonu (bez obzira na kvačice:
  „djordjevic“ nalazi „Đorđević“).
- **Karton** kao papirni obrazac: MBG (provera kontrolne cifre, datum rođenja iz MBG-a), RB, prezime i ime,
  datum rođenja, adresa stana, telefon, anamneza; tabela intervencija (datum, zub po FDI, dijagnoza iz legende,
  vrsta usluge, napomena).
- **Zubni dijagram** Status i Sanacija: izabere se oznaka iz legende i klikne zub. Karijes (Kl, Ks) i plomba (P)
  idu na površinu zuba, ostale oznake (Kp, Kg, L, R, Fr, E) na ceo zub. Ništa se ne popunjava samo.

- **Rezervne kopije**: same pri zatvaranju i jednom dnevno (ako je nešto menjano), u fascikli `backups` i na drugoj
  lokaciji po izboru (drugi disk, USB). Vraćanje iz Podešavanja, a na novom računaru već sa prvog ekrana.

Ništa se ne briše iz fajla: obrisan karton ili red dobija oznaku vremena brisanja (zbog istorije i kasnije
sinhronizacije).

## Pokretanje (za razvoj)

Potrebno: Node.js 24 i Windows (radi i na macOS-u i Linuxu).

```bash
npm ci
npm run dev        # aplikacija sa ponovnim učitavanjem pri izmeni
npm test           # Vitest
npm run typecheck
npm run build && npm start
npm run dist       # instalacija za Windows (NSIS), u dist/
```

U razvoju su podaci u `%APPDATA%\dentivo-dev` (ili u fascikli iz `DENTIVO_DATA_DIR`), u instaliranoj
aplikaciji u `%APPDATA%\dentivo`. Podešavanja u razvoju imaju dugme za izmišljene pacijente.

## Kako je napravljeno

- **Electron** (glavni proces, `src/main`) + **React** i **Vite** (ekrani, `src/renderer`), TypeScript.
- **SQLite** preko `better-sqlite3-multiple-ciphers` (šifrovanje u formatu SQLCipher 4). Baza je samo u glavnom
  procesu. Ekrani nemaju pristup disku ni Node-u (`contextIsolation`, `sandbox`, CSP); sa bazom razgovaraju
  jednim IPC kanalom, a spisak dozvoljenih poziva je u `src/main/api.ts`.
- **Ključevi** (`src/main/keyring.ts`, `src/main/vault.ts`): baza je šifrovana jednim nasumičnim ključem. Svaki
  korisnik (i ključ za oporavak) ima svoju kopiju tog ključa, šifrovanu ključem izvedenim iz lozinke (scrypt,
  AES-256-GCM), u `keys.json`. Lozinke i sam ključ se nikad ne upisuju na disk.
- Prekid struje dok se zaštita uključuje ili isključuje: aplikacija po zaglavlju baze bira odgovarajući
  `keys.json` (`keys.next.json` se piše pre promene).

## Podaci pacijenata

Stvarni podaci pacijenata **nikad ne ulaze u repo**, ni u testove (samo izmišljeni). `.gitignore` isključuje
baze i ključeve.
