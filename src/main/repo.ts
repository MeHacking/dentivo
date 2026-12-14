// Patients and interventions. Nothing is deleted from the file: deleting sets deleted_at,
// so the history stays and later synchronisation can carry deletions too.

import { randomUUID } from 'node:crypto';
import { CHARTS, isLegendCode, isPermanentTooth, isSurfaceCode, parseTeeth, SURFACES } from '../shared/dental';
import { checkJmbg } from '../shared/jmbg';
import { fold, searchText } from '../shared/text';
import type {
  DiagnosisCode,
  Intervention,
  InterventionInput,
  Patient,
  PatientInput,
  PatientList,
  PatientRow,
  ToothMark,
  ToothMarkInput,
} from '../shared/types';
import type { Db } from './database';
import { AppError } from './errors';

const LIST_LIMIT = 200;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function now(): string {
  return new Date().toISOString();
}

function text(value: unknown, max: number, field: string): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length > max) throw new AppError('invalid', `${field}: najviše ${max} znakova.`);
  return s;
}

function validDate(value: string, field: string, required: boolean): string {
  if (!value) {
    if (required) throw new AppError('invalid', `${field} je obavezan.`);
    return '';
  }
  const d = new Date(`${value}T00:00:00Z`);
  if (!DATE.test(value) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new AppError('invalid', `${field} nije ispravan datum.`);
  }
  return value;
}

interface PatientDbRow {
  id: string;
  record_no: number;
  jmbg: string | null;
  last_name: string;
  first_name: string;
  birth_date: string;
  address: string;
  phone: string;
  anamnesis: string;
  created_at: string;
  updated_at: string;
}

