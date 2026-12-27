import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { State, Yard } from '../yard/yard.ts'

const Ctx = createContext<{ yard: Yard; state: State } | null>(null)
export const useYard = () => useContext(Ctx)!
export function YardProvider({ yard, children }: { yard: Yard; children: ReactNode }) {
  const [state, set] = useState<State | null>(null), [lost, setLost] = useState(false)
  useEffect(() => { const off = yard.watch(set); yard.open().then(set, () => setLost(true)); return off }, [yard])
  if (lost) return <main className="page"><h1>Branchline isn’t answering</h1><p className="lead">The server didn’t reply. Check that it is running, then load this page again.</p></main>
  return state ? <Ctx value={{ yard, state }}>{children}</Ctx> : null
}
export function useNow(every: number | null) { const [now, set] = useState(Date.now()); useEffect(() => { if (every === null) return; const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t) }, [every]); return now }
export function useMedia(q: string) { const [on, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [q]); return on }
const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
export function useRoute() { const [r, set] = useState(read); useEffect(() => { const f = () => set(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, []); return r }
export const go = (to: string) => { location.hash = `#/${to}` }
