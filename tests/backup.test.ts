import { existsSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupsToKeep, checkCopy, keysPathOf } from '../src/main/backup';
import { emptyPatient, tempDir, vault } from './helpers';

const patient = (lastName: string) => ({ ...emptyPatient, lastName, firstName: 'Test' });
const names = (v: ReturnType<typeof vault>) => v.repo.listPatients('').rows.map((p) => p.lastName);

function plainVault() {
  const dir = tempDir();
  const v = vault(dir);
  v.setupWithoutProtection();
  return { dir, v };
}

function protectedVault() {
  const dir = tempDir();
  const v = vault(dir);
  const codes = v.setupWithProtection(['Dr Ana']);
  const [ana] = v.state().users;
  v.firstEntry(ana.id, codes.codes[0].code, 'lozinka-ane-1');
  return { dir, v, ana, codes };
}

describe('making backups', () => {
  it('copies the database and keys, checked; an encrypted database stays encrypted', () => {
    const { v } = protectedVault();
    v.repo.createPatient(patient('Prvi'));
    const status = v.backupNow();
    expect(status.backups).toHaveLength(1);
    const [b] = status.backups;
    expect(b).toMatchObject({ location: 'main', encrypted: true, users: ['Dr Ana'] });
    expect(existsSync(keysPathOf(b.path))).toBe(true);
    // One self-contained file: no -wal or -shm left next to the copy.
    expect(readdirSync(join(b.path, '..')).sort()).toEqual([`${b.name}.db`, `${b.name}.keys.json`]);
    expect(checkCopy(b.path, null)).toBe(false);
    expect(status).toMatchObject({ unsaved: false, error: null });
  });

  it('automatic: once a day and only if something changed; closing backs up changes', () => {
    const { v } = plainVault();
    const day = 24 * 60 * 60 * 1000;
    v.autoBackup();
    expect(v.backupStatus().backups).toHaveLength(0);
    v.repo.createPatient(patient('Prvi'));
    v.autoBackup();
    expect(v.backupStatus().backups).toHaveLength(1);
    v.repo.createPatient(patient('Drugi'));
    v.autoBackup(Date.now() + day / 2);
    expect(v.backupStatus()).toMatchObject({ unsaved: true });
    expect(v.backupStatus().backups).toHaveLength(1);
    v.autoBackup(Date.now() + day + 1000);
    expect(v.backupStatus().backups).toHaveLength(2);
    v.repo.createPatient(patient('Treći'));
    const folder = v.backupStatus().folder;
    v.shutdown();
    const again = vault(join(folder, '..'));
    expect(again.backupStatus().backups).toHaveLength(3);
  });

  it('keeps the last 10, one per day for 30 days and one per month for 12 months', () => {
    const list: { at: string }[] = [];
    const start = new Date(2026, 11, 14, 18).getTime();
    for (let i = 0; i < 3 * 400; i++) list.push({ at: new Date(start - i * 8 * 3600 * 1000).toISOString() });
    const keep = backupsToKeep(list);
    const kept = list.filter((b) => keep.has(b));
    expect(kept.slice(0, 10)).toEqual(list.slice(0, 10));
    const days = new Set(kept.map((b) => new Date(b.at).toDateString()));
    expect(days.size).toBeGreaterThanOrEqual(30);
    const months = new Set(kept.map((b) => b.at.slice(0, 7)));
    expect(months.size).toBe(12);
    expect(kept.length).toBeLessThan(10 + 30 + 12);
  });

  it('second folder: copies there; when it is missing the backup still happens here', () => {
    const { v } = plainVault();
    const usb = join(tempDir(), 'usb');
    v.setSecondBackupFolder(usb);
    v.repo.createPatient(patient('Prvi'));
    let s = v.backupNow();
    expect(s.backups.map((b) => b.location).sort()).toEqual(['main', 'second']);
    rmSync(usb, { recursive: true, force: true });
    v.repo.createPatient(patient('Drugi'));
    s = v.backupNow();
    expect(s.secondError).toMatch(/nije dostupna/);
    expect(s.backups.filter((b) => b.location === 'main')).toHaveLength(2);
    expect(() => v.setSecondBackupFolder(join(v.dataDir, 'x'))).toThrow(/van fascikle/);
  });
});

