import { useEffect, useState, type KeyboardEvent } from 'react';
import { Eraser } from 'lucide-react';
import {
  isSurfaceCode,
  LEGEND,
  LOWER_TEETH,
  surfaceLayout,
  surfaceName,
  UPPER_TEETH,
  type Chart,
  type Surface,
} from '../../../shared/dental';
import type { ToothMark } from '../../../shared/types';
import { api, errorText } from '../api';
import { ErrorNote } from '../ui';

/** Colour per code; the code is always also written (badge, tooltip, list under the chart). */
export const CODE_COLORS: Record<string, string> = {
  Kl: '#e0a030',
  Ks: '#d9480f',
  P: '#2f6fdb',
  Kp: '#b42318',
  Kg: '#6b2c91',
  L: '#12866a',
  R: '#8a5a2b',
  Fr: '#c2185b',
  E: '#5f6b69',
};

const LABELS = Object.fromEntries(LEGEND.map((d) => [d.code, d.label]));

type Tool = string | 'erase' | null;

// Five surfaces of a 40 × 40 tooth: four trapezoids around a square, as on the paper chart.
const SHAPES: Record<'top' | 'bottom' | 'left' | 'right' | 'center', string> = {
  top: '2,2 38,2 27,13 13,13',
  bottom: '2,38 38,38 27,27 13,27',
  left: '2,2 13,13 13,27 2,38',
  right: '38,2 27,13 27,27 38,38',
  center: '13,13 27,13 27,27 13,27',
};

function activate(e: KeyboardEvent, run: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    run();
  }
}

export function ToothChart({ patientId }: { patientId: string }) {
  const [marks, setMarks] = useState<ToothMark[]>([]);
  const [tool, setTool] = useState<Tool>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listToothMarks(patientId).then(setMarks, (err) => setError(errorText(err)));
  }, [patientId]);

  async function run(action: () => Promise<ToothMark[]>) {
    setError(null);
    try {
      setMarks(await action());
    } catch (err) {
      setError(errorText(err));
    }
  }

  function onSurface(chart: Chart, tooth: number, surface: Surface) {
    if (!tool) return setMessage('Prvo izaberite oznaku iznad dijagrama.');
    setMessage(null);
    if (tool === 'erase') void run(() => api.eraseToothMarks(patientId, chart, tooth, surface));
    else void run(() => api.toggleToothMark(patientId, { chart, tooth, surface, code: tool }));
  }

  function onTooth(chart: Chart, tooth: number) {
    if (!tool) return setMessage('Prvo izaberite oznaku iznad dijagrama.');
    if (tool !== 'erase' && isSurfaceCode(tool)) {
      return setMessage(`${tool} (${LABELS[tool]}) se upisuje na površinu: kliknite deo zuba.`);
    }
    setMessage(null);
    if (tool === 'erase') void run(() => api.eraseToothMarks(patientId, chart, tooth, null));
    else void run(() => api.toggleToothMark(patientId, { chart, tooth, surface: null, code: tool }));
  }

  return (
    <div className="card" onKeyDown={(e) => e.key === 'Escape' && setTool(null)}>
      <h2 className="card__title">Zubni dijagram</h2>
      <div className="tools" role="toolbar" aria-label="Oznaka za upis">
        {LEGEND.map((d) => (
          <button
            key={d.code}
            type="button"
            className={`tool${tool === d.code ? ' tool--active' : ''}`}
            aria-pressed={tool === d.code}
            title={isSurfaceCode(d.code) ? 'Upisuje se na površinu zuba' : 'Upisuje se na ceo zub'}
            onClick={() => {
              setTool(tool === d.code ? null : d.code);
              setMessage(null);
            }}
          >
            <span className="swatch" style={{ background: CODE_COLORS[d.code] }} />
            <strong>{d.code}</strong> {d.label}
          </button>
        ))}
        <button
          type="button"
          className={`tool${tool === 'erase' ? ' tool--active' : ''}`}
          aria-pressed={tool === 'erase'}
          onClick={() => setTool(tool === 'erase' ? null : 'erase')}
        >
          <Eraser size={16} /> Gumica
        </button>
      </div>
      <p className="muted tools__hint">
        {tool === null
          ? 'Izaberite oznaku, pa kliknite zub. Karijes i plomba idu na površinu, ostale oznake na ceo zub (klik na broj ili bilo gde na zubu). Isti klik ponovo briše oznaku.'
          : tool === 'erase'
            ? 'Gumica: klik na površinu briše nju, klik na broj zuba briše sve oznake tog zuba.'
            : isSurfaceCode(tool)
              ? `${tool}: kliknite površinu zuba.`
              : `${tool}: kliknite zub.`}
      </p>
      {message ? <p className="note note--info">{message}</p> : null}
      <ErrorNote text={error} />
      {(['status', 'sanacija'] as Chart[]).map((chart) => (
        <ChartRows
          key={chart}
          chart={chart}
          marks={marks.filter((m) => m.chart === chart)}
          onSurface={onSurface}
          onTooth={onTooth}
        />
      ))}
    </div>
  );
}

