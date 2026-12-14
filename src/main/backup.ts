// Backups: a copy of the database file next to a copy of keys.json.
//
// A backup is two files with the same name: dentivo-2026-12-14_17-30-05.db and .keys.json. The copy is
// the database file itself (after moving the WAL into it), so an encrypted database stays encrypted
// with the same key. Every copy is opened and checked before it counts as made.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import type { BackupInfo } from '../shared/types';
import { isEncryptedFile, type Db } from './database';
import { readKeyFile, type KeyFile } from './keyring';

const NAME = /^dentivo-(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})(?:-(\d+))?\.db$/;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local time in the name: the practice reads it as the time on the wall clock. */
export function backupName(at: Date): string {
  return (
    `dentivo-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}_` +
    `${pad(at.getHours())}-${pad(at.getMinutes())}-${pad(at.getSeconds())}`
  );
}

export function keysPathOf(dbPath: string): string {
  return dbPath.replace(/\.db$/, '.keys.json');
}

function parseName(file: string): Date | null {
  const m = NAME.exec(file);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], m[7] ? +m[7] : 0);
}

/**
 * Opens a database copy and runs SQLite's own check. A fresh copy (`own`) is also switched out of WAL
 * mode, so it is one self-contained file (opening a WAL database leaves -wal and -shm files next to it).
 */
export function checkCopy(path: string, dataKey: Buffer | null, own = false): boolean {
  let db: Db | null = null;
  try {
    db = new Database(path, { readonly: !own, fileMustExist: true });
    if (dataKey) {
      db.pragma("cipher = 'sqlcipher'");
      db.pragma('legacy = 4');
      db.pragma(`key = '${dataKey.toString('hex')}'`);
    }
    if (own) db.pragma('journal_mode = DELETE');
    return db.pragma('quick_check', { simple: true }) === 'ok';
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/** Copies the open database (and its keys) into the folder; returns the new file or throws. */
export function writeBackup(db: Db, dbPath: string, keysPath: string, folder: string, dataKey: Buffer | null, at = new Date()): string {
  mkdirSync(folder, { recursive: true });
  let name = backupName(at);
  for (let i = 2; existsSync(join(folder, `${name}.db`)); i++) name = `${backupName(at)}-${i}`;
  const target = join(folder, `${name}.db`);
  // better-sqlite3 is synchronous: nothing writes between the checkpoint and the copy.
  db.pragma('wal_checkpoint(TRUNCATE)');
  copyFileSync(dbPath, target);
  if (existsSync(keysPath)) copyFileSync(keysPath, keysPathOf(target));
  if (!checkCopy(target, dataKey, true)) {
    removeBackup(target);
    throw new Error('Kopija nije prošla proveru.');
  }
  return target;
}

export function removeBackup(dbPath: string): void {
  rmSync(dbPath, { force: true });
  rmSync(keysPathOf(dbPath), { force: true });
}

export function listBackups(folder: string, location: BackupInfo['location']): BackupInfo[] {
  if (!existsSync(folder)) return [];
  const out: BackupInfo[] = [];
  for (const file of readdirSync(folder)) {
    const at = parseName(file);
    if (!at) continue;
    const path = join(folder, file);
    let keys: KeyFile | null = null;
    try {
      keys = readKeyFile(keysPathOf(path));
    } catch {
      keys = null;
    }
    out.push({
      path,
      name: basename(file, '.db'),
      at: at.toISOString(),
      size: statSync(path).size,
      location,
      encrypted: isEncryptedFile(path),
      users: keys?.protection?.users.map((u) => u.name) ?? [],
    });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/**
 * Which backups stay: the last 10, the newest of each of the last 30 days that have a backup,
 * and the newest of each of the last 12 months that have one. Input is newest first.
 */
export function backupsToKeep<T extends { at: string }>(backups: T[]): Set<T> {
  const keep = new Set<T>(backups.slice(0, 10));
  const days = new Set<string>();
  const months = new Set<string>();
  for (const b of backups) {
    const d = new Date(b.at);
    const day = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const month = `${d.getFullYear()}-${d.getMonth()}`;
    if (!days.has(day) && days.size < 30) {
      days.add(day);
      keep.add(b);
    }
    if (!months.has(month) && months.size < 12) {
      months.add(month);
      keep.add(b);
    }
  }
  return keep;
}

export function pruneBackups(folder: string): number {
  const all = listBackups(folder, 'main');
  const keep = backupsToKeep(all);
  let removed = 0;
  for (const b of all) {
    if (!keep.has(b)) {
      removeBackup(b.path);
      removed++;
    }
  }
  return removed;
}

export function readKeysOfBackup(dbPath: string): KeyFile | null {
  const path = keysPathOf(dbPath);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as KeyFile;
}
