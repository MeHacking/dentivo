// Types shared by the main process (database, keys) and the screens.

export interface UserInfo {
  id: string;
  name: string;
  /** Created, but the user has not entered yet: the first entry needs the one-time code. */
  pending: boolean;
}

export type Stage = 'setup' | 'login' | 'ready';

export interface AppState {
  stage: Stage;
  protection: boolean;
  users: UserInfo[];
  /** Logged-in user; null when protection is off. */
  user: UserInfo | null;
  dataDir: string;
  dev: boolean;
}

export interface UserCode {
  id: string;
  name: string;
  code: string;
}

/** What setting up protection hands out once: codes for the first entry and the recovery key. */
export interface ProtectionCodes {
  codes: UserCode[];
  recoveryKey: string;
}

export interface PatientInput {
  recordNo: number | null;
  jmbg: string;
  lastName: string;
  firstName: string;
  birthDate: string;
  address: string;
  phone: string;
  anamnesis: string;
}

export interface Patient extends PatientInput {
  id: string;
  recordNo: number;
  createdAt: string;
  updatedAt: string;
}

export interface PatientRow {
  id: string;
  recordNo: number;
  lastName: string;
  firstName: string;
  birthDate: string;
  jmbg: string;
  phone: string;
  lastVisit: string | null;
}

export interface PatientList {
  rows: PatientRow[];
  total: number;
}

export interface InterventionInput {
  date: string;
  teeth: string;
  diagnosis: string;
  service: string;
  note: string;
}

export interface Intervention extends InterventionInput {
  id: string;
  patientId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiagnosisCode {
  code: string;
  label: string;
}

export interface ToothMark {
  id: string;
  chart: 'status' | 'sanacija';
  tooth: number;
  /** null: the mark is for the whole tooth. */
  surface: 'O' | 'M' | 'D' | 'V' | 'L' | null;
  code: string;
}

export interface ToothMarkInput {
  chart: 'status' | 'sanacija';
  tooth: number;
  surface: 'O' | 'M' | 'D' | 'V' | 'L' | null;
  code: string;
}

export interface BackupInfo {
  path: string;
  name: string;
  at: string;
  size: number;
  location: 'main' | 'second';
  encrypted: boolean;
  /** Users in the backup's keys (they enter with the passwords they had then). */
  users: string[];
}

export interface BackupStatus {
  folder: string;
  secondFolder: string | null;
  secondAvailable: boolean;
  lastAt: string | null;
  error: string | null;
  secondError: string | null;
  /** Changes since the last backup. */
  unsaved: boolean;
  /** Protection is on, but these older copies are not encrypted. */
  plainWhileProtected: number;
  backups: BackupInfo[];
}

/** Error the screens can show as is: message is in Serbian. */
export interface ApiError {
  code: string;
  message: string;
}

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };
