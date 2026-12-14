import { describe, expect, it } from 'vitest';
import { checkJmbg } from '../src/shared/jmbg';
import { parseTeeth } from '../src/shared/dental';
import { emptyPatient, fakeJmbg, tempDir, vault } from './helpers';

function repo() {
  const v = vault(tempDir());
  v.setupWithoutProtection();
  return v.repo;
}

const visit = { date: '2026-12-01', teeth: '36', diagnosis: 'Kl', service: 'Kompozitna plomba', note: '' };

describe('patients', () => {
  it('RB is given automatically and must be unique', () => {
    const r = repo();
    const a = r.createPatient({ ...emptyPatient, lastName: 'Ilić', firstName: 'Ana' });
    const b = r.createPatient({ ...emptyPatient, lastName: 'Ilić', firstName: 'Bora' });
    expect([a.recordNo, b.recordNo]).toEqual([1, 2]);
    expect(() => r.updatePatient(b.id, { ...b, recordNo: 1 })).toThrow(/RB 1/);
    expect(r.updatePatient(b.id, { ...b, recordNo: 40 }).recordNo).toBe(40);
    expect(r.nextRecordNo()).toBe(41);
  });

  it('checks required fields, JMBG and dates', () => {
    const r = repo();
    expect(() => r.createPatient({ ...emptyPatient, lastName: 'Ilić' })).toThrow(/obavezni/);
    const base = { ...emptyPatient, lastName: 'Ilić', firstName: 'Ana' };
    expect(() => r.createPatient({ ...base, jmbg: '123' })).toThrow(/13 cifara/);
    expect(() => r.createPatient({ ...base, birthDate: '1990-02-30' })).toThrow(/datum/);
    const jmbg = fakeJmbg('010199071000');
    r.createPatient({ ...base, jmbg });
    expect(() => r.createPatient({ ...base, firstName: 'Druga', jmbg })).toThrow(/MBG-om već postoji/);
  });

  it('finds patients without diacritics, by RB, phone and JMBG', () => {
    const r = repo();
    r.createPatient({ ...emptyPatient, lastName: 'Đorđević', firstName: 'Živko', phone: '060 123 4567' });
    r.createPatient({ ...emptyPatient, lastName: 'Čolić', firstName: 'Šana', jmbg: fakeJmbg('150598571500') });
    r.createPatient({ ...emptyPatient, lastName: 'Ilić', firstName: 'Ana' });
    const names = (q: string) => r.listPatients(q).rows.map((p) => p.lastName);
    expect(names('djordjevic')).toEqual(['Đorđević']);
    expect(names('dordevic ziv')).toEqual(['Đorđević']);
    expect(names('ĐORĐ')).toEqual(['Đorđević']);
    expect(names('colic sana')).toEqual(['Čolić']);
    expect(names('0601234567')).toEqual(['Đorđević']);
    expect(names('1505985')).toEqual(['Čolić']);
    expect(names('ana')).toEqual(['Čolić', 'Ilić']);
    expect(names('%')).toEqual([]);
    expect(r.listPatients('').total).toBe(3);
  });

  it('deleting hides the patient and frees RB and JMBG', () => {
    const r = repo();
    const jmbg = fakeJmbg('010199071000');
    const p = r.createPatient({ ...emptyPatient, lastName: 'Ilić', firstName: 'Ana', jmbg });
    r.createIntervention(p.id, visit);
    r.deletePatient(p.id);
    expect(r.listPatients('').total).toBe(0);
    expect(() => r.getPatient(p.id)).toThrow(/nije pronađen/);
    expect(r.createPatient({ ...emptyPatient, lastName: 'Novi', firstName: 'Pacijent', jmbg, recordNo: 1 }).recordNo).toBe(1);
  });
});

describe('interventions', () => {
  it('adds, changes and removes rows in date order; shows the last visit in the list', () => {
    const r = repo();
    const p = r.createPatient({ ...emptyPatient, lastName: 'Ilić', firstName: 'Ana' });
    r.createIntervention(p.id, { ...visit, date: '2026-12-05' });
    const rows = r.createIntervention(p.id, { ...visit, date: '2026-11-02', teeth: '21 11 21' });
    expect(rows.map((x) => [x.date, x.teeth])).toEqual([
      ['2026-11-02', '21, 11'],
      ['2026-12-05', '36'],
    ]);
    expect(r.listPatients('').rows[0].lastVisit).toBe('2026-12-05');
    const changed = r.updateIntervention(rows[0].id, { ...visit, date: '2026-12-20', note: 'kontrola' });
    expect(changed[1]).toMatchObject({ date: '2026-12-20', note: 'kontrola' });
    expect(r.deleteIntervention(changed[0].id)).toHaveLength(1);
  });

  it('rejects unknown teeth, missing date and empty rows', () => {
    const r = repo();
    const p = r.createPatient({ ...emptyPatient, lastName: 'Ilić', firstName: 'Ana' });
    expect(() => r.createIntervention(p.id, { ...visit, teeth: '19' })).toThrow(/19/);
    expect(() => r.createIntervention(p.id, { ...visit, teeth: '55' })).toThrow(/stalnog zuba/);
    expect(() => r.createIntervention(p.id, { ...visit, date: '' })).toThrow(/obavezan/);
    expect(() => r.createIntervention(p.id, { ...visit, diagnosis: '', service: '' })).toThrow(/dijagnozu ili vrstu/);
  });

  it('the legend of the paper chart is in the database', () => {
    expect(repo().diagnosisCodes().map((d) => d.code)).toEqual(['Kl', 'Ks', 'Kp', 'Kg', 'P', 'L', 'R', 'Fr', 'E']);
  });
});

describe('helpers', () => {
  it('JMBG control digit and birth date', () => {
    expect(checkJmbg(fakeJmbg('010199071000'))).toEqual({ status: 'ok', birthDate: '1990-01-01' });
    expect(checkJmbg(fakeJmbg('290200571000'))).toMatchObject({ status: 'ok', birthDate: null });
    const good = fakeJmbg('150598571500');
    const bad = good.slice(0, 12) + ((Number(good[12]) + 1) % 10);
    expect(checkJmbg(bad)).toMatchObject({ status: 'suspicious', birthDate: '1985-05-15' });
    expect(checkJmbg('')).toEqual({ status: 'empty' });
  });

  it('teeth field', () => {
    expect(parseTeeth('')).toEqual({ ok: true, value: '' });
    expect(parseTeeth('18, 48;28 38')).toEqual({ ok: true, value: '18, 48, 28, 38' });
    expect(parseTeeth('1')).toMatchObject({ ok: false });
  });
});
