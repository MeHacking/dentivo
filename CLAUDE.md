# dentivo: radni dnevnik

Dnevnik za ljude i Claude sesije. Ažurirati na kraju svakog većeg koraka.

Poslednje ažuriranje: 14.12.2026 (rezervne kopije; pre toga zubni dijagram; pre toga kostur: zaštita i korisnici, lista pacijenata, karton,
intervencije). Repo: github.com/MeHacking/dentivo (javan, `main`).

## Odluke vlasnika (14.12.2026)

- Desktop aplikacija **Electron + React + SQLite**, sve radi offline, podaci u fajlovima aplikacije (ne u
  pregledaču). Repo javan na GitHub-u.
- Zaštita pristupa se bira **pri prvom pokretanju** i menja u **Podešavanjima**. Bez zaštite nema lozinke. Sa
  zaštitom se upiše broj korisnika, a svaki postavlja svoju lozinku pri prvom ulasku.
  - Prvi ulazak ide uz **jednokratni kod** koji aplikacija pokaže pri pravljenju korisnika (Claude, da baza bude
    šifrovana od početka; bez koda bi svako mogao da uđe kao korisnik koji još nije postavio lozinku). Ako vlasnik
    ne želi kodove, to se menja u `vault.ts`, ali onda do prvog ulaska svih podaci nisu zaštićeni.
- **Sanacija** na dijagramu: korisnik je popunjava sam, ništa se ne upisuje automatski iz intervencija.
- **Mlečni zubi** se za sada ne beleže (samo stalni, FDI 11–48).

## Plan

1. ~~Kostur~~ (14.12.2026): zaštita i korisnici, lista pacijenata, karton, intervencije.
2. ~~Zubni dijagram~~ (14.12.2026, vidi „Zubni dijagram“).
3. ~~Rezervne kopije~~ (14.12.2026, vidi „Rezervne kopije“).
4. Dnevnik izmena (ko, kada, šta) i štampa kartona u PDF.
5. Instalacija za Windows (`npm run dist`, electron-builder NSIS); nije probana.
6. Kasnije: cenovnik, zakazivanje, sinhronizacija.

## Kako radi

- Fascikla podataka: `%APPDATA%\dentivo` (razvoj `dentivo-dev`, ili `DENTIVO_DATA_DIR`): `dentivo.db`, `keys.json`.
- `src/main/keyring.ts`: ključ baze (32 nasumična bajta) šifrovan po korisniku (scrypt N=2^15 + AES-256-GCM);
  kodovi i ključ za oporavak bez 0/O/1/I/L, upis bez obzira na velika slova, razmake i crtice.
- `src/main/database.ts`: SQLCipher 4 (`cipher = 'sqlcipher'`, `legacy = 4`), WAL; **`rekey` ne radi u WAL
  režimu**, pa se za promenu prelazi na DELETE i nazad. Migracije po `user_version`; primenjena migracija se ne menja.
- `src/main/vault.ts`: stanja `setup` → `login` → `ready`; uključivanje zaštite piše `keys.next.json`, šifruje
  bazu, pa preimenuje; pri pokretanju zaglavlje baze („SQLite format 3“ = nešifrovana) kaže koji fajl važi.
- `src/main/repo.ts`: pacijenti i intervencije; meko brisanje (`deleted_at`); RB i MBG jedinstveni među
  neobrisanim; pretraga po koloni `search` (bez kvačica, đ kao „dj“ i „d“).
- Ekrani: `src/renderer/src/screens/`; datumi se kucaju kao dd.mm.gggg. (`DateInput` u `ui.tsx`), jer Chromium
  polje za datum prati jezik Windows-a (en-US daje mm/dd/yyyy), a `--lang` u Electron-u 45 to ne menja.

## Zubni dijagram (14.12.2026)

- Dva dijagrama, **Status** i **Sanacija**, jedan ispod drugog, stalni zubi kao na papiru (18–11 | 21–28, 48–41 |
  31–38). Svaki zub je kvadrat sa pet površina; položaj kao na papiru (`surfaceLayout` u `shared/dental.ts`):
  vestibularna ka spolja (gore za gornju vilicu, dole za donju), mezijalna ka sredini, u sredini okluzalna/incizalna.
- Upis: izabere se oznaka iz legende (traka iznad dijagrama), pa klik. **Kl, Ks i P idu na površinu** (jedna
  oznaka po površini; druga je zamenjuje); **Kp, Kg, L, R, Fr i E su za ceo zub** (klik na broj ili bilo gde na
  zubu, više njih na jednom zubu, prikazane kao značke; E precrtava zub). Isti klik ponovo briše. Gumica: površina,
  ili klik na broj briše sve oznake zuba u tom dijagramu. Odluka o tome koja oznaka ide na površinu je Claude-ova
  (uobičajeno u stomatologiji); menja se u `SURFACE_CODES`.
- Ništa se ne prenosi automatski (vlasnik): ni iz intervencija, ni iz Statusa u Sanaciju.
- Ispod svakog dijagrama iste oznake rečima („16 Kl (M, O)“), da ništa ne zavisi samo od boje.
- `repo.ts`: `toggleToothMark`, `eraseToothMarks` (meko brisanje); brisanje kartona briše i oznake.
- Provereno: Vitest 23 (+6 za dijagram); u aplikaciji upis na površine i cele zube u oba dijagrama, poruka kad
  nema izabrane oznake i kad se P klikne na broj, gumica, oznake ostaju posle ponovnog pokretanja.

