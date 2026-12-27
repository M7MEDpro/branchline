import { Maximize2, Minus, Plus } from 'lucide-react'
import { AnimatePresence, motion, useMotionTemplate, useTransform } from 'motion/react'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as Press, type Ref } from 'react'
import { connect, H, into, outs, W } from '../engine/kinds.ts'
import type { Line, Out, Run, Step, StopState } from '../engine/types.ts'
import { box, mouth, port, spots, toward, track, type Spot } from './geometry.ts'
import { KindIcon, Signal } from './icons.tsx'
import { settle } from './motion.ts'
import { Track } from './Track.tsx'
import { useGlide } from './useGlide.ts'
import { useView } from './useView.ts'
import { about, STATE } from './words.ts'

export interface Hands { fit(): void; reveal(id: string, under?: number): void; focus(id: string): void }
export interface Ask { from: string; out: Out; before?: string; at: Spot }
interface Props {
  line: Line; selected: string | null; onSelect(id: string | null): void; down: boolean; hands?: Ref<Hands>
  faults?: Record<string, string>
  edit?: { move(id: string, to: Spot): void; join(from: string, out: Out, to: string): void; ask(a: Ask): void; remove(id: string): void }
  run?: { run: Run; shown: Record<string, StopState>; moving: Set<string>; arrive(id: string): void; notes: Record<string, string> }
}
const WAY: Record<Out, string> = { next: '', yes: 'Yes', no: 'No' }

