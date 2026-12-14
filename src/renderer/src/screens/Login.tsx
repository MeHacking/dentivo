import { useState, type FormEvent } from 'react';
import { UserRound } from 'lucide-react';
import type { AppState, UserInfo } from '../../../shared/types';
import { api, errorText } from '../api';
import { ErrorNote, Field } from '../ui';

type Mode = 'password' | 'recover';

/** Entry: pick the user; then password, or on the first entry the one-time code and a new password. */
export function Login(props: { state: AppState; onDone: (state: AppState) => void }) {
  const [user, setUser] = useState<UserInfo | null>(props.state.users.length === 1 ? props.state.users[0] : null);
  const [mode, setMode] = useState<Mode>('password');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function pick(u: UserInfo | null) {
    setUser(u);
    setMode('password');
    setPassword('');
    setCode('');
    setNext('');
    setRepeat('');
    setError(null);
  }

  const settingPassword = user !== null && (user.pending || mode === 'recover');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (settingPassword && next !== repeat) {
      setError('Lozinke se ne slažu.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === 'recover') props.onDone(await api.recover(code, user.id, next));
      else if (user.pending) props.onDone(await api.firstEntry(user.id, code, next));
      else props.onDone(await api.login(user.id, password));
    } catch (err) {
      setError(errorText(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <div className="panel panel--login">
        <div className="brand brand--large">dentivo</div>
        {!user ? (
          <>
            <h1>Ko radi?</h1>
            <div className="user-list">
              {props.state.users.map((u) => (
                <button key={u.id} type="button" className="user-pick" onClick={() => pick(u)}>
                  <UserRound size={20} />
                  <span>{u.name}</span>
                  {u.pending ? <span className="tag">prvi ulazak</span> : null}
                </button>
              ))}
            </div>
          </>
        ) : (
          <form className="stack" onSubmit={(e) => void submit(e)}>
            <h1>{user.name}</h1>
            {mode === 'password' && !user.pending ? (
              <Field label="Lozinka">
                <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            ) : null}
            {settingPassword ? (
              <>
                <Field
                  label={mode === 'recover' ? 'Ključ za oporavak' : 'Kod za prvi ulazak'}
                  hint={mode === 'recover' ? 'Sa papira koji je odštampan pri uključivanju zaštite.' : 'Kod ste dobili pri pravljenju korisnika.'}
                >
                  <input autoFocus className="mono" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
                </Field>
                <Field label="Nova lozinka" hint="Bar 8 znakova.">
                  <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
                </Field>
                <Field label="Ponovite lozinku">
                  <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" />
                </Field>
              </>
            ) : null}
            <ErrorNote text={error} />
            <button type="submit" className="button button--primary" disabled={busy}>
              {settingPassword ? 'Postavi lozinku i uđi' : 'Uđi'}
            </button>
            <div className="row row--between">
              {props.state.users.length > 1 ? (
                <button type="button" className="link" onClick={() => pick(null)}>
                  Drugi korisnik
                </button>
              ) : (
                <span />
              )}
              {!user.pending ? (
                <button type="button" className="link" onClick={() => setMode(mode === 'recover' ? 'password' : 'recover')}>
                  {mode === 'recover' ? 'Nazad na lozinku' : 'Zaboravljena lozinka?'}
                </button>
              ) : null}
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
