// The screens talk to the main process only through window.dentivo.call (see src/preload).

import type {
  ApiResult,
  AppState,
  BackupStatus,
  DiagnosisCode,
  Intervention,
  InterventionInput,
  Patient,
  PatientInput,
  PatientList,
  ProtectionCodes,
  ToothMark,
  ToothMarkInput,
  UserCode,
} from '../../shared/types';

declare global {
  interface Window {
    dentivo: { call: (method: string, ...args: unknown[]) => Promise<ApiResult<unknown>> };
  }
}

export class ApiFailure extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, ...args: unknown[]): Promise<T> {
  const result = await window.dentivo.call(method, ...args);
  if (!result.ok) throw new ApiFailure(result.error.code, result.error.message);
  return result.value as T;
}

export const api = {
  state: () => call<AppState>('state'),
  setupWithoutProtection: () => call<AppState>('setupWithoutProtection'),
  setupWithProtection: (names: string[]) => call<ProtectionCodes>('setupWithProtection', names),
  login: (userId: string, password: string) => call<AppState>('login', userId, password),
  firstEntry: (userId: string, code: string, password: string) => call<AppState>('firstEntry', userId, code, password),
  recover: (key: string, userId: string, password: string) => call<AppState>('recover', key, userId, password),
  logout: () => call<AppState>('logout'),

  changePassword: (current: string, next: string) => call<null>('changePassword', current, next),
  addUser: (name: string) => call<UserCode>('addUser', name),
  resetUser: (userId: string) => call<UserCode>('resetUser', userId),
  removeUser: (userId: string) => call<null>('removeUser', userId),
  renameUser: (userId: string, name: string) => call<null>('renameUser', userId, name),
  newRecoveryKey: (password: string) => call<string>('newRecoveryKey', password),
  enableProtection: (names: string[]) => call<ProtectionCodes>('enableProtection', names),
  disableProtection: (password: string) => call<AppState>('disableProtection', password),

  diagnosisCodes: () => call<DiagnosisCode[]>('diagnosisCodes'),
  nextRecordNo: () => call<number>('nextRecordNo'),
  listPatients: (query: string) => call<PatientList>('listPatients', query),
  getPatient: (id: string) => call<Patient>('getPatient', id),
  createPatient: (input: PatientInput) => call<Patient>('createPatient', input),
  updatePatient: (id: string, input: PatientInput) => call<Patient>('updatePatient', id, input),
  deletePatient: (id: string) => call<null>('deletePatient', id),
  listInterventions: (patientId: string) => call<Intervention[]>('listInterventions', patientId),
  createIntervention: (patientId: string, input: InterventionInput) => call<Intervention[]>('createIntervention', patientId, input),
  updateIntervention: (id: string, input: InterventionInput) => call<Intervention[]>('updateIntervention', id, input),
  deleteIntervention: (id: string) => call<Intervention[]>('deleteIntervention', id),
  listToothMarks: (patientId: string) => call<ToothMark[]>('listToothMarks', patientId),
  toggleToothMark: (patientId: string, input: ToothMarkInput) => call<ToothMark[]>('toggleToothMark', patientId, input),
  eraseToothMarks: (patientId: string, chart: ToothMark['chart'], tooth: number, surface: ToothMark['surface']) =>
    call<ToothMark[]>('eraseToothMarks', patientId, chart, tooth, surface),
  backupStatus: () => call<BackupStatus>('backupStatus'),
  backupNow: () => call<BackupStatus>('backupNow'),
  setSecondBackupFolder: (folder: string | null) => call<BackupStatus>('setSecondBackupFolder', folder),
  deletePlainBackups: () => call<BackupStatus>('deletePlainBackups'),
  restoreBackup: (path: string, secret: string) => call<AppState>('restoreBackup', path, secret),
  chooseFolder: () => call<string | null>('chooseFolder'),
  chooseBackupFile: () => call<string | null>('chooseBackupFile'),
  openBackupFolder: () => call<null>('openBackupFolder'),
  addDemoPatients: () => call<number>('addDemoPatients'),
};

export function errorText(err: unknown): string {
  return err instanceof ApiFailure ? err.message : 'Nešto nije uspelo. Pokušajte ponovo.';
}