function toPatient(r: PatientDbRow): Patient {
  return {
    id: r.id,
    recordNo: r.record_no,
    jmbg: r.jmbg ?? '',
    lastName: r.last_name,
    firstName: r.first_name,
    birthDate: r.birth_date,
    address: r.address,
    phone: r.phone,
    anamnesis: r.anamnesis,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class Repo {
  constructor(private readonly db: Db) {}

  diagnosisCodes(): DiagnosisCode[] {
    return this.db.prepare('select code, label from diagnosis_codes order by sort').all() as DiagnosisCode[];
  }

  nextRecordNo(): number {
    const row = this.db.prepare('select max(record_no) as m from patients where deleted_at is null').get() as {
      m: number | null;
    };
    return (row.m ?? 0) + 1;
  }

  /** Every word of the query must appear somewhere (name, RB, MBG, phone), case and diacritics ignored. */
  listPatients(query: string): PatientList {
    const words = fold(query).split(/\s+/).filter(Boolean).slice(0, 8);
    const where = ['p.deleted_at is null', ...words.map(() => "p.search like ? escape '\\'")];
    const params = words.map((w) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const whereSql = where.join(' and ');
    const total = (this.db.prepare(`select count(*) as n from patients p where ${whereSql}`).get(...params) as { n: number }).n;
    const rows = this.db
      .prepare(
        `select p.id, p.record_no, p.last_name, p.first_name, p.birth_date, p.jmbg, p.phone,
                (select max(i.date) from interventions i where i.patient_id = p.id and i.deleted_at is null) as last_visit
           from patients p
          where ${whereSql}
          order by p.sort_key, p.record_no
          limit ${LIST_LIMIT}`,
      )
      .all(...params) as (Omit<PatientDbRow, 'address' | 'anamnesis' | 'created_at' | 'updated_at'> & {
      last_visit: string | null;
    })[];
    return {
      total,
      rows: rows.map(
        (r): PatientRow => ({
          id: r.id,
          recordNo: r.record_no,
          lastName: r.last_name,
          firstName: r.first_name,
          birthDate: r.birth_date,
          jmbg: r.jmbg ?? '',
          phone: r.phone,
          lastVisit: r.last_visit,
        }),
      ),
    };
  }

  getPatient(id: string): Patient {
    const row = this.db.prepare('select * from patients where id = ? and deleted_at is null').get(id) as
      | PatientDbRow
      | undefined;
    if (!row) throw new AppError('not-found', 'Pacijent nije pronađen.');
    return toPatient(row);
  }

  private cleanPatient(input: PatientInput, selfId: string | null) {
    const lastName = text(input.lastName, 80, 'Prezime');
    const firstName = text(input.firstName, 80, 'Ime');
    if (!lastName || !firstName) throw new AppError('invalid', 'Prezime i ime su obavezni.');
    const jmbg = text(input.jmbg, 13, 'MBG');
    const check = checkJmbg(jmbg);
    if (check.status === 'invalid') throw new AppError('invalid', check.message);
    const birthDate = validDate(text(input.birthDate, 10, 'Datum rođenja'), 'Datum rođenja', false);
    let recordNo = input.recordNo;
    if (recordNo === null) recordNo = this.nextRecordNo();
    if (!Number.isInteger(recordNo) || recordNo < 1 || recordNo > 9_999_999) {
      throw new AppError('invalid', 'RB je ceo broj veći od nule.');
    }
    const taken = this.db
      .prepare('select id from patients where record_no = ? and deleted_at is null and id is not ?')
      .get(recordNo, selfId);
    if (taken) throw new AppError('duplicate-rb', `RB ${recordNo} već ima drugi pacijent.`);
    if (jmbg) {
      const dup = this.db
        .prepare('select id from patients where jmbg = ? and deleted_at is null and id is not ?')
        .get(jmbg, selfId);
      if (dup) throw new AppError('duplicate-jmbg', 'Pacijent sa ovim MBG-om već postoji.');
    }
    const clean = {
      recordNo,
      jmbg: jmbg || null,
      lastName,
      firstName,
      birthDate,
      address: text(input.address, 200, 'Adresa'),
      phone: text(input.phone, 60, 'Telefon'),
      anamnesis: text(input.anamnesis, 10_000, 'Anamneza'),
    };
    return {
      ...clean,
      search: searchText([lastName, firstName, String(recordNo), jmbg, clean.phone, clean.phone.replace(/\D/g, '')]),
      sortKey: fold(`${lastName} ${firstName}`),
    };
  }

  createPatient(input: PatientInput): Patient {
    const c = this.cleanPatient(input, null);
    const id = randomUUID();
    const at = now();
    this.db
      .prepare(
        `insert into patients (id, record_no, jmbg, last_name, first_name, birth_date, address, phone, anamnesis,
                               search, sort_key, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, c.recordNo, c.jmbg, c.lastName, c.firstName, c.birthDate, c.address, c.phone, c.anamnesis, c.search, c.sortKey, at, at);
    return this.getPatient(id);
  }

  updatePatient(id: string, input: PatientInput): Patient {
    this.getPatient(id);
    const c = this.cleanPatient(input, id);
    this.db
      .prepare(
        `update patients set record_no = ?, jmbg = ?, last_name = ?, first_name = ?, birth_date = ?, address = ?,
                phone = ?, anamnesis = ?, search = ?, sort_key = ?, updated_at = ?
          where id = ?`,
      )
      .run(c.recordNo, c.jmbg, c.lastName, c.firstName, c.birthDate, c.address, c.phone, c.anamnesis, c.search, c.sortKey, now(), id);
    return this.getPatient(id);
  }

  deletePatient(id: string): void {
    this.getPatient(id);
    const at = now();
    this.db.transaction(() => {
      this.db.prepare('update patients set deleted_at = ?, updated_at = ? where id = ?').run(at, at, id);
      this.db
        .prepare('update interventions set deleted_at = ?, updated_at = ? where patient_id = ? and deleted_at is null')
        .run(at, at, id);
      this.db
        .prepare('update tooth_marks set deleted_at = ?, updated_at = ? where patient_id = ? and deleted_at is null')
        .run(at, at, id);
    })();
  }

  // Tooth chart --------------------------------------------------------------------------------

  listToothMarks(patientId: string): ToothMark[] {
    this.getPatient(patientId);
    return this.db
      .prepare(
        `select id, chart, tooth, surface, code from tooth_marks
          where patient_id = ? and deleted_at is null
          order by chart, tooth, surface, code`,
      )
      .all(patientId) as ToothMark[];
  }

  private checkPlace(chart: unknown, tooth: unknown, surface: unknown): void {
    if (!CHARTS.includes(chart as never)) throw new AppError('invalid', 'Nepoznat dijagram.');
    if (typeof tooth !== 'number' || !isPermanentTooth(tooth)) throw new AppError('invalid', 'Nepoznat zub.');
    if (surface !== null && !SURFACES.includes(surface as never)) throw new AppError('invalid', 'Nepoznata površina zuba.');
  }

  private removeMarks(where: string, params: unknown[]): void {
    const at = now();
    this.db
      .prepare(`update tooth_marks set deleted_at = ?, updated_at = ? where deleted_at is null and ${where}`)
      .run(at, at, ...params);
  }

  /**
   * Puts a mark on a surface (caries, filling) or on the whole tooth (the other codes).
   * The same mark again takes it off; another code on a surface replaces the old one.
   */
  toggleToothMark(patientId: string, input: ToothMarkInput): ToothMark[] {
    this.getPatient(patientId);
    const { chart, tooth, code } = input;
    this.checkPlace(chart, tooth, input.surface ?? null);
    if (typeof code !== 'string' || !isLegendCode(code)) throw new AppError('invalid', 'Nepoznata oznaka.');
    const surface = isSurfaceCode(code) ? (input.surface ?? null) : null;
    if (isSurfaceCode(code) && !surface) throw new AppError('invalid', `Oznaka ${code} ide na površinu zuba.`);

    this.db.transaction(() => {
      const same = this.db
        .prepare(
          `select id from tooth_marks where patient_id = ? and chart = ? and tooth = ? and surface is ? and code = ?
              and deleted_at is null`,
        )
        .get(patientId, chart, tooth, surface, code) as { id: string } | undefined;
      if (same) {
        this.removeMarks('id = ?', [same.id]);
        return;
      }
      if (surface) {
        this.removeMarks('patient_id = ? and chart = ? and tooth = ? and surface = ?', [patientId, chart, tooth, surface]);
      }
      const at = now();
      this.db
        .prepare(
          `insert into tooth_marks (id, patient_id, chart, tooth, surface, code, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), patientId, chart, tooth, surface, code, at, at);
    })();
    return this.listToothMarks(patientId);
  }

  /** Eraser: one surface, or (surface null) every mark of the tooth in that chart. */
  eraseToothMarks(patientId: string, chart: ToothMark['chart'], tooth: number, surface: ToothMark['surface']): ToothMark[] {
    this.getPatient(patientId);
    this.checkPlace(chart, tooth, surface);
    if (surface) {
      this.removeMarks('patient_id = ? and chart = ? and tooth = ? and surface = ?', [patientId, chart, tooth, surface]);
    } else {
      this.removeMarks('patient_id = ? and chart = ? and tooth = ?', [patientId, chart, tooth]);
    }
    return this.listToothMarks(patientId);
  }

  listInterventions(patientId: string): Intervention[] {
    this.getPatient(patientId);
    const rows = this.db
      .prepare(
        `select id, patient_id, date, teeth, diagnosis, service, note, created_at, updated_at
           from interventions where patient_id = ? and deleted_at is null
          order by date, created_at`,
      )
      .all(patientId) as Record<string, string>[];
    return rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      date: r.date,
      teeth: r.teeth,
      diagnosis: r.diagnosis,
      service: r.service,
      note: r.note,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  private cleanIntervention(input: InterventionInput): InterventionInput {
    const teeth = parseTeeth(text(input.teeth, 100, 'Zub'));
    if (!teeth.ok) throw new AppError('invalid', teeth.error);
    const clean = {
      date: validDate(text(input.date, 10, 'Datum'), 'Datum', true),
      teeth: teeth.value,
      diagnosis: text(input.diagnosis, 200, 'Dijagnoza'),
      service: text(input.service, 500, 'Vrsta usluge'),
      note: text(input.note, 1000, 'Napomena'),
    };
    if (!clean.diagnosis && !clean.service) throw new AppError('invalid', 'Upišite dijagnozu ili vrstu usluge.');
    return clean;
  }

  private interventionOf(id: string): { patient_id: string } {
    const row = this.db.prepare('select patient_id from interventions where id = ? and deleted_at is null').get(id) as
      | { patient_id: string }
      | undefined;
    if (!row) throw new AppError('not-found', 'Intervencija nije pronađena.');
    return row;
  }

  createIntervention(patientId: string, input: InterventionInput): Intervention[] {
    this.getPatient(patientId);
    const c = this.cleanIntervention(input);
    const at = now();
    this.db
      .prepare(
        `insert into interventions (id, patient_id, date, teeth, diagnosis, service, note, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), patientId, c.date, c.teeth, c.diagnosis, c.service, c.note, at, at);
    return this.listInterventions(patientId);
  }

  updateIntervention(id: string, input: InterventionInput): Intervention[] {
    const { patient_id } = this.interventionOf(id);
    const c = this.cleanIntervention(input);
    this.db
      .prepare('update interventions set date = ?, teeth = ?, diagnosis = ?, service = ?, note = ?, updated_at = ? where id = ?')
      .run(c.date, c.teeth, c.diagnosis, c.service, c.note, now(), id);
    return this.listInterventions(patient_id);
  }

  deleteIntervention(id: string): Intervention[] {
    const { patient_id } = this.interventionOf(id);
    const at = now();
    this.db.prepare('update interventions set deleted_at = ?, updated_at = ? where id = ?').run(at, at, id);
    return this.listInterventions(patient_id);
  }
}
