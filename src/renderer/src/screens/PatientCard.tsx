import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Pencil, Trash2, Wand2 } from 'lucide-react';
import { LEGEND, LOWER_TEETH, UPPER_TEETH } from '../../../shared/dental';
import { checkJmbg } from '../../../shared/jmbg';
import type { Intervention, InterventionInput, Patient, PatientInput } from '../../../shared/types';
import { api, errorText } from '../api';
import { formatDate, today } from '../format';
import { DateInput, ErrorNote, Field } from '../ui';

const EMPTY: PatientInput = {
  recordNo: null,
  jmbg: '',
  lastName: '',
  firstName: '',
  birthDate: '',
  address: '',
  phone: '',
  anamnesis: '',
};

function inputOf(p: Patient): PatientInput {
  const { recordNo, jmbg, lastName, firstName, birthDate, address, phone, anamnesis } = p;
  return { recordNo, jmbg, lastName, firstName, birthDate, address, phone, anamnesis };
}

/** The chart: header of the paper form, tooth chart and the table of interventions. */
export function PatientCard(props: { id: string | null; onBack: () => void; onCreated: (id: string) => void }) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState<PatientInput>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setError(null);
    if (props.id) {
      api
        .getPatient(props.id)
        .then((p) => {
          setPatient(p);
          setForm(inputOf(p));
        })
        .catch((err) => setError(errorText(err)));
    } else {
      setPatient(null);
      api
        .nextRecordNo()
        .then((n) => setForm({ ...EMPTY, recordNo: n }))
        .catch((err) => setError(errorText(err)));
    }
  }, [props.id]);

  const dirty = patient ? JSON.stringify(inputOf(patient)) !== JSON.stringify(form) : true;
  const jmbg = checkJmbg(form.jmbg);
  const set = (patch: Partial<PatientInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (patient) {
        const p = await api.updatePatient(patient.id, form);
        setPatient(p);
        setForm(inputOf(p));
        setSaved(true);
      } else {
        const p = await api.createPatient(form);
        props.onCreated(p.id);
      }
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove() {
    if (!patient) return;
    try {
      await api.deletePatient(patient.id);
      props.onBack();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <button type="button" className="button button--ghost" onClick={props.onBack}>
          <ArrowLeft size={18} /> Pacijenti
        </button>
        <h1>{patient ? `${patient.lastName} ${patient.firstName}` : 'Novi pacijent'}</h1>
        {patient ? <span className="rb">RB {patient.recordNo}</span> : <span />}
      </header>

      <form className="card" onSubmit={(e) => void save(e)}>
        <h2 className="card__title">Stomatološki karton</h2>
        <div className="grid">
          <Field label="Prezime">
            <input value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} autoFocus={!props.id} maxLength={80} />
          </Field>
          <Field label="Ime">
            <input value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} maxLength={80} />
          </Field>
          <Field label="RB">
            <input
              type="number"
              min={1}
              value={form.recordNo ?? ''}
              onChange={(e) => set({ recordNo: e.target.value ? Number(e.target.value) : null })}
            />
          </Field>
          <Field
            label="MBG"
            error={jmbg.status === 'invalid' && form.jmbg.length >= 13 ? jmbg.message : null}
            hint={
              jmbg.status === 'suspicious' ? (
                <span className="warn">{jmbg.message}</span>
              ) : jmbg.status === 'ok' && jmbg.birthDate && jmbg.birthDate !== form.birthDate ? (
                <button type="button" className="link" onClick={() => set({ birthDate: jmbg.birthDate ?? '' })}>
                  <Wand2 size={14} /> Datum rođenja iz MBG-a: {formatDate(jmbg.birthDate)}
                </button>
              ) : undefined
            }
          >
            <input
              className="mono"
              inputMode="numeric"
              maxLength={13}
              value={form.jmbg}
              onChange={(e) => set({ jmbg: e.target.value.replace(/\D/g, '') })}
            />
          </Field>
          <Field label="Datum rođenja">
            <DateInput value={form.birthDate} onChange={(birthDate) => set({ birthDate })} />
          </Field>
          <Field label="Telefon">
            <input value={form.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={60} />
          </Field>
          <Field label="Adresa stana" wide>
            <input value={form.address} onChange={(e) => set({ address: e.target.value })} maxLength={200} />
          </Field>
          <Field label="Anamneza – važne zabeleške" wide>
            <textarea rows={3} value={form.anamnesis} onChange={(e) => set({ anamnesis: e.target.value })} />
          </Field>
        </div>
        <ErrorNote text={error} />
        <div className="row">
          <button type="submit" className="button button--primary" disabled={!dirty}>
            {patient ? 'Sačuvaj izmene' : 'Napravi karton'}
          </button>
          {saved && !dirty ? <span className="saved">Sačuvano</span> : null}
          <span className="grow" />
          {patient && !confirmDelete ? (
            <button type="button" className="button button--ghost danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} /> Obriši karton
            </button>
          ) : null}
          {patient && confirmDelete ? (
            <span className="confirm">
              Obrisati karton sa svim intervencijama?
              <button type="button" className="button" onClick={() => setConfirmDelete(false)}>
                Odustani
              </button>
              <button type="button" className="button button--danger" onClick={() => void remove()}>
                Obriši
              </button>
            </span>
          ) : null}
        </div>
      </form>

      {patient ? (
        <>
          <ToothChartPreview />
          <Interventions patientId={patient.id} />
        </>
      ) : null}
    </section>
  );
}

