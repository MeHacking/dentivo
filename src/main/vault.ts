// Access to the data: first start, protection on or off, users, entry and passwords.
//
// Files in the data folder:
//   dentivo.db      the database (encrypted when protection is on)
//   keys.json       protection settings and each user's copy of the data key
//   keys.next.json  only while protection is being switched on or off (see recoverInterruptedSwitch)

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import type { AppState, ProtectionCodes, UserInfo } from '../shared/types';
import { isEncryptedFile, openDatabase, rekeyDatabase, type Db } from './database';
import { AppError } from './errors';
import {
  newDataKey,
  newEntryCode,
  newRecoveryKey,
  normalizeCode,
  readKeyFile,
  removeFile,
  unwrapKey,
  wrapKey,
  writeKeyFile,
  type KeyFile,
  type Protection,
  type StoredUser,
} from './keyring';
import { Repo } from './repo';

export const MIN_PASSWORD = 8;
const MAX_USERS = 20;

export function checkPassword(password: string): void {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw new AppError('weak-password', `Lozinka mora imati bar ${MIN_PASSWORD} znakova.`);
  }
  if (password.length > 200) throw new AppError('weak-password', 'Lozinka je predugačka.');
}

function cleanNames(names: string[]): string[] {
  const clean = names.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
  if (clean.length === 0) throw new AppError('invalid', 'Upišite bar jednog korisnika.');
  if (clean.length > MAX_USERS) throw new AppError('invalid', `Najviše ${MAX_USERS} korisnika.`);
  for (const n of clean) if (n.length > 60) throw new AppError('invalid', 'Ime korisnika: najviše 60 znakova.');
  const folded = clean.map((n) => n.toLowerCase());
  if (new Set(folded).size !== folded.length) throw new AppError('invalid', 'Dva korisnika imaju isto ime.');
  return clean;
}

function info(u: StoredUser): UserInfo {
  return { id: u.id, name: u.name, pending: u.pending };
}

export interface VaultOptions {
  dataDir: string;
  dev?: boolean;
}

export class Vault {
  readonly dataDir: string;
  private readonly dbPath: string;
  private readonly keysPath: string;
  private readonly nextPath: string;
  private readonly dev: boolean;
  private keys: KeyFile | null;
  private db: Db | null = null;
  private repoInstance: Repo | null = null;
  private dataKey: Buffer | null = null;
  private userId: string | null = null;

  constructor(options: VaultOptions) {
    this.dataDir = options.dataDir;
    this.dev = options.dev ?? false;
    mkdirSync(this.dataDir, { recursive: true });
    this.dbPath = join(this.dataDir, 'dentivo.db');
    this.keysPath = join(this.dataDir, 'keys.json');
    this.nextPath = join(this.dataDir, 'keys.next.json');
    this.recoverInterruptedSwitch();
    this.keys = readKeyFile(this.keysPath);
    if (this.keys && !this.keys.protection) this.openPlain();
  }

  /**
   * Switching protection writes keys.next.json, re-encrypts the database, then renames the file.
   * If the computer stopped in between, the database header says which of the two files is right:
   * a plain SQLite header means protection is off.
   */
  private recoverInterruptedSwitch(): void {
    if (!existsSync(this.nextPath)) return;
    const next = readKeyFile(this.nextPath);
    if (next && existsSync(this.dbPath) && isEncryptedFile(this.dbPath) === (next.protection !== null)) {
      renameSync(this.nextPath, this.keysPath);
    } else {
      removeFile(this.nextPath);
    }
  }

  private openPlain(): void {
    this.db = openDatabase(this.dbPath, null);
    this.repoInstance = new Repo(this.db);
  }

  private get protection(): Protection | null {
    return this.keys?.protection ?? null;
  }

  state(): AppState {
    const protection = this.protection;
    const users = protection?.users.map(info) ?? [];
    const current = protection?.users.find((u) => u.id === this.userId);
    let stage: AppState['stage'] = 'ready';
    if (!this.keys) stage = 'setup';
    else if (protection && !this.db) stage = 'login';
    return {
      stage,
      protection: protection !== null,
      users,
      user: current ? info(current) : null,
      dataDir: this.dataDir,
      dev: this.dev,
    };
  }

  /** Patients and interventions; only after entry. */
  get repo(): Repo {
    if (!this.repoInstance) throw new AppError('locked', 'Prijavite se.');
    return this.repoInstance;
  }

  close(): void {
    this.db?.close();
    this.db = null;
    this.repoInstance = null;
    this.dataKey = null;
    this.userId = null;
  }

