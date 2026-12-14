import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isEncryptedFile } from '../src/main/database';
import type { Vault } from '../src/main/vault';
import { emptyPatient, tempDir, vault } from './helpers';

const patient = { ...emptyPatient, lastName: 'Izmišljenović', firstName: 'Petar' };

function codeOf(codes: { codes: { name: string; code: string }[] }, name: string): string {
  return codes.codes.find((c) => c.name === name)!.code;
}

describe('first start', () => {
  it('starts in setup, and without protection opens an ordinary database', () => {
    const dir = tempDir();
    const v = vault(dir);
    expect(v.state().stage).toBe('setup');
    v.setupWithoutProtection();
    expect(v.state()).toMatchObject({ stage: 'ready', protection: false, user: null });
    v.repo.createPatient(patient);
    v.close();
    expect(isEncryptedFile(join(dir, 'dentivo.db'))).toBe(false);

    const again = vault(dir);
    expect(again.state().stage).toBe('ready');
    expect(again.repo.listPatients('').total).toBe(1);
    again.close();
  });

  it('with protection: encrypted file, each user enters first with a one-time code', () => {
    const dir = tempDir();
    const v = vault(dir);
    const codes = v.setupWithProtection(['Dr Ana', 'Sestra Mila']);
    expect(codes.codes.map((c) => c.name)).toEqual(['Dr Ana', 'Sestra Mila']);
    expect(codes.recoveryKey).toMatch(/^([A-Z0-9]{4}-){5}[A-Z0-9]{4}$/);
    expect(isEncryptedFile(join(dir, 'dentivo.db'))).toBe(true);
    expect(v.state()).toMatchObject({ stage: 'login', protection: true });
    expect(() => v.repo).toThrow(/Prijavite/);

    const ana = v.state().users.find((u) => u.name === 'Dr Ana')!;
    expect(ana.pending).toBe(true);
    expect(() => v.login(ana.id, 'bilo-šta-123')).toThrow(/prvi ulazak/);
    expect(() => v.firstEntry(ana.id, 'AAAA-BBBB-CCCC', 'lozinka-ane-1')).toThrow(/Pogrešan kod/);
    expect(() => v.firstEntry(ana.id, codeOf(codes, 'Dr Ana'), 'kratka')).toThrow(/bar 8/);
    // Lower case and without dashes also works: the code is typed from paper.
    const typed = codeOf(codes, 'Dr Ana').toLowerCase().replace(/-/g, ' ');
    expect(v.firstEntry(ana.id, typed, 'lozinka-ane-1')).toMatchObject({ stage: 'ready', user: { name: 'Dr Ana', pending: false } });
    v.repo.createPatient(patient);
    v.close();

    // The code no longer works, the password does; nothing secret is in keys.json in plain text.
    const v2 = vault(dir);
    expect(() => v2.firstEntry(ana.id, codeOf(codes, 'Dr Ana'), 'nova-lozinka-1')).toThrow(/već postavio/);
    expect(() => v2.login(ana.id, 'pogresna-lozinka')).toThrow(/Pogrešna lozinka/);
    v2.login(ana.id, 'lozinka-ane-1');
    expect(v2.repo.listPatients('').total).toBe(1);
    const keys = readFileSync(join(dir, 'keys.json'), 'utf8');
    expect(keys).not.toContain('lozinka-ane-1');
    expect(keys).not.toContain(codeOf(codes, 'Sestra Mila'));
    v2.close();
  });

  it('a database file without keys is not overwritten', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'dentivo.db'), 'x'.repeat(4096));
    const v = vault(dir);
    expect(() => v.setupWithProtection(['Dr Ana'])).toThrow(/već postoji baza/);
    expect(() => v.setupWithoutProtection()).toThrow(/šifrovana baza/);
  });
});

function protectedVault() {
  const dir = tempDir();
  const v = vault(dir);
  const codes = v.setupWithProtection(['Dr Ana', 'Sestra Mila']);
  const [ana, mila] = v.state().users;
  v.firstEntry(ana.id, codeOf(codes, 'Dr Ana'), 'lozinka-ane-1');
  return { dir, v, codes, ana, mila };
}

