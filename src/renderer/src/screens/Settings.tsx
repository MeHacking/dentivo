import { useState, type FormEvent } from 'react';
import { KeyRound, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { AppState, ProtectionCodes, UserCode } from '../../../shared/types';
import { api, errorText } from '../api';
import { CodesSheet, ErrorNote, Field, UserNamesInput } from '../ui';
import { Backups } from './Backups';

type Props = { state: AppState; onState: (s: AppState) => void };

export function Settings({ state, onState }: Props) {
  return (
    <section className="page">
      <header className="page-head">
        <h1>Podešavanja</h1>
      </header>
      {state.protection ? <ProtectionOn state={state} onState={onState} /> : <ProtectionOff onState={onState} />}
      <Backups protection={state.protection} onState={onState} />
      <div className="card">
        <h2 className="card__title">Podaci</h2>
        <p>
          Kartoni su u fascikli <span className="mono">{state.dataDir}</span>
          {state.protection ? ', šifrovani.' : ', bez šifrovanja.'}
        </p>
        {state.dev ? <DemoData /> : null}
      </div>
    </section>
  );
}

function ProtectionOff({ onState }: { onState: (s: AppState) => void }) {
  const [names, setNames] = useState<string[] | null>(null);
  const [codes, setCodes] = useState<ProtectionCodes | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (codes) {
    return (
      <div className="card">
        <h2 className="card__title">Zaštita je uključena</h2>
        <CodesSheet codes={codes.codes} recoveryKey={codes.recoveryKey} onDone={() => void api.state().then(onState)} doneLabel="Na prijavu" />
      </div>
    );
  }
  return (
    <div className="card">
      <h2 className="card__title">Zaštita pristupa: isključena</h2>
      <p>Aplikacija se otvara bez lozinke, a baza na disku nije šifrovana.</p>
      {names === null ? (
        <button type="button" className="button button--primary" onClick={() => setNames([''])}>
          Uključi zaštitu
        </button>
      ) : (
        <div className="stack">
          <UserNamesInput names={names} onChange={setNames} />
          <p className="muted">
            Posle uključivanja svi, i vi, ulaze kodom za prvi ulazak i postavljaju svoju lozinku. Baza se šifruje odmah.
          </p>
          <ErrorNote text={error} />
          <div className="row">
            <button type="button" className="button" onClick={() => setNames(null)}>
              Odustani
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={names.some((n) => !n.trim())}
              onClick={() => {
                setError(null);
                api.enableProtection(names).then(setCodes, (err) => setError(errorText(err)));
              }}
            >
              Uključi zaštitu i šifruj bazu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProtectionOn({ state, onState }: Props) {
  const [code, setCode] = useState<UserCode | null>(null);
  const [newName, setNewName] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    onState(await api.state());
  }

  async function act(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <>
      <div className="card">
        <h2 className="card__title">Korisnici</h2>
        {code ? (
          <CodesSheet codes={[code]} onDone={() => setCode(null)} doneLabel="Gotovo" />
        ) : (
          <>
            <table className="table">
              <tbody>
                {state.users.map((u) => (
                  <tr key={u.id}>
                    <td className="strong">
                      {u.name} {u.id === state.user?.id ? <span className="tag">vi</span> : null}
                      {u.pending ? <span className="tag tag--warn">čeka prvi ulazak</span> : null}
                    </td>
                    <td className="actions">
                      {u.id !== state.user?.id && confirmRemove !== u.id ? (
                        <>
                          <button
                            type="button"
                            className="button button--ghost"
                            title="Novi kod za prvi ulazak; stara lozinka prestaje da važi"
                            onClick={() => void act(async () => setCode(await api.resetUser(u.id)))}
                          >
                            <RotateCcw size={16} /> Nova lozinka
                          </button>
                          <button type="button" className="button button--ghost danger" onClick={() => setConfirmRemove(u.id)}>
                            <Trash2 size={16} /> Ukloni
                          </button>
                        </>
                      ) : null}
                      {confirmRemove === u.id ? (
                        <span className="confirm">
                          Ukloniti korisnika {u.name}?
                          <button type="button" className="button" onClick={() => setConfirmRemove(null)}>
                            Odustani
                          </button>
                          <button
                            type="button"
                            className="button button--danger"
                            onClick={() => void act(async () => (await api.removeUser(u.id), setConfirmRemove(null)))}
                          >
                            Ukloni
                          </button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  setCode(await api.addUser(newName));
                  setNewName('');
                });
              }}
            >
              <input placeholder="Ime novog korisnika" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
              <button type="submit" className="button" disabled={!newName.trim()}>
                <Plus size={16} /> Dodaj korisnika
              </button>
            </form>
          </>
        )}
        <ErrorNote text={error} />
      </div>
      <ChangePassword />
      <RecoveryKey />
      <DisableProtection onState={onState} />
    </>
  );
}

function usePasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  return { error, setError, done, setDone };
}

function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const f = usePasswordForm();

  async function submit(e: FormEvent) {
    e.preventDefault();
    f.setError(null);
    f.setDone(false);
    if (next !== repeat) return f.setError('Lozinke se ne slažu.');
    try {
      await api.changePassword(current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
      f.setDone(true);
    } catch (err) {
      f.setError(errorText(err));
    }
  }

  return (
    <form className="card" onSubmit={(e) => void submit(e)}>
      <h2 className="card__title">Moja lozinka</h2>
      <div className="grid grid--3">
        <Field label="Sadašnja lozinka">
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="Nova lozinka" hint="Bar 8 znakova.">
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Ponovite novu">
          <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" />
        </Field>
      </div>
      <ErrorNote text={f.error} />
      <div className="row">
        <button type="submit" className="button button--primary" disabled={!current || !next}>
          Promeni lozinku
        </button>
        {f.done ? <span className="saved">Lozinka je promenjena</span> : null}
      </div>
    </form>
  );
}

function RecoveryKey() {
  const [password, setPassword] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const f = usePasswordForm();
  return (
    <div className="card">
      <h2 className="card__title">Ključ za oporavak</h2>
      {key ? (
        <CodesSheet codes={[]} recoveryKey={key} onDone={() => setKey(null)} doneLabel="Gotovo" />
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            f.setError(null);
            api.newRecoveryKey(password).then(
              (k) => {
                setPassword('');
                setKey(k);
              },
              (err) => f.setError(errorText(err)),
            );
          }}
        >
          <p>Ako je papir sa ključem izgubljen, napravite novi. Stari ključ tada prestaje da važi.</p>
          <div className="row">
            <input type="password" placeholder="Vaša lozinka" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="submit" className="button" disabled={!password}>
              <KeyRound size={16} /> Novi ključ za oporavak
            </button>
          </div>
          <ErrorNote text={f.error} />
        </form>
      )}
    </div>
  );
}

function DisableProtection({ onState }: { onState: (s: AppState) => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const f = usePasswordForm();
  return (
    <div className="card card--danger">
      <h2 className="card__title">Isključi zaštitu</h2>
      {!open ? (
        <>
          <p>Aplikacija će se otvarati bez lozinke, a baza na disku više neće biti šifrovana. Svi korisnici se brišu.</p>
          <button type="button" className="button button--ghost danger" onClick={() => setOpen(true)}>
            Isključi zaštitu…
          </button>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            f.setError(null);
            api.disableProtection(password).then(onState, (err) => f.setError(errorText(err)));
          }}
        >
          <p>Potvrdite svojom lozinkom.</p>
          <div className="row">
            <input type="password" autoFocus placeholder="Vaša lozinka" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="button" onClick={() => setOpen(false)}>
              Odustani
            </button>
            <button type="submit" className="button button--danger" disabled={!password}>
              Isključi zaštitu i dešifruj bazu
            </button>
          </div>
          <ErrorNote text={f.error} />
        </form>
      )}
    </div>
  );
}

function DemoData() {
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="row">
      <button type="button" className="button" onClick={() => void api.addDemoPatients().then((n) => setNote(`Dodato ${n} izmišljenih pacijenata.`))}>
        Dodaj izmišljene pacijente (samo u razvoju)
      </button>
      {note ? <span className="saved">{note}</span> : null}
    </div>
  );
}
