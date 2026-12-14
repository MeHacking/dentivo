import { useEffect, useState } from 'react';
import { LogOut, Settings as SettingsIcon, Users } from 'lucide-react';
import type { AppState } from '../../shared/types';
import { api, errorText } from './api';
import { Login } from './screens/Login';
import { PatientCard } from './screens/PatientCard';
import { Patients } from './screens/Patients';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';
import { ErrorNote } from './ui';

type View = { name: 'patients' } | { name: 'patient'; id: string | null } | { name: 'settings' };

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<View>({ name: 'patients' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.state().then(setState, (err) => setError(errorText(err)));
  }, []);

  function onState(next: AppState) {
    if (next.stage !== 'ready') setView({ name: 'patients' });
    setState(next);
  }

  if (!state) return <ErrorNote text={error} />;
  if (state.stage === 'setup') return <Setup onDone={onState} />;
  if (state.stage === 'login') return <Login key={state.users.map((u) => u.id).join()} state={state} onDone={onState} />;

  return (
    <div className="shell">
      <nav className="topbar">
        <span className="brand">dentivo</span>
        <button
          type="button"
          className={`nav${view.name !== 'settings' ? ' nav--active' : ''}`}
          onClick={() => setView({ name: 'patients' })}
        >
          <Users size={18} /> Pacijenti
        </button>
        <button type="button" className={`nav${view.name === 'settings' ? ' nav--active' : ''}`} onClick={() => setView({ name: 'settings' })}>
          <SettingsIcon size={18} /> Podešavanja
        </button>
        <span className="grow" />
        {state.user ? (
          <>
            <span className="who">{state.user.name}</span>
            <button type="button" className="nav" onClick={() => void api.logout().then(onState)}>
              <LogOut size={18} /> Odjava
            </button>
          </>
        ) : null}
      </nav>
      <main className="content">
        {view.name === 'patients' ? (
          <Patients onOpen={(id) => setView({ name: 'patient', id })} onNew={() => setView({ name: 'patient', id: null })} />
        ) : null}
        {view.name === 'patient' ? (
          <PatientCard
            key={view.id ?? 'new'}
            id={view.id}
            onBack={() => setView({ name: 'patients' })}
            onCreated={(id) => setView({ name: 'patient', id })}
          />
        ) : null}
        {view.name === 'settings' ? <Settings state={state} onState={onState} /> : null}
      </main>
    </div>
  );
}