describe('users and passwords', () => {
  it('recovery key sets a new password', () => {
    const { v, codes, ana } = protectedVault();
    v.logout();
    expect(() => v.recover('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', ana.id, 'nova-lozinka-1')).toThrow(/oporavak/);
    v.recover(codes.recoveryKey, ana.id, 'nova-lozinka-1');
    v.logout();
    expect(() => v.login(ana.id, 'lozinka-ane-1')).toThrow(/Pogrešna/);
    v.login(ana.id, 'nova-lozinka-1');
  });

  it('change password, new recovery key', () => {
    const { v, codes, ana } = protectedVault();
    expect(() => v.changePassword('pogresna-1', 'druga-lozinka-1')).toThrow(/Pogrešna/);
    v.changePassword('lozinka-ane-1', 'druga-lozinka-1');
    const fresh = v.newRecoveryKey('druga-lozinka-1');
    v.logout();
    expect(() => v.recover(codes.recoveryKey, ana.id, 'treca-lozinka-1')).toThrow(/oporavak/);
    v.recover(fresh, ana.id, 'treca-lozinka-1');
  });

  it('add, reset and remove users', () => {
    const { v, ana, mila } = protectedVault();
    const added = v.addUser('Dr Marko');
    expect(() => v.addUser('dr marko')).toThrow(/već postoji/);
    expect(() => v.removeUser(ana.id)).toThrow(/sebe/);
    expect(() => v.resetUser(ana.id)).toThrow(/Moja lozinka/);
    v.logout();
    v.firstEntry(added.id, added.code, 'lozinka-marka-1');

    // Mila forgot her password: a new code, the old password stops working.
    v.firstEntry(mila.id, protectedCode(v, mila.id), 'lozinka-mile-1');
    v.logout();
    v.login(added.id, 'lozinka-marka-1');
    const reset = v.resetUser(mila.id);
    v.removeUser(ana.id);
    expect(v.state().users.map((u) => u.name)).toEqual(['Sestra Mila', 'Dr Marko']);
    v.logout();
    expect(() => v.login(mila.id, 'lozinka-mile-1')).toThrow(/prvi ulazak/);
    v.firstEntry(mila.id, reset.code, 'nova-mila-123');
    expect(() => v.login(ana.id, 'lozinka-ane-1')).toThrow(/ne postoji/);
  });
});

// Mila's code from setup is not kept by the vault; a reset by someone logged in hands out a new one.
function protectedCode(v: Vault, userId: string): string {
  return v.resetUser(userId).code;
}

describe('switching protection', () => {
  it('off → on encrypts the existing data, on → off decrypts it', () => {
    const dir = tempDir();
    const db = join(dir, 'dentivo.db');
    const v = vault(dir);
    v.setupWithoutProtection();
    v.repo.createPatient(patient);

    const codes = v.enableProtection(['Dr Ana']);
    expect(isEncryptedFile(db)).toBe(true);
    expect(v.state().stage).toBe('login');
    expect(readFileSync(db).includes(Buffer.from('Izmišljenović'))).toBe(false);
    const [ana] = v.state().users;
    v.firstEntry(ana.id, codeOf(codes, 'Dr Ana'), 'lozinka-ane-1');
    expect(v.repo.listPatients('').rows[0].lastName).toBe('Izmišljenović');

    expect(() => v.disableProtection('pogresna-1')).toThrow(/Pogrešna/);
    expect(v.disableProtection('lozinka-ane-1')).toMatchObject({ stage: 'ready', protection: false, users: [] });
    expect(isEncryptedFile(db)).toBe(false);
    v.repo.createPatient({ ...patient, firstName: 'Jovan' });
    v.close();

    const again = vault(dir);
    expect(again.state().stage).toBe('ready');
    expect(again.repo.listPatients('').total).toBe(2);
    again.close();
  });

  it('a switch interrupted before or after encrypting picks the keys that match the file', () => {
    // After encrypting, before the rename: keys.next.json is the right one.
    const dir = tempDir();
    const v = vault(dir);
    v.setupWithoutProtection();
    const plainKeys = readFileSync(join(dir, 'keys.json'), 'utf8');
    v.repo.createPatient(patient);
    const codes = v.enableProtection(['Dr Ana']);
    const onKeys = readFileSync(join(dir, 'keys.json'), 'utf8');
    writeFileSync(join(dir, 'keys.next.json'), onKeys);
    writeFileSync(join(dir, 'keys.json'), plainKeys);
    const after = vault(dir);
    expect(after.state()).toMatchObject({ stage: 'login', protection: true });
    const [ana] = after.state().users;
    after.firstEntry(ana.id, codeOf(codes, 'Dr Ana'), 'lozinka-ane-1');
    expect(after.repo.listPatients('').total).toBe(1);
    after.close();

    // Before encrypting: keys.next.json is dropped, the plain database still opens.
    const dir2 = tempDir();
    const w = vault(dir2);
    w.setupWithoutProtection();
    w.repo.createPatient(patient);
    w.close();
    writeFileSync(join(dir2, 'keys.next.json'), onKeys);
    const before = vault(dir2);
    expect(before.state()).toMatchObject({ stage: 'ready', protection: false });
    expect(before.repo.listPatients('').total).toBe(1);
    before.close();
  });
});
