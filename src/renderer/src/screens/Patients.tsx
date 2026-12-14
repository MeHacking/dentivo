import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { PatientList } from '../../../shared/types';
import { api, errorText } from '../api';
import { formatDate } from '../format';
import { ErrorNote } from '../ui';

export function Patients(props: { onOpen: (id: string) => void; onNew: () => void }) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<PatientList | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api
        .listPatients(query)
        .then((l) => live && (setList(l), setError(null)))
        .catch((err) => live && setError(errorText(err)));
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  return (
    <section className="page">
      <header className="page-head">
        <h1>Pacijenti</h1>
        <button type="button" className="button button--primary" onClick={props.onNew}>
          <Plus size={18} /> Novi pacijent
        </button>
      </header>
      <div className="search">
        <Search size={18} />
        <input
          autoFocus
          type="search"
          placeholder="Pretraga: prezime, ime, RB, MBG ili telefon"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ErrorNote text={error} />
      {list ? (
        list.rows.length === 0 ? (
          <div className="empty">
            {query ? 'Nema pacijenta za ovu pretragu.' : 'Još nema pacijenata. Dodajte prvog dugmetom „Novi pacijent“.'}
          </div>
        ) : (
          <>
            <table className="table table--rows">
              <thead>
                <tr>
                  <th className="num">RB</th>
                  <th>Prezime i ime</th>
                  <th>Datum rođenja</th>
                  <th>MBG</th>
                  <th>Telefon</th>
                  <th>Poslednja poseta</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((p) => (
                  <tr
                    key={p.id}
                    tabIndex={0}
                    onClick={() => props.onOpen(p.id)}
                    onKeyDown={(e) => e.key === 'Enter' && props.onOpen(p.id)}
                  >
                    <td className="num">{p.recordNo}</td>
                    <td className="strong">
                      {p.lastName} {p.firstName}
                    </td>
                    <td>{formatDate(p.birthDate)}</td>
                    <td className="mono">{p.jmbg}</td>
                    <td>{p.phone}</td>
                    <td>{formatDate(p.lastVisit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">
              {list.total > list.rows.length
                ? `Prikazano ${list.rows.length} od ${list.total}. Suzite pretragu.`
                : `Ukupno: ${list.total}`}
            </p>
          </>
        )
      ) : null}
    </section>
  );
}
