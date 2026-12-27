import { Plus } from 'lucide-react'
import { faults } from '../engine/engine.ts'
import { startOf, tidy, COL, ROW } from '../engine/kinds.ts'
import { blank } from '../engine/samples.ts'
import type { Line } from '../engine/types.ts'
import { Switch } from './bits.tsx'
import { track } from './geometry.ts'
import { KindIcon, Signal } from './icons.tsx'
import { about, ago, where } from './words.ts'
import { go, useNow, useYard } from './yard.tsx'

export function Lines() {
  const { yard, state } = useYard(), now = useNow(30_000)
  const make = () => { const l = blank(state.lines.filter((x) => x.name.startsWith('New line')).length); void yard.save(l).then(() => go(`line/${l.id}`)) }
  return (
    <main className="page lines">
      <div className="top"><h1>Lines</h1><button type="button" className="go" onClick={make}><Plus size={18} aria-hidden="true" />New line</button></div>
      {state.lines.length ? <ul>{state.lines.map((l) => {
        const last = state.runs.find((r) => r.lineId === l.id), s = startOf(l), bad = Object.keys(faults(l)).length > 0
        return <li key={l.id}>
          <a className="line" href={`#/line/${l.id}`}><h2>{l.name}</h2><p>{s && about(s)}</p><Small line={l} /></a>
          <div className="last">{last ? <a href={`#/line/${l.id}/run/${last.id}`} className={last.state}><Signal state={last.state} /><span><b>{where(last)}</b><small>{ago(last.startedAt, now)}</small></span></a> : <span className="never">Hasn’t run yet</span>}</div>
          <span className="onoff"><span>{l.on ? 'On' : 'Off'}</span><Switch on={l.on} label={`${l.name} is on`} disabled={!l.on && bad} onChange={(on) => void yard.save({ ...l, on }).catch(() => {})} /></span>
        </li>
      })}</ul> : <div className="none"><h2>No lines yet</h2><p>A line starts with something that happens, and does the steps you draw after it.</p><button type="button" className="go" onClick={make}><Plus size={18} aria-hidden="true" />Draw the first one</button></div>}
    </main>
  )
}
/** The line as a small map of itself. */
function Small({ line }: { line: Line }) {
  const t = tidy(line), at = (x: number, y: number) => ({ x: (x / COL) * 70, y: (y / ROW) * 52 }), w = Math.max(...t.steps.map((s) => at(s.x, 0).x)) + 40, h = Math.max(...t.steps.map((s) => at(0, s.y).y)) + 40
  return <div className="small" style={{ width: w, height: h }} aria-hidden="true"><svg width={w} height={h}>{line.links.map((k) => { const a = t.steps.find((s) => s.id === k.from), b = t.steps.find((s) => s.id === k.to); if (!a || !b) return null; const p = at(a.x, a.y), q = at(b.x, b.y); return <path key={k.to} d={k.out === 'no' ? `M${p.x + 20} ${p.y + 40}V${q.y + 8}Q${p.x + 20} ${q.y + 20} ${p.x + 32} ${q.y + 20}H${q.x}` : track({ x: p.x + 40, y: p.y + 20 }, { x: q.x, y: q.y + 20 }, 'next', false).replace(/C[\d. -]+/, () => `C${p.x + 58} ${p.y + 20} ${q.x - 18} ${q.y + 20} ${q.x} ${q.y + 20}`)} /> })}</svg>{t.steps.map((s) => { const p = at(s.x, s.y); return <i key={s.id} className="tile" style={{ left: p.x, top: p.y }}><KindIcon kind={s.kind} size={18} /></i> })}</div>
}
