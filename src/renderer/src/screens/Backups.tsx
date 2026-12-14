import { useEffect, useState, type FormEvent } from 'react';
import { FolderOpen, HardDriveDownload, RotateCcw, Usb } from 'lucide-react';
import type { AppState, BackupInfo, BackupStatus } from '../../../shared/types';
import { api, ApiFailure, errorText } from '../api';
import { ErrorNote } from '../ui';

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}. u ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Restoring one copy: confirm, and if the copy is encrypted with another key, a password from it.
 * Used in Settings and on first start (a new computer).
 */
export function RestorePanel(props: {
  path: string;
  info?: BackupInfo;
  firstStart?: boolean;
  /** Protection is on now: restoring a plain copy switches it off. */
  protection?: boolean;
  onDone: (state: AppState) => void;
  onCancel: () => void;
}) {
  const [secret, setSecret] = useState('');
  const [needsSecret, setNeedsSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { info } = props;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      props.onDone(await api.restoreBackup(props.path, secret));
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'needs-secret') setNeedsSecret(true);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="restore" onSubmit={(e) => void submit(e)}>
      <p className="strong">
        Vratiti podatke iz kopije {info ? `od ${formatDateTime(info.at)}` : props.path}?
      </p>
      {!props.firstStart ? (
        <p className="muted">Sadašnji podaci se prvo sačuvaju kao nova kopija, pa se vraćanje može poništiti.</p>
      ) : null}
      {props.protection && info && !info.encrypted ? <p className="warn">Ova kopija nije šifrovana: posle vraćanja aplikacija će biti bez zaštite.</p> : null}
      {info?.encrypted && info.users.length ? (
        <p className="muted">
          Korisnici u toj kopiji: {info.users.join(', ')}. Ako je zaštita od tada uključivana ponovo, ulazi se lozinkama koje su tada
          važile.
        </p>
      ) : null}
      {needsSecret ? (
        <input
          type="password"
          autoFocus
          placeholder="Lozinka korisnika iz kopije ili ključ za oporavak"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
      ) : null}
      <ErrorNote text={error} />
      <div className="row">
        <button type="button" className="button" onClick={props.onCancel}>
          Odustani
        </button>
        <button type="submit" className="button button--primary" disabled={busy || (needsSecret && !secret)}>
          <RotateCcw size={16} /> Vrati podatke
        </button>
      </div>
    </form>
  );
}

const SHOWN = 15;

