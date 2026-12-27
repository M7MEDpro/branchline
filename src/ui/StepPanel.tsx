import { Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { leaves } from '../engine/fill.ts'
import { before, into, isStart, outs, pairs, spec, SPECS, type Field } from '../engine/kinds.ts'
import type { Kind, Line, Out, Run, Step } from '../engine/types.ts'
import { CopyLine, CourierSwitch, Pick } from './bits.tsx'
import { KindIcon } from './icons.tsx'
import { known } from './known.ts'
import { Slot, type SlotHand } from './Slot.tsx'
import { label } from './words.ts'
import { useYard } from './yard.tsx'

interface Props { line: Line; step: Step; runs: Run[]; fault?: string; onSet(set: Record<string, string>, name?: string, kind?: Kind): void; onAfter(from: string, out: Out): void; onRemove(): void; onAdd(out: Out, at: DOMRect): void; onClose(): void }

export function StepPanel({ line, step, runs, fault, onSet, onAfter, onRemove, onAdd, onClose }: Props) {
  const { yard } = useYard(), s = spec(step.kind), held = useRef<SlotHand | null>(null), form = useRef<HTMLDivElement>(null)
  useEffect(() => { held.current = null; form.current?.scrollTo({ top: 0 }) }, [step.id])
  const back = before(line, step.id).reverse(), names = Object.fromEntries(back.map((b) => [b.id, b.name]))
  const set = (k: string, v: string) => onSet({ ...step.set, [k]: v })
  const from = into(line, step.id), start = isStart(step.kind), takes = s.fields.some((f) => f.type === 'text' || f.type === 'long' || f.type === 'pairs')
  // A chip needs a box to go into. With none chosen yet, it goes into the first empty one.
  const put = (id: string, path: string) => { if (!held.current) { const all = [...(form.current?.querySelectorAll<HTMLElement>('.slot') ?? [])]; (all.find((e) => !e.textContent) ?? all.at(-1))?.focus({ preventScroll: true }) } held.current?.put(id, path) }
  const ways = line.steps.filter((x) => x.id !== step.id && !before(line, x.id).some((b) => b.id === step.id)).flatMap((x) => outs(x.kind).map((o) => [`${x.id}/${o}`, o === 'next' ? x.name : `${x.name}: ${o}`] as const))
  return (
    <div className="panel" ref={form}>
      <header><i className="tile"><KindIcon kind={step.kind} /></i><div><input className="name" aria-label="The step’s name" value={step.name} maxLength={48} onChange={(e) => onSet(step.set, e.target.value)} />{s.title !== step.name && <p>{s.title}</p>}</div><button type="button" className="plain" aria-label="Close" onClick={onClose}><X size={20} aria-hidden="true" /></button></header>
      {fault && <p className="fault">{fault}</p>}
      {start && <div className="field"><p className="label">What starts this line</p><Pick label="What starts this line" value={step.kind} options={SPECS.filter((x) => x.group === 'start').map((x) => [x.kind, x.kind === 'hand' ? 'You' : x.title])} onChange={(k) => { const n = spec(k); onSet({ ...n.set, ...(step.set.sample && n.set.sample !== undefined ? { sample: step.set.sample } : {}) }, SPECS.some((x) => x.name === step.name) ? n.name : step.name, k) }} /><p className="hint">{s.about}.</p></div>}
      {step.kind === 'hook' && <div className="field"><p className="label">Its address</p><CopyLine label="Copy the address" text={yard.server ? `${location.origin}/hook/${line.key}` : `https://your-server/hook/${line.key.slice(0, 10)}…`} /><p className="hint">{yard.server ? 'Send JSON here with POST. Whoever has this address can start the line, so treat it like a password.' : 'This demo lives in your browser, where nothing outside can reach it. Start the server from the repo and the address is real. Run sends the data below.'}</p></div>}
      {s.fields.filter((f) => f.show?.(step.set) ?? true).map((f) => <One key={`${step.id}-${step.kind}-${f.key}`} f={f} id={`f-${f.key}`} value={step.set[f.key] ?? ''} names={names} onChange={(v) => set(f.key, v)} onHold={(h) => { held.current = h }} />)}
      {step.set.url?.startsWith('practice://courier') && <div className="field"><CourierSwitch /></div>}
      {takes && back.length > 0 && <section className="data"><h3>Data to use</h3><p className="hint">Press one to put it where you were writing.</p>{back.map((b) => { const all = leaves(known(b, runs)); return <div key={b.id}><h4><KindIcon kind={b.kind} size={15} />{b.name}</h4>{all.length ? <ul>{all.map(([path, eg]) => <li key={path}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => put(b.id, path)}><span className="chip">{label(path)}</span><small>{eg || 'empty'}</small></button></li>)}</ul> : <p className="hint">Run the line once and what comes back shows here.</p>}</div> })}</section>}
      <footer>
        {!start && <div className="field"><label htmlFor="after" className="label">Comes after</label><select id="after" value={from ? `${from.from}/${from.out}` : ''} onChange={(e) => { const [a, o] = e.target.value.split('/'); if (a) onAfter(a, o as Out) }}>{!from && <option value="">Nothing yet</option>}{ways.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>}
        <div className="row">{outs(step.kind).map((o) => <button key={o} type="button" className="quiet" onClick={(e) => onAdd(o, e.currentTarget.getBoundingClientRect())}><Plus size={17} aria-hidden="true" />{o === 'next' ? 'Add a step after' : `Add on ${o}`}</button>)}{!start && <button type="button" className="quiet danger" onClick={onRemove}><Trash2 size={16} aria-hidden="true" />Remove</button>}</div>
      </footer>
    </div>
  )
}

function One({ f, id, value, names, onChange, onHold }: { f: Field; id: string; value: string; names: Record<string, string>; onChange(v: string): void; onHold(h: SlotHand): void }) {
  const hint = f.hint && <p className="hint" id={`${id}-h`}>{f.hint}</p>
  if (f.type === 'pairs') return <Pairs f={f} id={id} value={value} names={names} onChange={onChange} onHold={onHold} />
  if (f.type === 'pick') return <div className="field"><label className="label" htmlFor={id}>{f.label}</label><select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{f.options!.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
  if (f.type === 'time') return <div className="field"><label className="label" htmlFor={id}>{f.label}</label><input id={id} type="time" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} /></div>
  if (f.type === 'json') { let bad = false; try { JSON.parse(value) } catch { bad = true } return <div className="field"><label className="label" htmlFor={id}>{f.label}</label><textarea id={id} rows={Math.min(12, value.split('\n').length + 1)} value={value} spellCheck={false} aria-invalid={bad} aria-describedby={`${id}-h`} onChange={(e) => onChange(e.target.value)} />{bad ? <p className="hint bad" id={`${id}-h`}>That isn’t JSON yet. Check the quotes and commas.</p> : hint}</div> }
  return <div className="field"><p className="label" id={`${id}-l`} onClick={() => document.getElementById(id)?.focus()}>{f.label}</p><Slot id={id} value={value} long={f.type === 'long'} names={names} onChange={onChange} onHold={onHold} labelledBy={`${id}-l`} describedBy={f.hint ? `${id}-h` : undefined} />{hint}</div>
}
function Pairs({ f, id, value, names, onChange, onHold }: { f: Field; id: string; value: string; names: Record<string, string>; onChange(v: string): void; onHold(h: SlotHand): void }) {
  const rows = pairs(value), said = useRef(value), [ids, setIds] = useState(() => rows.map((_, i) => i)), next = useRef(rows.length)
  // Undo can change how many rows there are.
  if (ids.length !== rows.length) setIds(rows.map((_, i) => ids[i] ?? next.current++))
  const put = (r: [string, string][]) => { said.current = JSON.stringify(r); onChange(said.current) }
  return (
    <fieldset className="field pairs"><legend className="label">{f.label}</legend>
      {rows.map(([k, v], i) => <div className="pair" key={ids[i]}><input aria-label={`${f.names} ${i + 1}, name`} placeholder={f.names} value={k} onChange={(e) => put(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} /><span className="hidden" id={`${id}-${i}-l`}>{k || `${f.names} ${i + 1}`}, value</span><Slot id={`${id}-${i}`} value={v} names={names} onChange={(x) => put(rows.map((r, j) => (j === i ? [r[0], x] : r)))} onHold={onHold} labelledBy={`${id}-${i}-l`} /><button type="button" className="plain" aria-label={`Remove ${k || `row ${i + 1}`}`} onClick={() => { setIds(ids.filter((_, j) => j !== i)); put(rows.filter((_, j) => j !== i)) }}><X size={16} aria-hidden="true" /></button></div>)}
      <button type="button" className="quiet" onClick={(e) => { const b = e.currentTarget; setIds([...ids, next.current++]); put([...rows, ['', '']]); setTimeout(() => (b.previousElementSibling?.querySelector('input') as HTMLElement | null)?.focus()) }}><Plus size={16} aria-hidden="true" />Add a {f.names!.toLowerCase()}</button>
    </fieldset>
  )
}
