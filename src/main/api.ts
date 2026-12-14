// Everything the screens may call. Each call goes through one IPC channel and is looked up here,
// so the screens cannot reach anything else in the main process.

import type { ApiResult } from '../shared/types';
import { addDemoPatients } from './demo';
import { AppError } from './errors';
import type { Vault } from './vault';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function createApi(vault: Vault) {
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

    addDemoPatients: () => {
      if (!vault.state().dev) throw new AppError('dev-only', 'Samo u razvoju.');
      return addDemoPatients(vault.repo);
    },
  };
  return api;
}

export type DentivoApi = ReturnType<typeof createApi>;
export type MethodName = keyof DentivoApi;

export function callApi(api: DentivoApi, method: string, args: unknown[]): ApiResult<unknown> {
  if (!Object.hasOwn(api, method) || !Array.isArray(args)) {
    return { ok: false, error: { code: 'unknown', message: 'Nepoznat poziv.' } };
  }
  try {
    const fn = api[method as MethodName] as (...a: unknown[]) => unknown;
    return { ok: true, value: fn(...args) ?? null };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: { code: err.code, message: err.message } };
    console.error(err);
    return { ok: false, error: { code: 'internal', message: 'Nešto nije uspelo. Pokušajte ponovo.' } };
  }
}