/** Empty tooth with five surfaces, as drawn on the paper chart. */
function Tooth({ n }: { n: number }) {
  return (
    <div className="tooth" title={`Zub ${n}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1" y="1" width="22" height="22" rx="2" />
        <rect x="7" y="7" width="10" height="10" />
        <path d="M1 1 7 7M23 1 17 7M1 23 7 17M23 23 17 17" />
      </svg>
      <span>{n}</span>
    </div>
  );
}

function ToothChartPreview() {
  const rows = (
    <>
      <div className="teeth">
        {UPPER_TEETH.map((n) => (
          <Tooth key={n} n={n} />
        ))}
      </div>
      <div className="teeth teeth--lower">
        {LOWER_TEETH.map((n) => (
          <Tooth key={n} n={n} />
        ))}
      </div>
    </>
  );
  return (
    <div className="card">
      <h2 className="card__title">
        Zubni dijagram <span className="tag">unos u sledećem koraku</span>
      </h2>
      <div className="charts">
        <div>
          <h3>Status</h3>
          {rows}
        </div>
        <div>
          <h3>Sanacija</h3>
          {rows}
        </div>
      </div>
    </div>
  );
}

const NEW_ROW: InterventionInput = { date: '', teeth: '', diagnosis: '', service: '', note: '' };

function Interventions({ patientId }: { patientId: string }) {
  const [rows, setRows] = useState<Intervention[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<InterventionInput>({ ...NEW_ROW, date: today() });
  const [edit, setEdit] = useState<InterventionInput>(NEW_ROW);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listInterventions(patientId)
      .then(setRows)
      .catch((err) => setError(errorText(err)));
  }, [patientId]);

  async function run(action: () => Promise<Intervention[]>, after?: () => void) {
    setError(null);
    try {
      setRows(await action());
      after?.();
    } catch (err) {
      setError(errorText(err));
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    void run(
      () => api.createIntervention(patientId, draft),
      () => setDraft({ ...NEW_ROW, date: draft.date }),
    );
  }

  function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (editing) void run(() => api.updateIntervention(editing, edit), () => setEditing(null));
  }

  return (
    <div className="card">
      <h2 className="card__title">Intervencije</h2>
      <datalist id="diagnoses">
        {LEGEND.map((d) => (
          <option key={d.code} value={d.code}>
            {d.label}
          </option>
        ))}
      </datalist>
      <table className="table interventions">
        <thead>
          <tr>
            <th className="col-date">Datum</th>
            <th className="col-tooth">Zub</th>
            <th className="col-dx">Dijagnoza</th>
            <th>Vrsta usluge</th>
            <th className="col-note">Napomena</th>
            <th className="col-actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) =>
            editing === r.id ? (
              <EditRow key={r.id} value={edit} onChange={setEdit} onSubmit={saveEdit} onCancel={() => setEditing(null)} submitLabel="Sačuvaj" />
            ) : (
              <tr key={r.id}>
                <td>{formatDate(r.date)}</td>
                <td className="mono">{r.teeth}</td>
                <td title={LEGEND.find((d) => d.code === r.diagnosis)?.label}>{r.diagnosis}</td>
                <td>{r.service}</td>
                <td className="muted">{r.note}</td>
                <td className="actions">
                  {confirm === r.id ? (
                    <span className="confirm">
                      <button type="button" className="button" onClick={() => setConfirm(null)}>
                        Ne
                      </button>
                      <button
                        type="button"
                        className="button button--danger"
                        onClick={() => void run(() => api.deleteIntervention(r.id), () => setConfirm(null))}
                      >
                        Obriši
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="icon-button"
                        title="Izmeni"
                        onClick={() => {
                          setEditing(r.id);
                          setEdit({ date: r.date, teeth: r.teeth, diagnosis: r.diagnosis, service: r.service, note: r.note });
                        }}
                      >
                        <Pencil size={16} />
                      </button>
                      <button type="button" className="icon-button danger" title="Obriši" onClick={() => setConfirm(r.id)}>
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ),
          )}
          {editing === null ? <EditRow value={draft} onChange={setDraft} onSubmit={add} submitLabel="Dodaj" /> : null}
        </tbody>
      </table>
      <ErrorNote text={error} />
      <p className="legend">
        {LEGEND.map((d) => (
          <span key={d.code}>
            <strong>{d.code}</strong> = {d.label}
          </span>
        ))}
      </p>
    </div>
  );
}

function EditRow(props: {
  value: InterventionInput;
  onChange: (v: InterventionInput) => void;
  onSubmit: (e: FormEvent) => void;
  onCancel?: () => void;
  submitLabel: string;
}) {
  const { value: v, onChange } = props;
  const formId = props.onCancel ? 'edit-intervention' : 'new-intervention';
  return (
    <tr className="edit-row">
      <td>
        <form id={formId} onSubmit={props.onSubmit} />
        <DateInput form={formId} value={v.date} onChange={(date) => onChange({ ...v, date })} />
      </td>
      <td>
        <input form={formId} className="mono" placeholder="36" value={v.teeth} onChange={(e) => onChange({ ...v, teeth: e.target.value })} />
      </td>
      <td>
        <input form={formId} list="diagnoses" placeholder="Kl" value={v.diagnosis} onChange={(e) => onChange({ ...v, diagnosis: e.target.value })} />
      </td>
      <td>
        <input form={formId} placeholder="Vrsta usluge" value={v.service} onChange={(e) => onChange({ ...v, service: e.target.value })} />
      </td>
      <td>
        <input form={formId} value={v.note} onChange={(e) => onChange({ ...v, note: e.target.value })} />
      </td>
      <td className="actions">
        {props.onCancel ? (
          <button type="button" className="button" onClick={props.onCancel}>
            Odustani
          </button>
        ) : null}
        <button form={formId} type="submit" className="button button--primary">
          {props.submitLabel}
        </button>
      </td>
    </tr>
  );
}
