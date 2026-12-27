import { useEffect, useRef, useState } from 'react'
import type { Spot } from './geometry.ts'
import { calm } from './motion.ts'

const LONG = 340, ease = (t: number) => 1 - (1 - t) ** 3.2
/** Cards slide to a new place, and the track between them has to go along. So both are drawn from the same moving spots. */
export function useGlide(to: Map<string, Spot>, instant: boolean): Map<string, Spot> {
  const shown = useRef(to), frame = useRef(0), [, draw] = useState(0), goal = [...to].map(([id, s]) => `${id}:${s.x},${s.y}`).join(' '), was = useRef(goal)
  if (instant || calm()) { shown.current = to; was.current = goal }
  useEffect(() => {
    if (was.current === goal) return
    was.current = goal
    const from = shown.current, start = performance.now()
    const step = (now: number) => { const k = ease(Math.min(1, Math.max(0, (now - start) / LONG))); shown.current = new Map([...to].map(([id, s]) => { const a = from.get(id) ?? s; return [id, k === 1 ? s : { x: a.x + (s.x - a.x) * k, y: a.y + (s.y - a.y) * k }] })); draw((n) => n + 1); if (k < 1) frame.current = requestAnimationFrame(step) }
    frame.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame.current)
  }, [goal])
  // A card that is new, or gone, doesn't wait for the next frame.
  return new Map([...to].map(([id, s]) => [id, shown.current.get(id) ?? s]))
}
