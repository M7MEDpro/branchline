import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { StopState } from '../engine/types.ts'
import { calm, RAIL } from './motion.ts'

/** How far short of the next card a carriage stops when the signal is against it. */
const SHORT = 30
/** One piece of track. In a run it also carries the carriage: along to the signal, a stop if it is red or amber, and in when it turns green. */
export function Track({ d, state, moving, onArrive, near }: { d: string; state: StopState | null; moving: boolean; onArrive?: () => void; near?: boolean }) {
  const path = useRef<SVGPathElement>(null), [len, setLen] = useState(0)
  const p = useMotionValue(!moving && state !== null && state !== 'ahead' ? 1 : 0), arrive = useRef(onArrive); arrive.current = onArrive
  useLayoutEffect(() => { setLen(path.current?.getTotalLength() ?? 0) }, [d])
  const stop = len ? Math.max(0.3, (len - SHORT) / len) : 0.7, waiting = !moving && (state === 'running' || state === 'held' || state === 'stopped' || state === 'unsure')
  const settled = useRef(false)
  useEffect(() => {
    if (!len || state === null) return
    if (!moving && !settled.current) { settled.current = true; p.set(waiting ? stop : state === 'done' ? 1 : 0); return }
    settled.current = true
    // If the next step is already done there is nothing to stop for.
    const to = moving ? (state === 'done' ? 1 : stop) : waiting ? stop : state === 'done' ? 1 : 0
    if (calm() || to < p.get()) { p.set(to); if (moving) arrive.current?.(); return }
    if (Math.abs(p.get() - to) < 0.002) { if (moving) arrive.current?.(); return }
    const a = animate(p, to, { duration: moving ? Math.min(1.25, Math.max(0.62, len / 230)) : 0.42, ease: moving ? RAIL : [0.4, 0, 0.4, 1], onComplete: () => { if (moving) arrive.current?.() } })
    return () => a.stop()
  }, [moving, state === 'done', waiting, len, stop, p])
  // Written straight to the element: the carriage turns with the track under it.
  const car = useRef<SVGGElement>(null)
  useLayoutEffect(() => { const put = (v: number) => { const e = path.current; if (!e || !len || !car.current) return; const at = v * len, a = e.getPointAtLength(Math.max(0, at - 7)), b = e.getPointAtLength(Math.min(len, at + 7)), c = e.getPointAtLength(at); car.current.setAttribute('transform', `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)}) rotate(${((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI).toFixed(2)})`); car.current.style.opacity = v <= 0.001 || v >= 0.999 ? '0' : '1' }; put(p.get()); return p.on('change', put) }, [p, len, d])
  const lit = useTransform(p, (v) => (v > 0.001 ? 1 : 0)), run = state !== null
  return (
    <g className={`track ${run && state !== 'done' && !waiting && !moving ? 'dark' : ''} ${near ? 'near' : ''}`}>
      <path className="bed" d={d} ref={path} />
      {run && <motion.path className="lit" d={d} style={{ pathLength: p, opacity: lit }} />}
      <path className="sleepers" d={d} />
      {run && <g className={`carriage ${waiting ? state : ''}`} ref={car} style={{ opacity: 0 }}><rect x="-19" y="-12" width="38" height="24" rx="8" /><rect className="pane" x="-12" y="-5.500" width="10" height="11" rx="3" /><rect className="pane" x="2" y="-5.500" width="10" height="11" rx="3" /></g>}
    </g>
  )
}
