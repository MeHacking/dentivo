import { useState, type ReactNode } from 'react';
import { Check, Copy, Printer } from 'lucide-react';
import type { ProtectionCodes, UserCode } from '../../shared/types';

export function Field(props: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field${props.wide ? ' field--wide' : ''}`}>
      <span className="field__label">{props.label}</span>
      {props.children}
      {props.error ? <span className="field__error">{props.error}</span> : props.hint ? <span className="field__hint">{props.hint}</span> : null}
    </label>
  );
}

export function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="note note--error" role="alert">
      {text}
    </p>
  );
}

export function UserNamesInput(props: { names: string[]; onChange: (names: string[]) => void }) {
  const { names, onChange } = props;
  return (
    <div className="stack">
      <Field label="Koliko korisnika će koristiti aplikaciju?" hint="Svako dobija svoju lozinku. Kasnije se mogu dodati ili ukloniti u Podešavanjima.">
        <input
          type="number"
          min={1}
          max={20}
          value={names.length}
          onChange={(e) => {
            const n = Math.max(1, Math.min(20, Number(e.target.value) || 1));
            onChange(Array.from({ length: n }, (_, i) => names[i] ?? ''));
          }}
          className="input--short"
        />
      </Field>
      <div className="names">
        {names.map((name, i) => (
          <Field key={i} label={`Korisnik ${i + 1}`}>
            <input
              value={name}
              placeholder={i === 0 ? 'npr. Dr Jovana' : 'Ime ili uloga'}
              maxLength={60}
              onChange={(e) => onChange(names.map((n, j) => (j === i ? e.target.value : n)))}
            />
          </Field>
        ))}
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="icon-button"
      title="Kopiraj"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
    </button>
  );
}

/** One-time codes (and the recovery key): shown only once, so they are printed or written down. */
export function CodesSheet(props: { codes: UserCode[]; recoveryKey?: string; onDone: () => void; doneLabel?: string }) {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="codes print-area">
      <p className="lead">
        Ovi kodovi se prikazuju <strong>samo sada</strong>. Odštampajte ih ili zapišite.
      </p>
      <table className="table codes__table">
        <thead>
          <tr>
            <th>Korisnik</th>
            <th>Kod za prvi ulazak</th>
            <th className="no-print" />
          </tr>
        </thead>
        <tbody>
          {props.codes.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td className="mono code">{c.code}</td>
              <td className="no-print">
                <CopyButton text={c.code} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Pri prvom ulasku korisnik izabere svoje ime, upiše svoj kod i postavi svoju lozinku. Posle toga kod više ne važi.
      </p>
      {props.recoveryKey ? (
        <div className="recovery">
          <h3>Ključ za oporavak</h3>
          <p className="mono code code--big">{props.recoveryKey}</p>
          <p className="muted">
            Ako neko zaboravi lozinku, ovim ključem postavlja novu. Čuvajte ga u ordinaciji, odvojeno od računara. Ako se izgube sve
            lozinke i ovaj ključ, podaci se ne mogu otvoriti.
          </p>
        </div>
      ) : null}
      <div className="row no-print">
        <button type="button" className="button" onClick={() => window.print()}>
          <Printer size={18} /> Odštampaj
        </button>
        <label className="check">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          Kodovi su odštampani ili zapisani
        </label>
        <button type="button" className="button button--primary" disabled={!confirmed} onClick={props.onDone}>
          {props.doneLabel ?? 'Nastavi'}
        </button>
      </div>
    </div>
  );
}

export type { ProtectionCodes };

/** "14.12.2026" (also 14.12.2026., 14/12/2026, 14-12-2026) → 2026-12-14, or null. */
export function parseDate(text: string): string | null {
  const m = /^\s*(\d{1,2})[./\- ]\s*(\d{1,2})[./\- ]\s*(\d{4})\.?\s*$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function showDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}.` : iso;
}

/**
 * Date typed as on paper (dd.mm.gggg.). The value is YYYY-MM-DD when the text is a date;
 * otherwise the text itself, which saving then rejects with a message.
 */
export function DateInput(props: { value: string; onChange: (value: string) => void; form?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(showDate(props.value));
  const [shown, setShown] = useState(props.value);
  if (props.value !== shown) {
    // Changed from outside (another patient, a cleared row): show the new value.
    setShown(props.value);
    setText(showDate(props.value));
  }
  const invalid = text.trim() !== '' && parseDate(text) === null;
  return (
    <input
      form={props.form}
      autoFocus={props.autoFocus}
      inputMode="numeric"
      placeholder="dd.mm.gggg."
      aria-invalid={invalid || undefined}
      className={invalid ? 'input--invalid' : undefined}
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        const iso = next.trim() === '' ? '' : (parseDate(next) ?? next);
        setShown(iso);
        props.onChange(iso);
      }}
      onBlur={() => {
        const iso = parseDate(text);
        if (iso) setText(showDate(iso));
      }}
    />
  );
}
