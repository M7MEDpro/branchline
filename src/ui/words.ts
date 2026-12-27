import { pieces } from '../engine/fill.ts'
import { pairs, SPECS } from '../engine/kinds.ts'
import type { Run, Step, StopState } from '../engine/types.ts'

export const plain = (s = '') => pieces(s).map((p) => (typeof p === 'string' ? p : label(p.path))).join('').replace(/\s+/g, ' ').trim()
/** order.shipping_address reads as "shipping address". */
export const label = (path: string) => path.split('.').filter((x) => !/^\d+$/.test(x)).pop()?.replace(/_/g, ' ') ?? path
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
/** The second line on a card: what this step will do, in a few words. */
export function about(s: Step): string {
  const v = s.set
  switch (s.kind) {
    case 'hook': return 'When data arrives'
    case 'hand': return 'When you press Run'
    case 'clock': return v.every === 'day' ? `Every day at ${v.time}` : v.every === 'week' ? `Weekdays at ${v.time}` : v.every === '60' ? 'Every hour' : `Every ${v.every} minutes`
    case 'http': return v.url ? `${v.method} ${plain(v.url).replace(/^\w+:\/\//, '')}` : 'No address yet'
    case 'email': return v.to ? `To ${plain(v.to)}` : 'To nobody yet'
    case 'sheet': return `${v.sheet || 'No sheet'}, ${count(pairs(v.cells).length, 'column')}`
    case 'slack': return v.channel ? `In ${plain(v.channel)}` : 'No channel yet'
    case 'if': return v.left ? plain(`${v.left} ${SPECS.find((x) => x.kind === 'if')!.fields[1]!.options!.find((o) => o[0] === v.op)?.[1]} ${v.op === 'some' || v.op === 'none' ? '' : v.right}`) : 'Nothing to test yet'
    case 'set': return count(pairs(v.fields).length, 'value')
    case 'wait': return `${v.many} ${Number(v.many) === 1 ? v.unit?.replace(/s$/, '') : v.unit}`
  }
}
export const STATE: Record<StopState, string> = { ahead: 'Not reached', running: 'On its way', held: 'Waiting', done: 'Done', stopped: 'Stopped', unsure: 'Not sure it arrived' }
export const BY: Record<Run['by'], string> = { hook: 'Data arrived', clock: 'On time', hand: 'You pressed Run' }
export function ago(at: number, now = Date.now()) {
  const m = Math.round((now - at) / 6e4)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const d = new Date(at), t = clock(at)
  if (new Date(now).toDateString() === d.toDateString()) return `today at ${t}`
  if (new Date(now - 864e5).toDateString() === d.toDateString()) return `yesterday at ${t}`
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} at ${t}`
}
export const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const span = (ms: number) => (ms < 950 ? `${Math.max(1, Math.round(ms))} ms` : ms < 6e4 ? `${(ms / 1000).toFixed(1)} s` : ms < 36e5 ? `${Math.round(ms / 6e4)} min` : `${Math.round(ms / 36e5)} h`)
/** Where a run is, as a sentence. */
export function where(r: Run) {
  const at = (...x: StopState[]) => r.line.steps.find((s) => x.includes(r.stops[s.id]?.state ?? 'ahead'))
  if (r.state === 'done') return 'Arrived'
  if (r.state === 'stopped') return `Stopped at ${at('stopped', 'unsure')?.name ?? 'a step'}`
  const s = at('held', 'running'); return s ? (r.state === 'held' ? `Waiting at ${s.name}` : `At ${s.name}`) : 'Leaving'
}
export { count }