## Rezervne kopije (14.12.2026)

- Kopija je par fajlova `dentivo-GGGG-MM-DD_HH-MM-SS.db` + `.keys.json` (`src/main/backup.ts`): posle
  `wal_checkpoint(TRUNCATE)` kopira se sam fajl baze (šifrovana ostaje šifrovana istim ključem), kopija se prebaci u
  `journal_mode = DELETE` (jedan fajl, bez -wal/-shm) i proveri (`quick_check`); neispravna se briše.
- **Kada**: pri zatvaranju aplikacije i pri odjavi, i jednom dnevno dok radi (provera na 30 min), samo ako je nešto
  menjano (`total_changes()`; ako je fajl baze menjan posle poslednje kopije, npr. pad aplikacije, sledeća kopija se
  ne preskače). Ručno: „Napravi kopiju sada“.
- **Gde**: `<podaci>/backups` i, ako je podešena, **druga lokacija** (drugi disk ili USB; mora biti van fascikle sa
  podacima). Nedostupna druga lokacija ne zaustavlja kopiju, samo se javi u Podešavanjima. `settings.json` čuva
  drugu lokaciju i vreme poslednje kopije.
- **Čuva se** (`backupsToKeep`): poslednjih 10, najnovija po danu za 30 dana i po mesecu za 12 meseci, u svakoj lokaciji.
- **Vraćanje**: iz liste u Podešavanjima, „Vrati iz fajla…“, ili na prvom pokretanju („Novi računar? Vratite podatke
  iz rezervne kopije“). Pre vraćanja se sadašnji podaci sačuvaju kao nova kopija (vraćanje se može poništiti). Isti
  ključ kao sada: ostaju današnji korisnici i lozinke i korisnik ostaje prijavljen; šifrovana kopija sa drugim ključem
  (novi računar ili zaštita od tada isključivana) traži lozinku korisnika iz te kopije ili ključ za oporavak, i
  posle toga važe korisnici iz kopije. Na ekranu za prijavu vraćanje nije dozvoljeno.
- Posle uključivanja zaštite stare kopije su nešifrovane: Podešavanja to kažu i nude „Obriši nešifrovane kopije“.
- Provereno: Vitest 34 (+11); kvarenjem koda 5 izmena (kopija ostaje u WAL-u, bez kopije pre vraćanja, manje dana,
  vraćanje na ekranu za prijavu, bez provere istim ključem), svih 5 obaraju testove. U aplikaciji: kopija na oba
  mesta, vraćanje iz Podešavanja (13 → 12 pacijenata, nova kopija pre vraćanja), kopija pri zatvaranju prozora,
  prvi ekran sa vezom za vraćanje. Prozori za izbor fascikle i fajla (Windows) nisu kliknuti kroz probu.

## Provereno (14.12.2026)

- Vitest 17 (zaštita, korisnici, prekid pri promeni zaštite, pacijenti, pretraga, intervencije, MBG). Kvarenjem
  koda 3 izmene (isključivanje bez lozinke, oporavak posle prekida, nova lozinka bez koda), sve 3 obaraju testove.
- U aplikaciji (izgrađena verzija, pokretana sa `--remote-debugging-port` i skriptom preko DevTools protokola,
  izmišljeni podaci): prvo pokretanje sa zaštitom, kodovi, prvi ulazak, pogrešna i tačna lozinka, izmišljeni
  pacijenti, pretraga „djordje“, karton, intervencije (pogrešan zub odbijen), datum 31.02. odbijen, isključivanje
  zaštite (fajl postaje običan SQLite) i ponovno uključivanje (12 pacijenata ostalo). Baza i WAL ne sadrže imena u
  čitljivom obliku dok je zaštita uključena.
- `npm run dev` se pokreće i pokazuje prvi ekran.
- Nije probano: štampa kodova, instalacija (`npm run dist`).

## Zamke

- Posle `npm run build` ponovno učitavanje prozora (`location.reload()`) može da zadrži stari CSS; za proveru
  aplikaciju ugasiti i pokrenuti ponovo.

- `better-sqlite3-multiple-ciphers` ima N-API prebuild, pa isti binarni fajl radi u Node-u (testovi) i Electron-u;
  ne treba `electron-rebuild`.
- Na Windows-u se otvorena baza ne može obrisati: testovi otvaraju bazu preko `vault()` iz `tests/helpers.ts`,
  koji je zatvara posle testa.
- `npm audit` javlja upozorenja samo u alatima za build (glob, minimatch, tar kroz electron-builder); `npm audit
  --omit=dev` je čist.

## Pravila rada

- Proza i UI na srpskom (latinica); kod, nazivi, fajlovi i commit poruke na engleskom.
- Stvarni podaci pacijenata nikad u repo ni u testove.
- Biblioteke: proveriti licencu i verziju (stare bar dve nedelje), `--save-exact`.
- Veći posao predložiti i sačekati potvrdu.