describe('restoring', () => {
  it('brings back the data of the copy and first backs up the current data', () => {
    const { v } = plainVault();
    v.repo.createPatient(patient('Prvi'));
    const [copy] = v.backupNow().backups;
    v.repo.createPatient(patient('Drugi'));
    v.restoreBackup(copy.path);
    expect(names(v)).toEqual(['Prvi']);
    const all = v.backupStatus().backups;
    expect(all).toHaveLength(2);
    // The restore can be undone with the copy made just before it.
    v.restoreBackup(all.find((b) => b.path !== copy.path)!.path);
    expect(names(v)).toEqual(['Drugi', 'Prvi']);
  });

  it('with protection and the same key: today’s users and passwords stay, the user stays in', () => {
    const { v, ana } = protectedVault();
    v.repo.createPatient(patient('Prvi'));
    const [copy] = v.backupNow().backups;
    v.changePassword('lozinka-ane-1', 'nova-lozinka-1');
    v.repo.createPatient(patient('Drugi'));
    expect(v.restoreBackup(copy.path)).toMatchObject({ stage: 'ready', user: { name: 'Dr Ana' } });
    expect(names(v)).toEqual(['Prvi']);
    v.logout();
    v.login(ana.id, 'nova-lozinka-1');
  });

  it('on a new computer: an encrypted copy needs a password of that copy', () => {
    const { v, ana } = protectedVault();
    v.repo.createPatient(patient('Prvi'));
    const [copy] = v.backupNow().backups;
    const fresh = vault(tempDir());
    expect(fresh.state().stage).toBe('setup');
    expect(() => fresh.restoreBackup(copy.path)).toThrow(/lozinku jednog korisnika/);
    expect(() => fresh.restoreBackup(copy.path, 'pogresna-lozinka')).toThrow(/ne otvara/);
    expect(fresh.restoreBackup(copy.path, 'lozinka-ane-1')).toMatchObject({ stage: 'login', users: [{ name: 'Dr Ana' }] });
    fresh.login(ana.id, 'lozinka-ane-1');
    expect(names(fresh)).toEqual(['Prvi']);
  });

  it('the recovery key also opens a copy; a plain copy needs nothing', () => {
    const { v, codes } = protectedVault();
    v.repo.createPatient(patient('Prvi'));
    const [copy] = v.backupNow().backups;
    const fresh = vault(tempDir());
    expect(fresh.restoreBackup(copy.path, codes.recoveryKey.toLowerCase()).stage).toBe('login');

    const p = plainVault();
    p.v.repo.createPatient(patient('Prvi'));
    const [plain] = p.v.backupNow().backups;
    const other = vault(tempDir());
    expect(other.restoreBackup(plain.path).stage).toBe('ready');
    expect(names(other)).toEqual(['Prvi']);
  });

  it('not on the login screen, and only files that are backups', () => {
    const { v } = protectedVault();
    v.repo.createPatient(patient('Prvi'));
    const [copy] = v.backupNow().backups;
    expect(() => v.restoreBackup(join(v.dataDir, 'dentivo.db'))).toThrow(/nije rezervna kopija/);
    v.logout();
    expect(() => v.restoreBackup(copy.path)).toThrow(/Prijavite/);
  });

  it('after protection is switched on, unencrypted older copies can be deleted', () => {
    const { v } = plainVault();
    v.repo.createPatient(patient('Prvi'));
    v.backupNow();
    const codes = v.enableProtection(['Dr Ana']);
    const [ana] = v.state().users;
    v.firstEntry(ana.id, codes.codes[0].code, 'lozinka-ane-1');
    expect(v.backupStatus().plainWhileProtected).toBe(1);
    expect(v.deletePlainBackups()).toMatchObject({ plainWhileProtected: 0, backups: [] });
  });
});


describe('after the app was not closed normally', () => {
  it('changes made after the last backup still count on the next start', () => {
    const { dir, v } = plainVault();
    v.repo.createPatient(patient('Prvi'));
    v.backupNow();
    // Change the file a little later, then "crash": close without the closing backup.
    const later = Date.now() + 5000;
    v.repo.createPatient(patient('Drugi'));
    v.close();
    const db = join(dir, 'dentivo.db');
    utimesSync(db, later / 1000, later / 1000);
    const again = vault(dir);
    expect(again.backupStatus().unsaved).toBe(true);
  });
});
