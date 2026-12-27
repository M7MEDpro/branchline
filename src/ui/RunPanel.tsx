import { ArrowLeft, PencilLine } from 'lucide-react'
import { useState } from 'react'
import { PAUSE, TRIES } from '../engine/engine.ts'
import { leaves } from '../engine/fill.ts'
import { stepOf } from '../engine/kinds.ts'
import type { Data, Line, Run, StopState } from '../engine/types.ts'
import { CourierSwitch } from './bits.tsx'
import { KindIcon, Signal } from './icons.tsx'
import { ago, BY, count, span, STATE } from './words.ts'
import { useNow, useYard } from './yard.tsx'

/** A run, told in order: where it is, what went into each step and what came out. */
export function RunPanel({ run, now: line, shown, over, selected, onSelect, onEdit }: { run: Run; now: Line | undefined; shown: Record<string, StopState>; over: boolean; selected: string | null; onSelect(id: string | null): void; onEdit(id?: string): void }) {
  const { yard } = useYard(), t = useNow(over && run.state !== 'held' ? 30_000 : 500), [asked, ask] = useState(false)
  const order = run.line.steps.filter((s) => shown[s.id] !== 'ahead').sort((a, b) => run.stops[a.id]!.n - run.stops[b.id]!.n), left = run.line.steps.filter((s) => shown[s.id] === 'ahead')
  const stop = run.line.steps.find((s) => shown[s.id] === 'stopped' || shown[s.id] === 'unsure'), at = stop && run.stops[stop.id]!, done = order.filter((s) => shown[s.id] === 'done' && s.kind !== 'if' && s.kind !== 'set')
  const held = run.line.steps.find((s) => shown[s.id] === 'held'), h = held && run.stops[held.id]!, edited = !!line && !!stop && line.version > run.line.version
  const carry = (arrived: boolean) => { if (asked) return; ask(true); void yard.carryOn(run.id, stop!.id, arrived).finally(() => setTimeout(() => ask(false), 400)) }
  const head = stop ? (at!.state === 'unsure' ? `Did it arrive?` : `Stopped at ${stop.name}`) : held ? `Waiting at ${held.name}` : over && run.state === 'done' ? 'Arrived' : 'On its way'
  return (
    <div className="panel run">
      <button type="button" className="back" onClick={() => onEdit()}><ArrowLeft size={17} aria-hidden="true" />Back to the line</button>
      <div className={`verdict ${stop ? at!.state : held ? 'held' : over && run.state === 'done' ? 'done' : 'running'}`} aria-live="polite">
        <h2><Signal state={stop ? at!.state : held ? 'held' : over && run.state === 'done' ? 'done' : 'running'} />{head}</h2>
        {stop ? <p>{at!.error}</p> : held && h ? <p>{h.error ? `${h.error} Trying again ${h.until! > t ? `in ${Math.ceil((h.until! - t) / 1000)} s` : 'now'}, ${TRIES - h.tries} of ${PAUSE.length} tries left.` : `Goes on ${h.until! - t > 6e4 ? `at ${new Date(h.until!).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : `in ${Math.max(0, Math.ceil((h.until! - t) / 1000))} s`}.`}</p> : <p>{BY[run.by]}, {ago(run.startedAt, t)}{over && run.endedAt ? (run.endedAt - run.startedAt < 6e5 ? `. It took ${span(run.endedAt - run.startedAt)}` : `. Arrived ${ago(run.endedAt, t)}`) : ''}.</p>}
        {stop && <>
          {done.length > 0 && <p className="kept">{count(done.length, 'step')} already done. {done.length === 1 ? 'It stays' : 'They stay'} done and won’t happen twice.</p>}
          {run.stops[stop.id]!.input.url?.toString().startsWith('practice://courier') && <CourierSwitch />}
          {at!.state === 'unsure' ? <div className="stack"><p className="hint">Branchline never sends a thing like this again by itself. Look at the other side, then say which it is.</p><button type="button" className="go" disabled={asked} onClick={() => carry(false)}>It didn’t arrive, send it again</button><button type="button" className="quiet" disabled={asked} onClick={() => carry(true)}>It arrived, go on without the answer</button></div>
            : <div className="stack"><button type="button" className="go" disabled={asked} onClick={() => carry(false)}>Carry on from here</button>{line && <button type="button" className="quiet" onClick={() => onEdit(stop.id)}><PencilLine size={16} aria-hidden="true" />Mend this step first</button>}{edited && <p className="hint">You have changed the line since. The rest of this run will use it as it is now.</p>}</div>}
        </>}
      </div>
      <ol className="log">{order.map((s) => { const p = run.stops[s.id]!, on = selected === s.id, st = shown[s.id]!; return <li key={s.id} className={on ? 'on' : ''}>
        <button type="button" aria-expanded={on} onClick={() => onSelect(on ? null : s.id)}><Signal state={st} /><b>{s.name}</b><small>{st === 'done' ? (stepOf(run.line, s.id)?.kind === 'if' ? (p.output.result ? 'Yes' : 'No') : p.tries > 1 ? `Try ${p.tries}` : p.ms > 0 ? span(p.ms) : 'Done') : STATE[st]}</small></button>
        {on && <div className="inside"><Facts title="What went in" data={p.input} none="Nothing was needed." /><Facts title={st === 'stopped' ? 'What came back' : 'What came out'} data={p.output} none={st === 'done' ? 'Nothing.' : 'Nothing yet.'} /></div>}
      </li> })}{left.map((s) => <li key={s.id} className="ahead"><span><Signal state="ahead" /><b>{s.name}</b><small><KindIcon kind={s.kind} size={15} /></small></span></li>)}</ol>
    </div>
  )
}
function Facts({ title, data, none }: { title: string; data: Data; none: string }) { const all = leaves(data); return <section><h3>{title}</h3>{all.length ? <dl>{all.map(([k, v]) => <div key={k}><dt>{k.replace(/\./g, ', ').replace(/_/g, ' ')}</dt><dd>{v || 'empty'}</dd></div>)}</dl> : <p className="hint">{none}</p>}</section> }
