// Teeth (FDI) and the legend of the paper chart.

import type { DiagnosisCode } from './types';

/** Permanent teeth as the paper chart shows them: upper 18–11 | 21–28, lower 48–41 | 31–38. */
export const UPPER_TEETH = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER_TEETH = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

const PERMANENT = new Set([...UPPER_TEETH, ...LOWER_TEETH]);

export function isPermanentTooth(n: number): boolean {
  return PERMANENT.has(n);
}

/** Legend printed at the bottom of the paper chart. */
export const LEGEND: DiagnosisCode[] = [
  { code: 'Kl', label: 'karijes prvog stepena' },
  { code: 'Ks', label: 'sekundarni karijes' },
  { code: 'Kp', label: 'pulpitis' },
  { code: 'Kg', label: 'gangrena zuba' },
  { code: 'P', label: 'plomba' },
  { code: 'L', label: 'lečen zub' },
  { code: 'R', label: 'koren zuba' },
  { code: 'Fr', label: 'fraktura zuba' },
  { code: 'E', label: 'izvađen zub' },
];

/**
 * Reads the "Zub" field of an intervention: FDI numbers separated by commas or spaces.
 * Returns the normalised text ("36, 37") or an error in Serbian.
 */
export function parseTeeth(text: string): { ok: true; value: string } | { ok: false; error: string } {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const seen: number[] = [];
  for (const part of parts) {
    const n = /^\d{2}$/.test(part) ? Number(part) : NaN;
    if (!isPermanentTooth(n)) {
      return { ok: false, error: `„${part}“ nije oznaka stalnog zuba (11–18, 21–28, 31–38, 41–48).` };
    }
    if (!seen.includes(n)) seen.push(n);
  }
  return { ok: true, value: seen.join(', ') };
}
