import { useCallback, useState } from 'react'
import type { Run, StopState } from '../engine/types.ts'

/** The engine is done with most steps before you could see them. This keeps the true states and shows each one only when the carriage gets there. */
export function useJourney(r: Run | null) {
  const fresh = () => new Set(!r ? [] : r.line.steps.filter((s) => { const p = r.stops[s.id]; return p && p.state !== 'ahead' && (Date.now() - r.startedAt > 2500 || !r.line.links.some((k) => k.to === s.id)) }).map((s) => s.id))
  const [id, setId] = useState(r?.id), [there, setThere] = useState(fresh)
  if (r?.id !== id) { setId(r?.id); setThere(fresh()) }
  const arrive = useCallback((step: string) => setThere((s) => (s.has(step) ? s : new Set(s).add(step))), [])
  if (!r) return { shown: null, moving: new Set<string>(), arrive, over: true }
  const real = (s: string): StopState => r.stops[s]?.state ?? 'ahead'
  const shown: Record<string, StopState> = {}, moving = new Set<string>()
  for (const s of r.line.steps) {
    const k = r.line.links.find((x) => x.to === s.id)
    if (real(s.id) === 'ahead') shown[s.id] = 'ahead'
    else if (there.has(s.id)) shown[s.id] = real(s.id)
    else { shown[s.id] = 'ahead'; if (k && there.has(k.from) && real(k.from) === 'done') moving.add(s.id) }
  }
  return { shown, moving, arrive, over: r.line.steps.every((s) => shown[s.id] === real(s.id)) && r.state !== 'running' }
}