function ChartRows(props: {
  chart: Chart;
  marks: ToothMark[];
  onSurface: (chart: Chart, tooth: number, surface: Surface) => void;
  onTooth: (chart: Chart, tooth: number) => void;
}) {
  const { chart, marks } = props;
  const of = (tooth: number) => marks.filter((m) => m.tooth === tooth);
  return (
    <section className="chart" aria-label={chart === 'status' ? 'Status' : 'Sanacija'}>
      <h3>{chart === 'status' ? 'Status' : 'Sanacija'}</h3>
      <div className="chart__jaw chart__jaw--upper">
        {UPPER_TEETH.map((n) => (
          <Tooth key={n} chart={chart} tooth={n} marks={of(n)} upper onSurface={props.onSurface} onTooth={props.onTooth} />
        ))}
      </div>
      <div className="chart__jaw chart__jaw--lower">
        {LOWER_TEETH.map((n) => (
          <Tooth key={n} chart={chart} tooth={n} marks={of(n)} upper={false} onSurface={props.onSurface} onTooth={props.onTooth} />
        ))}
      </div>
      <MarkList marks={marks} />
    </section>
  );
}

function Tooth(props: {
  chart: Chart;
  tooth: number;
  marks: ToothMark[];
  upper: boolean;
  onSurface: (chart: Chart, tooth: number, surface: Surface) => void;
  onTooth: (chart: Chart, tooth: number) => void;
}) {
  const { chart, tooth, marks, upper } = props;
  const layout = surfaceLayout(tooth);
  const whole = marks.filter((m) => m.surface === null);
  const extracted = whole.some((m) => m.code === 'E');
  const bySurface = new Map(marks.filter((m) => m.surface).map((m) => [m.surface as Surface, m.code]));
  const where: [keyof typeof SHAPES, Surface][] = [
    ['top', layout.top],
    ['bottom', layout.bottom],
    ['left', layout.left],
    ['right', layout.right],
    ['center', 'O'],
  ];

  const number = (
    <button
      type="button"
      className="tooth2__number"
      onClick={() => props.onTooth(chart, tooth)}
      aria-label={`Zub ${tooth}${whole.length ? `: ${whole.map((m) => m.code).join(', ')}` : ''}`}
    >
      {tooth}
    </button>
  );
  const badges = (
    <div className="tooth2__badges">
      {whole.map((m) => (
        <span key={m.id} className="badge" style={{ background: CODE_COLORS[m.code] }} title={LABELS[m.code]}>
          {m.code}
        </span>
      ))}
    </div>
  );

  return (
    <div className={`tooth2${extracted ? ' tooth2--extracted' : ''}`}>
      {upper ? badges : number}
      <svg viewBox="0 0 40 40" className="tooth2__svg">
        {where.map(([pos, surface]) => {
          const code = bySurface.get(surface);
          const label = `Zub ${tooth}, ${surfaceName(surface, tooth)} površina${code ? `: ${code} (${LABELS[code]})` : ''}`;
          return (
            <polygon
              key={pos}
              points={SHAPES[pos]}
              className="surface"
              style={code ? { fill: CODE_COLORS[code] } : undefined}
              role="button"
              tabIndex={0}
              aria-label={label}
              onClick={() => props.onSurface(chart, tooth, surface)}
              onKeyDown={(e) => activate(e, () => props.onSurface(chart, tooth, surface))}
            >
              <title>{label}</title>
            </polygon>
          );
        })}
        {extracted ? <path d="M3 3 37 37M37 3 3 37" className="tooth2__cross" /> : null}
      </svg>
      {upper ? number : badges}
    </div>
  );
}

/** The same marks in words, so nothing depends on colour alone. */
function MarkList({ marks }: { marks: ToothMark[] }) {
  if (marks.length === 0) return <p className="muted chart__list">Nema oznaka.</p>;
  const teeth = [...new Set(marks.map((m) => m.tooth))].sort((a, b) => a - b);
  return (
    <p className="chart__list">
      {teeth.map((t) => {
        const own = marks.filter((m) => m.tooth === t);
        const whole = own.filter((m) => !m.surface).map((m) => m.code);
        const codes = [...new Set(own.filter((m) => m.surface).map((m) => m.code))];
        const parts = [
          ...whole,
          ...codes.map(
            (c) =>
              `${c} (${own
                .filter((m) => m.code === c && m.surface)
                .map((m) => m.surface)
                .join(', ')})`,
          ),
        ];
        return (
          <span key={t}>
            <strong>{t}</strong> {parts.join(', ')}
          </span>
        );
      })}
    </p>
  );
}