  // First start -------------------------------------------------------------------------------

  /** Without protection: an ordinary database file. */
  setupWithoutProtection(): void {
    if (this.keys) throw new AppError('already-set-up', 'Aplikacija je već podešena.');
    if (isEncryptedFile(this.dbPath)) {
      throw new AppError('encrypted-db', 'U fascikli je šifrovana baza bez fajla sa ključevima.');
    }
    this.keys = { version: 1, protection: null };
    writeKeyFile(this.keysPath, this.keys);
    this.openPlain();
  }

  /** With protection: users get one-time codes for their first entry. */
  setupWithProtection(names: string[]): ProtectionCodes {
    if (this.keys) throw new AppError('already-set-up', 'Aplikacija je već podešena.');
    if (existsSync(this.dbPath)) {
      throw new AppError('db-exists', 'U fascikli već postoji baza bez fajla sa ključevima.');
    }
    const dataKey = newDataKey();
    const { protection, codes } = this.newProtection(cleanNames(names), dataKey);
    openDatabase(this.dbPath, dataKey).close();
    this.keys = { version: 1, protection };
    writeKeyFile(this.keysPath, this.keys);
    return codes;
  }

  private newProtection(names: string[], dataKey: Buffer): { protection: Protection; codes: ProtectionCodes } {
    const at = new Date().toISOString();
    const recoveryKey = newRecoveryKey();
    const codes: ProtectionCodes = { codes: [], recoveryKey };
    const users = names.map((name): StoredUser => {
      const code = newEntryCode();
      const id = randomUUID();
      codes.codes.push({ id, name, code });
      return { id, name, pending: true, key: wrapKey(dataKey, normalizeCode(code)), createdAt: at };
    });
    return { protection: { users, recovery: wrapKey(dataKey, normalizeCode(recoveryKey)) }, codes };
  }

  // Entry -------------------------------------------------------------------------------------

  private stored(userId: string): StoredUser {
    const u = this.protection?.users.find((x) => x.id === userId);
    if (!u) throw new AppError('no-user', 'Korisnik ne postoji.');
    return u;
  }

  private unlock(dataKey: Buffer, userId: string): void {
    this.db?.close();
    this.db = openDatabase(this.dbPath, dataKey);
    this.repoInstance = new Repo(this.db);
    this.dataKey = dataKey;
    this.userId = userId;
  }

  login(userId: string, password: string): AppState {
    const u = this.stored(userId);
    if (u.pending) throw new AppError('first-entry', 'Ovo je prvi ulazak: upišite kod za prvi ulazak.');
    const key = unwrapKey(u.key, String(password ?? ''));
    if (!key) throw new AppError('wrong-password', 'Pogrešna lozinka.');
    this.unlock(key, u.id);
    return this.state();
  }

  /** First entry: the one-time code, then the user's own password. */
  firstEntry(userId: string, code: string, password: string): AppState {
    const u = this.stored(userId);
    if (!u.pending) throw new AppError('not-first-entry', 'Ovaj korisnik je već postavio lozinku.');
    const key = unwrapKey(u.key, normalizeCode(String(code ?? '')));
    if (!key) throw new AppError('wrong-code', 'Pogrešan kod za prvi ulazak.');
    checkPassword(password);
    this.setUserKey(u.id, wrapKey(key, password), false);
    this.unlock(key, u.id);
    return this.state();
  }

  /** Forgotten password: the recovery key lets the user set a new one. */
  recover(recoveryKey: string, userId: string, password: string): AppState {
    const protection = this.protection;
    if (!protection) throw new AppError('no-protection', 'Zaštita nije uključena.');
    const u = this.stored(userId);
    const key = unwrapKey(protection.recovery, normalizeCode(String(recoveryKey ?? '')));
    if (!key) throw new AppError('wrong-recovery', 'Pogrešan ključ za oporavak.');
    checkPassword(password);
    this.setUserKey(u.id, wrapKey(key, password), false);
    this.unlock(key, u.id);
    return this.state();
  }

  logout(): AppState {
    if (this.protection) this.close();
    return this.state();
  }

  private setUserKey(userId: string, key: StoredUser['key'], pending: boolean): void {
    const protection = this.protection!;
    const users = protection.users.map((x) => (x.id === userId ? { ...x, key, pending } : x));
    this.saveKeys({ version: 1, protection: { ...protection, users } });
  }

  private saveKeys(keys: KeyFile): void {
    writeKeyFile(this.keysPath, keys);
    this.keys = keys;
  }

  // Settings (after entry) ----------------------------------------------------------------------

