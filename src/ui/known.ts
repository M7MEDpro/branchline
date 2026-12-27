import { fill } from '../engine/fill.ts'
import { pairs } from '../engine/kinds.ts'
import type { Data, Json, Run, Step } from '../engine/types.ts'

/** What a step is known to hand on: from the last run that got through it, or else from its settings. */
export function known(s: Step, runs: Run[]): Data {
  const last = runs.find((r) => { const p = r.stops[s.id]; return p?.state === 'done' && Object.keys(p.output).length })?.stops[s.id]?.output
  if (s.kind === 'hook' || s.kind === 'hand') { try { const v = JSON.parse(s.set.sample ?? '') as Json; if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch { /* not finished typing */ } return last ?? {} }
  if (s.kind === 'set' || s.kind === 'sheet') return Object.fromEntries(pairs(s.set[s.kind === 'set' ? 'fields' : 'cells']).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), last?.[k.trim()] ?? fill(v, {}, true)]))
  if (last) return last
  if (s.kind === 'clock') return { time: new Date().toISOString() }
  if (s.kind === 'if') return { result: true }
  if (s.kind === 'email') return { to: 'nora@example.com', subject: 'Hello' }
  if (s.kind === 'http' && s.set.url?.startsWith('practice://courier')) return { tracking: 'KC482913', pickup: 'Tomorrow, 9 to 11', price: 6.4 }
  if (s.kind === 'http' && s.set.url?.startsWith('practice://warehouse')) return { count: 2, items: 'Oat mug, Small bowl', worst: 'Oat mug' }
  return {}
}
