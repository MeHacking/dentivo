// Keys for the encrypted database.
//
// The database is encrypted with one random key (the data key). Each user, and the recovery key,
// has its own copy of the data key, encrypted with a key derived from their password (or from the
// one-time code before their first entry). The copies live in keys.json next to the database; the
// data key itself is never written to disk.

import { createCipheriv, createDecipheriv, randomBytes, randomInt, scryptSync } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

export interface Wrapped {
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

export interface StoredUser {
  id: string;
  name: string;
  /** True until the first entry: `key` is then encrypted with the one-time code. */
  pending: boolean;
  key: Wrapped;
  createdAt: string;
}

export interface Protection {
  users: StoredUser[];
  recovery: Wrapped;
}

export interface KeyFile {
  version: 1;
  protection: Protection | null;
}

// scrypt: about 0.1 s per attempt, so guessing passwords is slow.
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function derive(secret: string, salt: Buffer): Buffer {
  return scryptSync(secret.normalize('NFC'), salt, 32, SCRYPT);
}

export function newDataKey(): Buffer {
  return randomBytes(32);
}

export function wrapKey(dataKey: Buffer, secret: string): Wrapped {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derive(secret, salt), iv);
  const data = Buffer.concat([cipher.update(dataKey), cipher.final()]);
  return {
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

/** The data key, or null if the secret is wrong. */
export function unwrapKey(wrapped: Wrapped, secret: string): Buffer | null {
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      derive(secret, Buffer.from(wrapped.salt, 'base64')),
      Buffer.from(wrapped.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(wrapped.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(wrapped.data, 'base64')), decipher.final()]);
  } catch {
    return null;
  }
}

// No 0/O, 1/I/L, so a code read from paper is typed correctly.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomCode(groups: number): string {
  const out: string[] = [];
  for (let g = 0; g < groups; g++) {
    let part = '';
    for (let i = 0; i < 4; i++) part += ALPHABET[randomInt(ALPHABET.length)];
    out.push(part);
  }
  return out.join('-');
}

/** One-time code for a user's first entry: 12 characters. */
export function newEntryCode(): string {
  return randomCode(3);
}

/** Recovery key: 24 characters, kept on paper in the practice. */
export function newRecoveryKey(): string {
  return randomCode(6);
}

/** Codes are typed by hand: case, spaces and dashes do not matter. */
export function normalizeCode(code: string): string {
  const plain = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return plain.match(/.{1,4}/g)?.join('-') ?? '';
}

// keys.json is replaced atomically (write a temporary file, then rename).

export function readKeyFile(path: string): KeyFile | null {
  if (!existsSync(path)) return null;
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as KeyFile;
  if (parsed.version !== 1) throw new Error(`Nepoznata verzija fajla sa ključevima: ${String(parsed.version)}`);
  return parsed;
}

export function writeKeyFile(path: string, file: KeyFile): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(file, null, 2), { encoding: 'utf8' });
  renameSync(tmp, path);
}

export function removeFile(path: string): void {
  rmSync(path, { force: true });
}
