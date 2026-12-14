// Everything the screens may call. Each call goes through one IPC channel and is looked up here,
// so the screens cannot reach anything else in the main process.

import type { ApiResult } from '../shared/types';
import { addDemoPatients } from './demo';
import { AppError } from './errors';
import type { Vault } from './vault';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Things only Electron can do (folder and file pickers); tests pass nothing. */
export interface Desktop {
  chooseFolder?: () => Promise<string | null>;
  chooseBackupFile?: () => Promise<string | null>;
  openFolder?: (path: string) => Promise<void>;
}

export function createApi(vault: Vault, desktop: Desktop = {}) {
  const api = {
    state: () => vault.state(),
    setupWithoutProtection: () => (vault.setupWithoutProtection(), vault.state()),
    setupWithProtection: (names: string[]) => vault.setupWithProtection(names),
    login: (userId: string, password: string) => vault.login(userId, password),
    firstEntry: (userId: string, code: string, password: string) => vault.firstEntry(userId, code, password),
    recover: (recoveryKey: string, userId: string, password: string) => vault.recover(recoveryKey, userId, password),
    logout: () => vault.logout(),

    changePassword: (current: string, next: string) => vault.changePassword(current, next),
    addUser: (name: string) => vault.addUser(name),
    resetUser: (userId: string) => vault.resetUser(userId),
    removeUser: (userId: string) => vault.removeUser(userId),
    renameUser: (userId: string, name: string) => vault.renameUser(userId, name),
    newRecoveryKey: (password: string) => vault.newRecoveryKey(password),
    enableProtection: (names: string[]) => vault.enableProtection(names),
    disableProtection: (password: string) => vault.disableProtection(password),

    diagnosisCodes: () => vault.repo.diagnosisCodes(),
    nextRecordNo: () => vault.repo.nextRecordNo(),
    listPatients: (query: string) => vault.repo.listPatients(String(query ?? '')),
    getPatient: (id: string) => vault.repo.getPatient(id),
    createPatient: (input: any) => vault.repo.createPatient(input),
    updatePatient: (id: string, input: any) => vault.repo.updatePatient(id, input),
    deletePatient: (id: string) => vault.repo.deletePatient(id),
    listInterventions: (patientId: string) => vault.repo.listInterventions(patientId),
    createIntervention: (patientId: string, input: any) => vault.repo.createIntervention(patientId, input),
    updateIntervention: (id: string, input: any) => vault.repo.updateIntervention(id, input),
    deleteIntervention: (id: string) => vault.repo.deleteIntervention(id),
    listToothMarks: (patientId: string) => vault.repo.listToothMarks(patientId),
    toggleToothMark: (patientId: string, input: any) => vault.repo.toggleToothMark(patientId, input ?? {}),
    eraseToothMarks: (patientId: string, chart: any, tooth: any, surface: any) =>
      vault.repo.eraseToothMarks(patientId, chart, tooth, surface ?? null),

    backupStatus: () => vault.backupStatus(),
    backupNow: () => vault.backupNow(),
    setSecondBackupFolder: (folder: string | null) => vault.setSecondBackupFolder(folder),
    deletePlainBackups: () => vault.deletePlainBackups(),
    restoreBackup: (path: string, secret: string) => vault.restoreBackup(path, secret),
    chooseFolder: () => desktop.chooseFolder?.() ?? null,
    chooseBackupFile: () => desktop.chooseBackupFile?.() ?? null,
    openBackupFolder: () => {
      const status = vault.backupStatus();
      return desktop.openFolder?.(status.folder) ?? null;
    },

    addDemoPatients: () => {
      if (!vault.state().dev) throw new AppError('dev-only', 'Samo u razvoju.');
      return addDemoPatients(vault.repo);
    },
  };
  return api;
}

export type DentivoApi = ReturnType<typeof createApi>;
export type MethodName = keyof DentivoApi;

export async function callApi(api: DentivoApi, method: string, args: unknown[]): Promise<ApiResult<unknown>> {
  if (!Object.hasOwn(api, method) || !Array.isArray(args)) {
    return { ok: false, error: { code: 'unknown', message: 'Nepoznat poziv.' } };
  }
  try {
    const fn = api[method as MethodName] as (...a: unknown[]) => unknown;
    return { ok: true, value: (await fn(...args)) ?? null };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: { code: err.code, message: err.message } };
    console.error(err);
    return { ok: false, error: { code: 'internal', message: 'Nešto nije uspelo. Pokušajte ponovo.' } };
  }
}
