import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { Vault } from '../src/main/vault';

const dirs: string[] = [];
const vaults: Vault[] = [];

/** A vault closed after the test (Windows cannot delete an open database file). */
export function vault(dataDir: string): Vault {
  const v = new Vault({ dataDir });
  vaults.push(v);
  return v;
}

/** A fresh, empty data folder for one test; deleted afterwards. */
export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dentivo-test-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const v of vaults.splice(0)) v.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Made-up JMBG with a correct control digit (first 12 digits given). */
export function fakeJmbg(first12: string): string {
  const w = [7, 6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = [...first12].reduce((a, c, i) => a + w[i] * Number(c), 0);
  let k = 11 - (sum % 11);
  if (k > 9) k = 0;
  return first12 + k;
}

export const emptyPatient = {
  recordNo: null,
  jmbg: '',
  lastName: '',
  firstName: '',
  birthDate: '',
  address: '',
  phone: '',
  anamnesis: '',
};
