# dentivo: radni dnevnik

Dnevnik za ljude i Claude sesije. Ažurirati na kraju svakog većeg koraka.

Poslednje ažuriranje: 14.12.2026 (kostur: zaštita i korisnici, lista pacijenata, karton, intervencije).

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
2. Zubni dijagram: Status i Sanacija, površine (O, M, D, V, L), oznake iz legende. Tabela `tooth_marks` već postoji.
3. Rezervne kopije: automatske (pri zatvaranju i dnevno), druga lokacija, vraćanje.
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