export function Canvas({ line, selected, onSelect, down, hands, faults = {}, edit, run }: Props) {
  const root = useRef<HTMLDivElement>(null), view = useView(root), [drag, setDrag] = useState<(Spot & { id: string }) | null>(null), [cord, setCord] = useState<{ from: string; out: Out; to: Spot; over: string | null; ok: boolean } | null>(null), [hot, setHot] = useState<string | null>(null)
  const goal = spots(line, down); if (drag && goal.has(drag.id)) goal.set(drag.id, { x: drag.x, y: drag.y })
  const at = useGlide(goal, !!drag || !edit)
  const fit = (slow = true) => view.fit(box(goal), slow, down ? 0.8 : 0.7)
  useImperativeHandle(hands, () => ({ fit: () => fit(), reveal: (id, under) => { const s = goal.get(id); if (s) view.reveal(s, W, H, under) }, focus: (id) => root.current?.querySelector<HTMLElement>(`[data-step="${id}"]`)?.focus({ preventScroll: true }) }))
  // Fits once there is a size to fit into, and again when the screen turns.
  useLayoutEffect(() => { fit(false) }, [line.id, down, !!run])
  const touched = useRef(false)
  useEffect(() => { const el = root.current!, o = new ResizeObserver(() => { if (!touched.current) fit(false) }); o.observe(el); const t = () => { touched.current = true }; el.addEventListener('pointerdown', t); el.addEventListener('wheel', t, { passive: true }); return () => { o.disconnect(); el.removeEventListener('pointerdown', t); el.removeEventListener('wheel', t) } }, [line.id, down])

  const lift = (e: Press, s: Step) => {
    if (e.button !== 0 || !edit || down) return
    const el = e.currentTarget as HTMLElement, a = view.world(e.clientX, e.clientY), from = at.get(s.id)!; let moved = false, last = from
    const move = (m: PointerEvent) => { const b = view.world(m.clientX, m.clientY); if (!moved && Math.hypot(b.x - a.x, b.y - a.y) < 5) return; if (!moved) { moved = true; try { el.setPointerCapture(m.pointerId) } catch { /* gone */ } } last = { x: Math.round((from.x + b.x - a.x) / 4) * 4, y: Math.round((from.y + b.y - a.y) / 4) * 4 }; setDrag({ id: s.id, ...last }) }
    const up = (u: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setDrag(null); if (moved && u.type === 'pointerup') { edit.move(s.id, last); el.dataset.dragged = 'true'; setTimeout(() => delete el.dataset.dragged) } }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const pull = (e: Press, s: Step, out: Out) => {
    if (e.button !== 0 || !edit) return
    e.stopPropagation(); e.preventDefault()
    const a = { x: e.clientX, y: e.clientY }; let moved = false, over: string | null = null, ok = false
    const move = (m: PointerEvent) => { if (!moved && Math.hypot(m.clientX - a.x, m.clientY - a.y) < 6) return; moved = true; over = document.elementFromPoint(m.clientX, m.clientY)?.closest('[data-step]')?.getAttribute('data-step') ?? null; if (over === s.id) over = null; ok = !!over && !!connect(line, s.id, out, over); setCord({ from: s.id, out, to: view.world(m.clientX, m.clientY), over, ok }) }
    const up = (u: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setCord(null); if (u.type !== 'pointerup') return; if (over && ok) edit.join(s.id, out, over); else if (!over) edit.ask({ from: s.id, out, at: { x: u.clientX, y: u.clientY } }) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const keys = (e: KeyboardEvent, s: Step) => {
    if (e.target !== e.currentTarget) return
    if (e.key.startsWith('Arrow')) { e.preventDefault(); const p = at.get(s.id)!; if (e.altKey && edit && !down) { const d = ({ ArrowRight: [20, 0], ArrowLeft: [-20, 0], ArrowDown: [0, 20], ArrowUp: [0, -20] } as Record<string, [number, number]>)[e.key]!; edit.move(s.id, { x: p.x + d[0], y: p.y + d[1] }) } else { const n = toward(at, s.id, e.key); if (n) { root.current?.querySelector<HTMLElement>(`[data-step="${n}"]`)?.focus({ preventScroll: true }); view.reveal(at.get(n)!, W, H) } } }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(s.id) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && edit && into(line, s.id)) { e.preventDefault(); edit.remove(s.id) }
  }
  const dots = useTransform(view.k, (k) => `${24 * k}px ${24 * k}px`), place = useMotionTemplate`${view.x}px ${view.y}px`
  const kids = (id: string, out: Out) => line.links.some((k) => k.from === id && k.out === out)

  return (
    <motion.div className={`canvas ${cord ? 'cording' : ''}`} ref={root} style={{ backgroundSize: dots, backgroundPosition: place }} onClick={(e) => { if (!(e.target as Element).closest('[data-hold]')) onSelect(null) }}>
      <motion.div className="world" style={{ x: view.x, y: view.y, scale: view.k }}>
        <svg className="tracks" width="1" height="1" aria-hidden="true">
          {line.links.map((k) => {
            const a = at.get(k.from), b = at.get(k.to); if (!a || !b) return null
            const real = run?.run.stops[k.to]?.state ?? 'ahead', going = !!run?.moving.has(k.to)
            return <Track key={`${k.from}-${k.out}-${k.to}`} d={track(port(a, k.out, down), mouth(b, down), k.out, down)} state={run ? (going ? real : run.shown[k.to]!) : null} moving={going} onArrive={() => run?.arrive(k.to)} near={hot === k.to || (cord?.over === k.to && cord.ok)} />
          })}
          {cord && <path className={`cord ${cord.over ? (cord.ok ? 'ok' : 'no') : ''}`} d={track(port(at.get(cord.from)!, cord.out, down), cord.ok ? mouth(at.get(cord.over!)!, down) : cord.to, cord.out, down)} />}
        </svg>
        {line.links.map((k) => {
          const a = at.get(k.from), b = at.get(k.to); if (!a || !b) return null
          const o = port(a, k.out, down), m = mouth(b, down), corner = k.out === 'no', mid = corner ? (down ? { x: m.x, y: (o.y + m.y) / 2 + 14 } : { x: (o.x + m.x) / 2 + 26, y: m.y }) : { x: (o.x + m.x) / 2, y: (o.y + m.y) / 2 }
          return edit && !cord && <button key={`${k.from}-${k.to}`} type="button" data-hold className="between" style={{ left: mid.x, top: mid.y }} aria-label={`Add a step before ${line.steps.find((s) => s.id === k.to)?.name}`} onPointerEnter={() => setHot(k.to)} onPointerLeave={() => setHot(null)} onFocus={() => setHot(k.to)} onBlur={() => setHot(null)} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); edit.ask({ from: k.from, out: k.out, before: k.to, at: { x: r.right, y: r.bottom } }) }}><Plus size={15} strokeWidth={2.6} aria-hidden="true" /></button>
        })}
        <AnimatePresence initial={false}>
          {line.steps.map((s) => {
            const p = at.get(s.id)!, state = run?.shown[s.id], bad = faults[s.id], held = drag?.id === s.id, note = run?.notes[s.id]
            return (
              <motion.div key={s.id} className={`card ${selected === s.id ? 'on' : ''} ${state ?? ''} ${bad ? 'bad' : ''} ${held ? 'held' : ''} ${cord ? (cord.over === s.id ? (cord.ok ? 'take' : 'refuse') : '') : ''}`} data-hold data-step={s.id} role="button" tabIndex={0} aria-pressed={selected === s.id}
                aria-label={`${s.name}. ${about(s)}.${state ? ` ${STATE[state]}.` : ''}${bad ? ` ${bad}` : ''}`}
                style={{ left: p.x, top: p.y }} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.14 } }} transition={settle}
                onPointerDown={(e) => lift(e, s)} onClick={(e) => { if (!e.currentTarget.dataset.dragged) onSelect(s.id) }} onKeyDown={(e) => keys(e, s)}>
                <i className="tile"><KindIcon kind={s.kind} /></i>
                <div className="what"><b>{s.name}</b><span className={note ? 'note' : ''}>{note ?? about(s)}</span></div>
                {state && <Signal state={state} />}{!run && bad && <span className="flag" aria-hidden="true">!</span>}
                {outs(s.kind).map((o) => (WAY[o] || edit) && <span key={o} className={`way ${down === (o === 'no') ? 'side' : 'under'} ${kids(s.id, o) ? 'used' : ''}`}>
                  {WAY[o] && <em>{WAY[o]}</em>}
                  {edit && <button type="button" tabIndex={-1} aria-label={`Add a step after ${s.name}${WAY[o] ? `, ${WAY[o]!.toLowerCase()}` : ''}`} onPointerDown={(e) => pull(e, s, o)} onClick={(e) => e.stopPropagation()}><Plus size={13} strokeWidth={3} aria-hidden="true" /></button>}
                </span>)}
              </motion.div>
            )
          })}
        </AnimatePresence>
      </motion.div>
      <div className="zoom" data-hold><button type="button" aria-label="Closer" onClick={() => view.zoom(1.25)}><Plus size={18} aria-hidden="true" /></button><button type="button" aria-label="Further" onClick={() => view.zoom(0.8)}><Minus size={18} aria-hidden="true" /></button><button type="button" aria-label="Show the whole line" onClick={() => fit()}><Maximize2 size={16} aria-hidden="true" /></button></div>
    </motion.div>
  )
}