export function Backups({ protection, onState }: { protection: boolean; onState: (s: AppState) => void }) {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [restoring, setRestoring] = useState<{ path: string; info?: BackupInfo } | null>(null);
  const [all, setAll] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.backupStatus().then(setStatus, (err) => setError(errorText(err)));
  }, []);

  async function act(action: () => Promise<BackupStatus | null | void>) {
    setBusy(true);
    setError(null);
    try {
      const s = await action();
      setStatus(s ?? (await api.backupStatus()));
    } catch (err) {
      setError(errorText(err));
      setStatus(await api.backupStatus().catch(() => status));
    } finally {
      setBusy(false);
    }
  }

  async function restoreFromFile() {
    const path = await api.chooseBackupFile();
    if (path) setRestoring({ path, info: status?.backups.find((b) => b.path === path) });
  }

  if (!status) return <ErrorNote text={error} />;
  const shown = all ? status.backups : status.backups.slice(0, SHOWN);

  return (
    <div className="card">
      <h2 className="card__title">Rezervne kopije</h2>
      <p>
        {status.lastAt ? <>Poslednja kopija: <strong>{formatDateTime(status.lastAt)}</strong>.</> : 'Još nema nijedne kopije.'}{' '}
        <span className="muted">
          Kopija se pravi sama pri zatvaranju aplikacije i jednom dnevno, ako je nešto menjano.
          {protection ? ' Kopije su šifrovane kao i baza.' : ''}
        </span>
      </p>
      {status.unsaved ? <p className="muted">Ima izmena posle poslednje kopije.</p> : null}
      <ErrorNote text={status.error} />
      {status.secondError ? <p className="note note--warn">{status.secondError}</p> : null}
      <div className="row">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void act(() => api.backupNow())}>
          <HardDriveDownload size={16} /> Napravi kopiju sada
        </button>
        <button type="button" className="button" onClick={() => void api.openBackupFolder()}>
          <FolderOpen size={16} /> Otvori fasciklu sa kopijama
        </button>
      </div>

      <div className="subsection">
        <h3>Druga lokacija</h3>
        <p className="muted">
          Kopija samo na ovom računaru ne pomaže ako se računar pokvari ili ukrade. Izaberite drugi disk ili USB; svaka kopija ide i tamo.
        </p>
        <div className="row">
          {status.secondFolder ? (
            <>
              <Usb size={16} />
              <span className="mono">{status.secondFolder}</span>
              {!status.secondAvailable ? <span className="tag tag--warn">nije dostupna</span> : <span className="tag">dostupna</span>}
            </>
          ) : (
            <span className="muted">Nije podešena.</span>
          )}
          <button
            type="button"
            className="button"
            onClick={() =>
              void act(async () => {
                const folder = await api.chooseFolder();
                return folder ? api.setSecondBackupFolder(folder) : null;
              })
            }
          >
            {status.secondFolder ? 'Promeni…' : 'Izaberi fasciklu…'}
          </button>
          {status.secondFolder ? (
            <button type="button" className="button button--ghost" onClick={() => void act(() => api.setSecondBackupFolder(null))}>
              Ukloni
            </button>
          ) : null}
        </div>
      </div>

      {status.plainWhileProtected > 0 ? (
        <div className="note note--warn stack">
          <span>
            {status.plainWhileProtected === 1 ? 'Jedna starija kopija je' : `${status.plainWhileProtected} starijih kopija je`} iz vremena
            bez zaštite i može se otvoriti bez lozinke.
          </span>
          {confirmDelete ? (
            <span className="confirm">
              Obrisati nešifrovane kopije? Ovo se ne može poništiti.
              <button type="button" className="button" onClick={() => setConfirmDelete(false)}>
                Odustani
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => void act(async () => (setConfirmDelete(false), api.deletePlainBackups()))}
              >
                Obriši
              </button>
            </span>
          ) : (
            <button type="button" className="button" onClick={() => setConfirmDelete(true)}>
              Obriši nešifrovane kopije
            </button>
          )}
        </div>
      ) : null}

      <div className="subsection">
        <h3>Vraćanje iz kopije</h3>
        {restoring ? (
          <RestorePanel path={restoring.path} info={restoring.info} protection={protection}
            onCancel={() => setRestoring(null)}
            onDone={(next) => {
              setRestoring(null);
              if (next.stage === 'ready') void api.backupStatus().then(setStatus);
              onState(next);
            }}
          />
        ) : (
          <>
            {status.backups.length ? (
              <table className="table">
                <thead>
                  <tr>
                    <th>Napravljena</th>
                    <th>Gde</th>
                    <th>Veličina</th>
                    <th>Zaštita</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((b) => (
                    <tr key={b.path}>
                      <td>{formatDateTime(b.at)}</td>
                      <td>{b.location === 'main' ? 'Ovaj računar' : 'Druga lokacija'}</td>
                      <td>{size(b.size)}</td>
                      <td>{b.encrypted ? 'šifrovana' : <span className="warn">bez zaštite</span>}</td>
                      <td className="actions">
                        <button type="button" className="button button--ghost" onClick={() => setRestoring({ path: b.path, info: b })}>
                          <RotateCcw size={16} /> Vrati
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <div className="row">
              {status.backups.length > SHOWN ? (
                <button type="button" className="link" onClick={() => setAll(!all)}>
                  {all ? 'Prikaži manje' : `Prikaži sve (${status.backups.length})`}
                </button>
              ) : null}
              <button type="button" className="button" onClick={() => void restoreFromFile()}>
                Vrati iz fajla…
              </button>
            </div>
          </>
        )}
      </div>
      <ErrorNote text={error} />
    </div>
  );
}
