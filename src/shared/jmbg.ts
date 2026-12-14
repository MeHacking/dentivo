// JMBG: 13 digits DDMMYYYRRBBBK, K is the control digit (modulo 11).

const WEIGHTS = [7, 6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

export type JmbgCheck =
  | { status: 'empty' }
  | { status: 'invalid'; message: string }
  | { status: 'suspicious'; message: string; birthDate: string | null }
  | { status: 'ok'; birthDate: string | null };

export function checkJmbg(raw: string): JmbgCheck {
  const value = raw.trim();
  if (!value) return { status: 'empty' };
  if (!/^\d{13}$/.test(value)) return { status: 'invalid', message: 'MBG ima tačno 13 cifara.' };
  const digits = [...value].map(Number);
  const sum = WEIGHTS.reduce((acc, w, i) => acc + w * digits[i], 0);
  let control = 11 - (sum % 11);
  if (control > 9) control = 0;
  const birthDate = birthDateFromJmbg(value);
  if (control !== digits[12]) {
    return { status: 'suspicious', message: 'Kontrolna cifra MBG-a se ne slaže. Proverite broj.', birthDate };
  }
  return { status: 'ok', birthDate };
}

/** Birth date as YYYY-MM-DD from the first seven digits, or null if they are not a date. */
export function birthDateFromJmbg(value: string): string | null {
  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const y = Number(value.slice(4, 7));
  const year = y >= 800 ? 1000 + y : 2000 + y;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
