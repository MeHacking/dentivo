import { useState } from 'react';
import { LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import type { AppState, ProtectionCodes } from '../../../shared/types';
import { api, errorText } from '../api';
import { CodesSheet, ErrorNote, UserNamesInput } from '../ui';
import { RestorePanel } from './Backups';

/** First start: protection or not; with protection, how many users and their codes. */
export function Setup(props: { onDone: (state: AppState) => void }) {
  const [step, setStep] = useState<'choose' | 'users' | 'codes' | 'restore'>('choose');
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [names, setNames] = useState<string[]>(['']);
  const [codes, setCodes] = useState<ProtectionCodes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function withoutProtection() {
    setBusy(true);
    setError(null);
    try {
      props.onDone(await api.setupWithoutProtection());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function withProtection() {
    setBusy(true);
    setError(null);
    try {
      setCodes(await api.setupWithProtection(names));
      setStep('codes');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <div className="panel panel--setup">
        <div className="brand brand--large">dentivo</div>
        {step === 'choose' ? (
          <>
            <h1>Dobro došli</h1>
            <p className="lead">Da li je potrebna zaštita pristupa aplikaciji?</p>
            <div className="choices">
              <button type="button" className="choice" disabled={busy} onClick={() => setStep('users')}>
                <LockKeyhole size={28} />
                <strong>Da, sa lozinkom</strong>
                <span>
                  Svaki korisnik ulazi svojom lozinkom. Kartoni su na disku šifrovani, pa ih bez lozinke niko ne može pročitati, ni iz
                  kopije fajla.
                </span>
              </button>
              <button type="button" className="choice" disabled={busy} onClick={() => void withoutProtection()}>
                <LockKeyholeOpen size={28} />
                <strong>Ne, bez zaštite</strong>
                <span>
                  Aplikacija se otvara odmah. Kartone vidi svako ko koristi ovaj računar. Zaštita se može uključiti kasnije u
                  Podešavanjima.
                </span>
              </button>
            </div>
            <p className="muted">
              Novi računar?{' '}
              <button
                type="button"
                className="link"
                onClick={() =>
                  void api.chooseBackupFile().then((path) => {
                    if (path) {
                      setRestorePath(path);
                      setStep('restore');
                    }
                  })
                }
              >
                Vratite podatke iz rezervne kopije
              </button>
              .
            </p>
          </>
        ) : null}
        {step === 'restore' && restorePath ? (
          <>
            <h1>Rezervna kopija</h1>
            <RestorePanel path={restorePath} firstStart onDone={props.onDone} onCancel={() => setStep('choose')} />
          </>
        ) : null}
        {step === 'users' ? (
          <>
            <h1>Korisnici</h1>
            <UserNamesInput names={names} onChange={setNames} />
            <div className="row">
              <button type="button" className="button" onClick={() => setStep('choose')}>
                Nazad
              </button>
              <button
                type="button"
                className="button button--primary"
                disabled={busy || names.some((n) => !n.trim())}
                onClick={() => void withProtection()}
              >
                Napravi korisnike
              </button>
            </div>
          </>
        ) : null}
        {step === 'codes' && codes ? (
          <>
            <h1>Kodovi za prvi ulazak</h1>
            <CodesSheet codes={codes.codes} recoveryKey={codes.recoveryKey} onDone={() => void api.state().then(props.onDone)} doneLabel="Na prijavu" />
          </>
        ) : null}
        <ErrorNote text={error} />
      </div>
    </main>
  );
}
