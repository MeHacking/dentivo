import { describe, expect, it } from 'vitest';
import { surfaceLayout } from '../src/shared/dental';
import { emptyPatient, tempDir, vault } from './helpers';

function setup() {
  const v = vault(tempDir());
  v.setupWithoutProtection();
  const p = v.repo.createPatient({ ...emptyPatient, lastName: 'Izmišljenović', firstName: 'Ana' });
  return { r: v.repo, id: p.id };
}

const short = (marks: { chart: string; tooth: number; surface: string | null; code: string }[]) =>
  marks.map((m) => `${m.chart} ${m.tooth} ${m.surface ?? '-'} ${m.code}`);

describe('tooth chart', () => {
  it('caries and fillings go on a surface; one mark per surface, the same click takes it off', () => {
    const { r, id } = setup();
    r.toggleToothMark(id, { chart: 'status', tooth: 16, surface: 'O', code: 'Kl' });
    r.toggleToothMark(id, { chart: 'status', tooth: 16, surface: 'M', code: 'P' });
    // Another code on the same surface replaces the old one.
    expect(short(r.toggleToothMark(id, { chart: 'status', tooth: 16, surface: 'O', code: 'P' }))).toEqual([
      'status 16 M P',
      'status 16 O P',
    ]);
    expect(short(r.toggleToothMark(id, { chart: 'status', tooth: 16, surface: 'O', code: 'P' }))).toEqual(['status 16 M P']);
    expect(() => r.toggleToothMark(id, { chart: 'status', tooth: 16, surface: null, code: 'Kl' })).toThrow(/površinu/);
  });

  it('whole-tooth codes ignore the surface and several can be on one tooth', () => {
    const { r, id } = setup();
    r.toggleToothMark(id, { chart: 'status', tooth: 46, surface: 'D', code: 'L' });
    const marks = r.toggleToothMark(id, { chart: 'status', tooth: 46, surface: null, code: 'Fr' });
    expect(short(marks)).toEqual(['status 46 - Fr', 'status 46 - L']);
    expect(short(r.toggleToothMark(id, { chart: 'status', tooth: 46, surface: 'O', code: 'L' }))).toEqual(['status 46 - Fr']);
  });

  it('Status and Sanacija are separate; nothing is copied from one to the other', () => {
    const { r, id } = setup();
    r.toggleToothMark(id, { chart: 'status', tooth: 36, surface: 'O', code: 'Kl' });
    const marks = r.toggleToothMark(id, { chart: 'sanacija', tooth: 36, surface: 'O', code: 'P' });
    expect(short(marks)).toEqual(['sanacija 36 O P', 'status 36 O Kl']);
    r.createIntervention(id, { date: '2026-12-01', teeth: '36', diagnosis: 'Kl', service: 'Plomba', note: '' });
    expect(r.listToothMarks(id)).toHaveLength(2);
  });

  it('eraser: one surface, or the whole tooth in one chart', () => {
    const { r, id } = setup();
    r.toggleToothMark(id, { chart: 'status', tooth: 11, surface: 'M', code: 'Kl' });
    r.toggleToothMark(id, { chart: 'status', tooth: 11, surface: 'D', code: 'Ks' });
    r.toggleToothMark(id, { chart: 'status', tooth: 11, surface: null, code: 'Kp' });
    r.toggleToothMark(id, { chart: 'sanacija', tooth: 11, surface: null, code: 'L' });
    expect(short(r.eraseToothMarks(id, 'status', 11, 'M'))).toEqual(['sanacija 11 - L', 'status 11 - Kp', 'status 11 D Ks']);
    expect(short(r.eraseToothMarks(id, 'status', 11, null))).toEqual(['sanacija 11 - L']);
  });

  it('rejects unknown charts, teeth, surfaces and codes; deleting the patient removes the marks', () => {
    const { r, id } = setup();
    const ok = { chart: 'status' as const, tooth: 11, surface: 'O' as const, code: 'Kl' };
    expect(() => r.toggleToothMark(id, { ...ok, chart: 'plan' as never })).toThrow(/dijagram/);
    expect(() => r.toggleToothMark(id, { ...ok, tooth: 55 })).toThrow(/zub/);
    expect(() => r.toggleToothMark(id, { ...ok, surface: 'X' as never })).toThrow(/površina/);
    expect(() => r.toggleToothMark(id, { ...ok, code: 'Q' })).toThrow(/oznaka/);
    r.toggleToothMark(id, ok);
    r.deletePatient(id);
    expect(() => r.listToothMarks(id)).toThrow(/nije pronađen/);
    const left = r['db' as never] as unknown as { prepare: (s: string) => { get: () => { n: number } } };
    expect(left.prepare('select count(*) as n from tooth_marks where deleted_at is null').get().n).toBe(0);
  });

  it('surfaces are drawn like the paper chart: vestibular outside, mesial toward the midline', () => {
    expect(surfaceLayout(16)).toEqual({ top: 'V', bottom: 'L', left: 'D', right: 'M' });
    expect(surfaceLayout(21)).toEqual({ top: 'V', bottom: 'L', left: 'M', right: 'D' });
    expect(surfaceLayout(46)).toEqual({ top: 'L', bottom: 'V', left: 'D', right: 'M' });
    expect(surfaceLayout(36)).toEqual({ top: 'L', bottom: 'V', left: 'M', right: 'D' });
  });
});
