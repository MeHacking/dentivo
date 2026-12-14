// The SQLite file: opening (with or without the data key), migrations and switching encryption.

import Database from 'better-sqlite3-multiple-ciphers';
import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import { LEGEND } from '../shared/dental';

export type Db = Database.Database;

const PLAIN_HEADER = 'SQLite format 3\0';

/** True if the file exists and is not a plain SQLite file (so it is encrypted). */
export function isEncryptedFile(path: string): boolean {
  if (!existsSync(path)) return false;
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(16);
    const read = readSync(fd, buf, 0, 16, 0);
    if (read === 0) return false;
    return buf.toString('latin1') !== PLAIN_HEADER;
  } finally {
    closeSync(fd);
  }
}

function useCipher(db: Db): void {
  // SQLCipher 4 format, so the file can also be opened with standard SQLCipher tools.
  db.pragma("cipher = 'sqlcipher'");
  db.pragma('legacy = 4');
}

function keyText(dataKey: Buffer): string {
  return dataKey.toString('hex');
}

/** Opens (or creates) the database; throws `wrong-key` if the key does not open it. */
export function openDatabase(path: string, dataKey: Buffer | null): Db {
  const db = new Database(path);
  try {
    if (dataKey) {
      useCipher(db);
      db.pragma(`key = '${keyText(dataKey)}'`);
    }
    // Reading the schema fails here, not later, if the key is wrong.
    db.prepare('select count(*) from sqlite_master').get();
  } catch (err) {
    db.close();
    if (err instanceof Error && /not a database|encrypted/i.test(err.message)) {
      throw Object.assign(new Error('wrong-key'), { code: 'wrong-key' });
    }
    throw err;
  }
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

/**
 * Encrypts the open database with the data key, or decrypts it (null).
 * Rekeying does not work in WAL mode, so the journal is switched for the duration.
 */
export function rekeyDatabase(db: Db, dataKey: Buffer | null, encryptedNow: boolean): void {
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.pragma('journal_mode = DELETE');
  if (!encryptedNow) useCipher(db);
  const result = db.pragma(`rekey = '${dataKey ? keyText(dataKey) : ''}'`) as unknown;
  db.pragma('journal_mode = WAL');
  if (!Array.isArray(result)) throw new Error('Promena šifrovanja baze nije uspela.');
}

// Migrations run in order; PRAGMA user_version is the number already applied.
// An applied migration is never changed: add a new one.
const MIGRATIONS: ((db: Db) => void)[] = [
  (db) => {
    db.exec(`
      create table patients (
        id text primary key,
        record_no integer not null,
        jmbg text,
        last_name text not null,
        first_name text not null,
        birth_date text not null default '',
        address text not null default '',
        phone text not null default '',
        anamnesis text not null default '',
        search text not null default '',
        sort_key text not null default '',
        created_at text not null,
        updated_at text not null,
        deleted_at text
      );
      create unique index patients_record_no on patients(record_no) where deleted_at is null;
      create unique index patients_jmbg on patients(jmbg) where deleted_at is null and jmbg is not null;
      create index patients_sort on patients(sort_key);

      create table interventions (
        id text primary key,
        patient_id text not null references patients(id),
        date text not null,
        teeth text not null default '',
        diagnosis text not null default '',
        service text not null default '',
        note text not null default '',
        created_at text not null,
        updated_at text not null,
        deleted_at text
      );
      create index interventions_patient on interventions(patient_id, date);

      -- Legend of the chart; the practice can extend it later.
      create table diagnosis_codes (
        code text primary key,
        label text not null,
        sort integer not null
      );

      -- Tooth chart ("Status" and "Sanacija"): one mark per tooth or tooth surface.
      -- Screens for it come in the next step.
      create table tooth_marks (
        id text primary key,
        patient_id text not null references patients(id),
        chart text not null check (chart in ('status', 'sanacija')),
        tooth integer not null,
        surface text check (surface in ('O', 'M', 'D', 'V', 'L')),
        code text not null,
        note text not null default '',
        created_at text not null,
        updated_at text not null,
        deleted_at text
      );
      create index tooth_marks_patient on tooth_marks(patient_id, chart);
    `);
    const insert = db.prepare('insert into diagnosis_codes (code, label, sort) values (?, ?, ?)');
    LEGEND.forEach((d, i) => insert.run(d.code, d.label, i));
  },
];

export function migrate(db: Db): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      MIGRATIONS[v](db);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