  private requireUser(): { user: StoredUser; dataKey: Buffer; protection: Protection } {
    const protection = this.protection;
    if (!protection || !this.dataKey || !this.userId) throw new AppError('locked', 'Prijavite se.');
    return { user: this.stored(this.userId), dataKey: this.dataKey, protection };
  }

  private requireOwnPassword(password: string): { user: StoredUser; dataKey: Buffer; protection: Protection } {
    const ctx = this.requireUser();
    if (!unwrapKey(ctx.user.key, String(password ?? ''))) throw new AppError('wrong-password', 'Pogrešna lozinka.');
    return ctx;
  }

  changePassword(current: string, next: string): void {
    const { user, dataKey } = this.requireOwnPassword(current);
    checkPassword(next);
    this.setUserKey(user.id, wrapKey(dataKey, next), false);
  }

  addUser(name: string): ProtectionCodes['codes'][number] {
    const { dataKey, protection } = this.requireUser();
    const [clean] = cleanNames([name]);
    if (protection.users.length >= MAX_USERS) throw new AppError('invalid', `Najviše ${MAX_USERS} korisnika.`);
    if (protection.users.some((u) => u.name.toLowerCase() === clean.toLowerCase())) {
      throw new AppError('invalid', 'Korisnik sa tim imenom već postoji.');
    }
    const code = newEntryCode();
    const user: StoredUser = {
      id: randomUUID(),
      name: clean,
      pending: true,
      key: wrapKey(dataKey, normalizeCode(code)),
      createdAt: new Date().toISOString(),
    };
    this.saveKeys({ version: 1, protection: { ...protection, users: [...protection.users, user] } });
    return { id: user.id, name: user.name, code };
  }

  /** Another user's forgotten password: a new one-time code, and the old password stops working. */
  resetUser(userId: string): ProtectionCodes['codes'][number] {
    const { dataKey, user } = this.requireUser();
    if (userId === user.id) throw new AppError('self', 'Svoju lozinku menjate u delu „Moja lozinka“.');
    const target = this.stored(userId);
    const code = newEntryCode();
    this.setUserKey(target.id, wrapKey(dataKey, normalizeCode(code)), true);
    return { id: target.id, name: target.name, code };
  }

  removeUser(userId: string): void {
    const { user, protection } = this.requireUser();
    if (userId === user.id) throw new AppError('self', 'Ne možete ukloniti sebe.');
    this.stored(userId);
    this.saveKeys({ version: 1, protection: { ...protection, users: protection.users.filter((u) => u.id !== userId) } });
  }

  renameUser(userId: string, name: string): void {
    const { protection } = this.requireUser();
    const [clean] = cleanNames([name]);
    if (protection.users.some((u) => u.id !== userId && u.name.toLowerCase() === clean.toLowerCase())) {
      throw new AppError('invalid', 'Korisnik sa tim imenom već postoji.');
    }
    this.stored(userId);
    this.saveKeys({
      version: 1,
      protection: { ...protection, users: protection.users.map((u) => (u.id === userId ? { ...u, name: clean } : u)) },
    });
  }

  /** A new recovery key; the old one stops working. */
  newRecoveryKey(password: string): string {
    const { dataKey, protection } = this.requireOwnPassword(password);
    const recoveryKey = newRecoveryKey();
    this.saveKeys({ version: 1, protection: { ...protection, recovery: wrapKey(dataKey, normalizeCode(recoveryKey)) } });
    return recoveryKey;
  }

  /** Protection on: the database is encrypted, everybody (also whoever does this) enters with a code. */
  enableProtection(names: string[]): ProtectionCodes {
    if (this.protection) throw new AppError('already-on', 'Zaštita je već uključena.');
    if (!this.db) throw new AppError('locked', 'Baza nije otvorena.');
    const dataKey = newDataKey();
    const { protection, codes } = this.newProtection(cleanNames(names), dataKey);
    const next: KeyFile = { version: 1, protection };
    writeKeyFile(this.nextPath, next);
    rekeyDatabase(this.db, dataKey, false);
    renameSync(this.nextPath, this.keysPath);
    this.keys = next;
    this.close();
    return codes;
  }

  /** Protection off: needs the password; the database becomes an ordinary file again. */
  disableProtection(password: string): AppState {
    this.requireOwnPassword(password);
    const next: KeyFile = { version: 1, protection: null };
    writeKeyFile(this.nextPath, next);
    rekeyDatabase(this.db!, null, true);
    renameSync(this.nextPath, this.keysPath);
    this.keys = next;
    this.dataKey = null;
    this.userId = null;
    return this.state();
  }
}
