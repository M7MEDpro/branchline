import { AnimatePresence, motion } from 'motion/react'
import { AlignHorizontalSpaceAround, ChevronLeft, Play, Redo2, Trash2, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { faults as check } from '../engine/engine.ts'
import { connect, idFor, into, spec, startOf, stepOf, tidy, without } from '../engine/kinds.ts'
import type { Data, Kind, Line } from '../engine/types.ts'
import { Stale } from '../yard/yard.ts'
import { Switch } from './bits.tsx'
import { Canvas, type Ask, type Hands } from './Canvas.tsx'
import { room } from './geometry.ts'
import { Signal } from './icons.tsx'
import { calm } from './motion.ts'
import { Palette } from './Palette.tsx'
import { RunPanel } from './RunPanel.tsx'
import { StepPanel } from './StepPanel.tsx'
import { useJourney } from './useJourney.ts'
import { ago, count, where } from './words.ts'
import { go, useMedia, useYard } from './yard.tsx'

interface Draft { line: Line; past: Line[]; next: Line[]; saved: Line }
/** Changes you haven't saved survive a look at another page. */
const drafts = new Map<string, Draft>()
export const unsaved = () => [...drafts.values()].some((d) => d.line !== d.saved)
const same = (a: Line, b: Line) => JSON.stringify([a.name, a.on, a.steps, a.links]) === JSON.stringify([b.name, b.on, b.steps, b.links])
const neat = (l: Line) => { const t = tidy(l); return l.steps.every((s, i) => s.x === t.steps[i]!.x && s.y === t.steps[i]!.y) }

export function Editor({ id, runId, first }: { id: string; runId?: string; first?: string }) {
  const { yard, state } = useYard(), live = state.lines.find((l) => l.id === id), run = runId ? state.runs.find((r) => r.id === runId) ?? null : null
  const [d, setD] = useState<Draft | null>(() => { const kept = drafts.get(id); return kept && kept.line !== kept.saved ? kept : live ? { line: live, past: [], next: [], saved: live } : null })
  const [sel, setSel] = useState<string | null>(first ?? null), [ask, setAsk] = useState<Ask | null>(null), [clash, setClash] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [sure, setSure] = useState(false)
  const down = useMedia('(max-width: 760px)'), hands = useRef<Hands>(null), trip = useJourney(run), runs = useMemo(() => state.runs.filter((r) => r.lineId === id), [state.runs, id])
  useEffect(() => { if (d) drafts.set(id, d) }, [d, id])
  // Somebody else saved it, or the switch was used on the list: take theirs, unless there is work here.
  useEffect(() => { if (live && d && live.version !== d.saved.version) { if (d.line === d.saved || same(d.line, live)) setD({ line: live, past: [], next: [], saved: live }) } }, [live, d])
  useEffect(() => { setSel(first ?? null) }, [runId, first])
  useEffect(() => { // The sheet on a phone covers most of the canvas, so the card has to end up above it.
    if (sel) { const t = setTimeout(() => hands.current?.reveal(sel, down && !runId ? 0.68 : 0), 60); return () => clearTimeout(t) } }, [sel, down, runId])
  // On a small screen the canvas follows the carriage, and comes to rest at the signal it stopped at.
  const look = run ? [...trip.moving][0] ?? run.line.steps.find((s) => ['stopped', 'unsure', 'held', 'running'].includes(trip.shown![s.id]!))?.id ?? '' : ''
  useEffect(() => { if (look && !sel) { const t = setTimeout(() => hands.current?.reveal(look), 90); return () => clearTimeout(t) } }, [look, sel])
  const change = useCallback((f: (l: Line) => Line, merge = false) => setD((x) => { if (!x) return x; const n = f(x.line); if (n === x.line) return x; return { ...x, line: n, past: merge && x.past.length ? x.past : [...x.past.slice(-80), x.line], next: [] } }), [])
  const undo = useCallback(() => setD((x) => (x?.past.length ? { ...x, line: x.past.at(-1)!, past: x.past.slice(0, -1), next: [x.line, ...x.next] } : x)), []), redo = useCallback(() => setD((x) => (x?.next.length ? { ...x, line: x.next[0]!, past: [...x.past, x.line], next: x.next.slice(1) } : x)), [])
  // Typing in one box is one step back, not one per letter.
  const typing = useRef({ key: '', at: 0 })

  const save = useCallback(async (extra: Partial<Line> = {}): Promise<boolean> => {
    if (!d) return false
    const l = { ...d.line, ...extra }; if (l === d.saved || (same(l, d.saved) && state.lines.some((x) => x.id === id))) return true
    setBusy(true)
    try { await yard.save(l); const now = { ...l, version: l.version + 1 }; setD((x) => x && { line: x.line === d.line ? now : { ...x.line, version: now.version }, past: x.past, next: x.next, saved: now }); setClash(false); setSaid('Saved'); return true }
    catch (e) { if (e instanceof Stale) setClash(true); else setSaid('It couldn’t be saved. Check the connection and try again.'); return false }
    finally { setBusy(false) }
  }, [d, id, state.lines, yard])
  const line = d?.line, dirty = !!d && !same(d.line, d.saved), wrong = useMemo(() => (line ? check(line) : {}), [line]), bad = Object.keys(wrong).length
  const start = async () => {
    if (!line || busy) return
    const s = startOf(line); if (wrong[s?.id ?? '']) { setSel(s!.id); return }
    if (!(await save())) return
    let data: Data = { time: new Date().toISOString() }; try { if (s?.set.sample) data = JSON.parse(s.set.sample) as Data } catch { /* checked above */ }
    go(`line/${id}/run/${await yard.start(id, data)}`)
  }
  useEffect(() => {
    if (run) return
    const k = (e: KeyboardEvent) => { const c = e.ctrlKey || e.metaKey, t = e.target as HTMLElement; if (e.key === 'Escape') { setAsk(null); setSel(null) } if (!c) return; const key = e.key.toLowerCase(); if (key === 's') { e.preventDefault(); void save() } else if ((key === 'z' || key === 'y') && !t.matches('input, textarea, [contenteditable]')) { e.preventDefault(); if (key === 'y' || e.shiftKey) redo(); else undo() } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [run, redo, save, undo])
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 2600); return () => clearTimeout(t) }, [said])

  if (!line || (runId && !run)) return <main className="page"><h1>{runId ? 'This run is gone' : 'There is no line here'}</h1><p className="lead">{runId ? 'Only the last sixty runs are kept.' : 'It may have been deleted.'}</p><p><a className="go" href={runId && line ? `#/line/${id}` : '#/'}>{runId && line ? 'Back to the line' : 'See all lines'}</a></p></main>

  const pick = (kind: Kind) => {
    const { from, out, before } = ask!, s = spec(kind), nid = idFor(s.name, line); setAsk(null)
    change((l) => {
      const src = stepOf(l, from)!, tidyNow = neat(l), p = before ? { x: stepOf(l, before)!.x, y: stepOf(l, before)!.y } : room(l, src, out)
      let n: Line = { ...l, steps: [...l.steps, { id: nid, kind, name: s.name, x: p.x, y: p.y, set: { ...s.set } }], links: [...l.links.filter((k) => !(before && k.to === before)), { from, out, to: nid }, ...(before ? [{ from: nid, out: kind === 'if' ? ('yes' as const) : ('next' as const), to: before }] : [])] }
      if (tidyNow || before) n = tidy(n)
      return n
    }); setSel(nid)
  }
  const remove = (x: string) => { const k = into(line, x); change((l) => (neat(l) ? tidy(without(l, x)) : without(l, x))); setSel(null); if (k) setTimeout(() => hands.current?.focus(k.from), 60) }
  const step = sel ? stepOf(run ? run.line : line, sel) : undefined
  const notes = run ? Object.fromEntries(run.line.steps.flatMap((s) => { const p = run.stops[s.id]!, st = trip.shown![s.id]; return st === 'stopped' ? [[s.id, p.status ? `Stopped: ${p.status}` : 'Stopped here']] : st === 'unsure' ? [[s.id, 'Did it arrive?']] : st === 'held' && p.error ? [[s.id, `Trying again, ${p.tries} of 3`]] : st === 'running' ? [[s.id, 'Waiting for an answer']] : [] })) : {}
  const panel = run ? 'run' : step ? 'step' : 'line', sheet = down && (panel === 'line' ? false : true)
  return (
    <main className={`editor ${panel} ${down ? 'down' : ''}`}>
      <div className="bar">
        <a href="#/" className="up" aria-label="All lines"><ChevronLeft size={20} aria-hidden="true" /></a>
        {run ? <h1>{run.line.name}</h1> : <input className="title" aria-label="The line’s name" value={line.name} maxLength={60} onChange={(e) => { const v = e.target.value; change((l) => ({ ...l, name: v }), typing.current.key === 'title'); typing.current = { key: 'title', at: 0 } }} />}
        {!run && <div className="tools"><button type="button" aria-label="Undo" disabled={!d!.past.length} onClick={undo}><Undo2 size={18} aria-hidden="true" /></button><button type="button" aria-label="Redo" disabled={!d!.next.length} onClick={redo}><Redo2 size={18} aria-hidden="true" /></button>{!down && <button type="button" aria-label="Tidy the cards" disabled={neat(line)} onClick={() => { change(tidy); setTimeout(() => hands.current?.fit(), 30) }}><AlignHorizontalSpaceAround size={18} aria-hidden="true" /></button>}</div>}
        <div className="end">
          {!run && <><span className="onoff"><span>{line.on ? 'On' : 'Off'}</span><Switch on={line.on} label="The line is on" disabled={busy || (!line.on && bad > 0)} onChange={(on) => { change((l) => ({ ...l, on })); void save({ on }) }} /></span>
            <button type="button" className="quiet save" disabled={!dirty || busy || (line.on && bad > 0)} onClick={() => void save()}>{dirty ? 'Save' : 'Saved'}</button></>}
          <button type="button" className="go" disabled={busy || (!run && bad > 0) || (!!run && !live)} onClick={() => void start()}><Play size={16} fill="currentColor" aria-hidden="true" />{run ? 'Run again' : 'Run'}</button>
        </div>
      </div>
      <div className="stage">
        <Canvas key={run ? run.id : id} hands={hands} line={run ? run.line : line} down={down} selected={sel} onSelect={setSel} faults={run ? undefined : wrong}
          edit={run ? undefined : { move: (x, to) => change((l) => ({ ...l, steps: l.steps.map((s) => (s.id === x ? { ...s, ...to } : s)) })), join: (a, o, b) => change((l) => connect(l, a, o, b) ?? l), ask: setAsk, remove }}
          run={run ? { run, shown: trip.shown!, moving: trip.moving, arrive: trip.arrive, notes } : undefined} />
        {!run && bad > 0 && <button type="button" className="todo" onClick={() => setSel(Object.keys(wrong)[0]!)}><b>{count(bad, 'step')} to finish</b> before this can run</button>}
        <AnimatePresence>{clash && <motion.div className="clash" role="alert" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}><p><b>Somebody saved this line since you opened it.</b> Yours isn’t saved yet.</p><button type="button" className="quiet" onClick={() => { if (live) setD({ line: live, past: [], next: [], saved: live }); setClash(false) }}>Take theirs</button><button type="button" className="quiet" onClick={() => { setD((x) => x && live ? { ...x, line: { ...x.line, version: live.version }, saved: live } : x); setClash(false); setSaid('Press Save to keep yours') }}>Keep mine</button></motion.div>}</AnimatePresence>
        <AnimatePresence>{said && <motion.p className="said" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{said}</motion.p>}</AnimatePresence>
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.aside key={panel === 'step' ? `step-${sel}` : panel} className={sheet ? 'aside sheet' : 'aside'} aria-label={panel === 'step' ? 'The step' : panel === 'run' ? 'The run' : 'The line'}
          initial={sheet && !calm() ? { y: '60%', opacity: 0 } : { opacity: 0, x: 14 }} animate={{ y: 0, x: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}>
          {run ? <RunPanel key={run.id} run={run} now={live} shown={trip.shown!} over={trip.over} selected={sel} onSelect={setSel} onEdit={(x) => go(`line/${id}${x ? `/step/${x}` : ''}`)} />
            : step ? <StepPanel key={step.id} line={line} step={step} runs={runs} fault={wrong[step.id]} onClose={() => { setSel(null); hands.current?.focus(step.id) }} onRemove={() => remove(step.id)} onAdd={(out, r) => setAsk({ from: step.id, out, at: { x: r.left - 340, y: r.top } })}
              onSet={(set, name, kind) => { const key = `${step.id}:${Object.keys(set).find((k) => set[k] !== step.set[k]) ?? 'name'}`, now = Date.now(), merge = typing.current.key === key && now - typing.current.at < 1200; typing.current = { key, at: now }; change((l) => ({ ...l, steps: l.steps.map((s) => (s.id === step.id ? { ...s, set, name: name ?? s.name, kind: kind ?? s.kind } : s)) }), merge) }}
              onAfter={(from, out) => change((l) => { const n = connect(l, from, out, step.id); return n ? (neat(l) ? tidy(n) : n) : l })} />
              : <div className="panel runs"><h2>Runs</h2>{runs.length ? <ul>{runs.map((r) => <li key={r.id}><a href={`#/line/${id}/run/${r.id}`}><Signal state={r.state} /><b>{where(r)}</b><small>{ago(r.startedAt)}</small></a></li>)}</ul> : <p className="hint">None yet. Press Run and watch it go.</p>}
                <footer>{sure ? <div className="stack"><p>Delete “{line.name}”? Its runs stay in the list until they age out, but the line can’t be brought back.</p><div className="row"><button type="button" className="quiet danger" onClick={() => { drafts.delete(id); void yard.remove(id).then(() => go('')) }}>Delete it</button><button type="button" className="quiet" onClick={() => setSure(false)}>Keep it</button></div></div> : <button type="button" className="quiet danger" onClick={() => setSure(true)}><Trash2 size={16} aria-hidden="true" />Delete this line</button>}</footer></div>}
        </motion.aside>
      </AnimatePresence>
      <AnimatePresence>{ask && <Palette at={ask.at} sheet={down} onPick={pick} onClose={() => setAsk(null)} />}</AnimatePresence>
    </main>
  )
}
