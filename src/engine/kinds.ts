import type { Kind, Line, Out, Step } from './types.ts'

export interface Field { key: string; label: string; type: 'text' | 'long' | 'pairs' | 'pick' | 'json' | 'time'; options?: [string, string][]; hint?: string; names?: string; show?: (s: Record<string, string>) => boolean }
export interface Spec { kind: Kind; group: 'start' | 'do' | 'steer'; title: string; about: string; name: string; fields: Field[]; set: Record<string, string> }

const OPS: [string, string][] = [['is', 'is'], ['not', 'is not'], ['over', 'is more than'], ['under', 'is less than'], ['has', 'contains'], ['some', 'has something in it'], ['none', 'is empty']]
export const SPECS: Spec[] = [
  { kind: 'hook', group: 'start', title: 'A webhook', about: 'Another app sends data to an address', name: 'New data', set: { sample: '{\n  "name": "Nora Whitfield",\n  "email": "nora@example.com"\n}' }, fields: [{ key: 'sample', label: 'Data to try it with', type: 'json', hint: 'JSON, the way the other app sends it.' }] },
  { kind: 'clock', group: 'start', title: 'A time', about: 'Every few minutes, every hour or every day', name: 'Every day', set: { every: 'day', time: '08:00' }, fields: [{ key: 'every', label: 'Runs', type: 'pick', options: [['5', 'Every 5 minutes'], ['15', 'Every 15 minutes'], ['60', 'Every hour'], ['day', 'Every day'], ['week', 'Monday to Friday']] }, { key: 'time', label: 'At', type: 'time', show: (s) => s.every === 'day' || s.every === 'week' }] },
  { kind: 'hand', group: 'start', title: 'You press Run', about: 'Nothing starts it but you', name: 'By hand', set: { sample: '{\n  "note": "Started by hand"\n}' }, fields: [{ key: 'sample', label: 'Data to start with', type: 'json' }] },
  { kind: 'http', group: 'do', title: 'Call a web address', about: 'Send data to any service, or fetch some', name: 'Call a service', set: { method: 'POST', url: '', body: '[]', headers: '[]' }, fields: [{ key: 'method', label: 'Method', type: 'pick', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => [m, m]) }, { key: 'url', label: 'Address', type: 'text', hint: 'https://, or practice://courier/pickups to try the practice courier.' }, { key: 'body', label: 'What to send', type: 'pairs', names: 'Field', show: (s) => s.method !== 'GET' && s.method !== 'DELETE' }, { key: 'headers', label: 'Headers', type: 'pairs', names: 'Header' }] },
  { kind: 'email', group: 'do', title: 'Send an email', about: 'Goes to the trial outbox', name: 'Send an email', set: { to: '', subject: '', text: '' }, fields: [{ key: 'to', label: 'To', type: 'text' }, { key: 'subject', label: 'Subject', type: 'text' }, { key: 'text', label: 'Message', type: 'long' }] },
  { kind: 'sheet', group: 'do', title: 'Add a row to a sheet', about: 'Goes to the trial sheet', name: 'Add a row', set: { sheet: 'Orders', cells: '[]' }, fields: [{ key: 'sheet', label: 'Sheet', type: 'text' }, { key: 'cells', label: 'Columns', type: 'pairs', names: 'Column' }] },
  { kind: 'slack', group: 'do', title: 'Post to Slack', about: 'Goes to the trial channel', name: 'Tell the team', set: { channel: '#orders', text: '' }, fields: [{ key: 'channel', label: 'Channel', type: 'text' }, { key: 'text', label: 'Message', type: 'long' }] },
  { kind: 'if', group: 'steer', title: 'Only if', about: 'Two ways on: yes and no', name: 'Only if', set: { left: '', op: 'over', right: '' }, fields: [{ key: 'left', label: 'This', type: 'text' }, { key: 'op', label: 'Test', type: 'pick', options: OPS }, { key: 'right', label: 'This', type: 'text', show: (s) => s.op !== 'some' && s.op !== 'none' }] },
  { kind: 'set', group: 'steer', title: 'Prepare data', about: 'Name values to use further on', name: 'Prepare data', set: { fields: '[]' }, fields: [{ key: 'fields', label: 'Values', type: 'pairs', names: 'Name' }] },
  { kind: 'wait', group: 'steer', title: 'Wait', about: 'Seconds, minutes, hours or days', name: 'Wait', set: { many: '1', unit: 'hours' }, fields: [{ key: 'many', label: 'For', type: 'text' }, { key: 'unit', label: 'Unit', type: 'pick', options: [['seconds', 'seconds'], ['minutes', 'minutes'], ['hours', 'hours'], ['days', 'days']] }] },
]
export const spec = (k: Kind) => SPECS.find((s) => s.kind === k)!
export const isStart = (k: Kind) => spec(k).group === 'start'
export const outs = (k: Kind): Out[] => (k === 'if' ? ['yes', 'no'] : ['next'])
export const UNIT: Record<string, number> = { seconds: 1e3, minutes: 6e4, hours: 36e5, days: 864e5 }

export const pairs = (s: string | undefined): [string, string][] => { try { const v: unknown = JSON.parse(s || '[]'); return Array.isArray(v) ? v.filter((p): p is [string, string] => Array.isArray(p) && p.length === 2).map(([a, b]) => [String(a), String(b)]) : [] } catch { return [] } }
export const newId = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
/** A step's id is used inside other steps' text, so it reads like its name. */
export function idFor(name: string, line: Line) { const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'step'; let id = base, n = 2; while (line.steps.some((s) => s.id === id)) id = `${base}_${n++}`; return id }

export const startOf = (l: Line) => l.steps.find((s) => isStart(s.kind))
export const stepOf = (l: Line, id: string) => l.steps.find((s) => s.id === id)
export const into = (l: Line, id: string) => l.links.find((k) => k.to === id)
/** The steps before this one, nearest last. */
export function before(l: Line, id: string): Step[] { const path: Step[] = [], seen = new Set([id]); let k = into(l, id); while (k && !seen.has(k.from)) { seen.add(k.from); const s = stepOf(l, k.from); if (s) path.unshift(s); k = into(l, k.from) } return path }
export const after = (l: Line, id: string): string[] => l.links.filter((k) => k.from === id).flatMap((k) => [k.to, ...after(l, k.to)])
/** A link is refused if it would lead into a start, or round in a circle. A second way into a step replaces the first. */
export function connect(l: Line, from: string, out: Out, to: string): Line | null {
  const s = stepOf(l, to), f = stepOf(l, from)
  if (!s || !f || from === to || isStart(s.kind) || after(l, to).includes(from) || !outs(f.kind).includes(out)) return null
  return { ...l, links: [...l.links.filter((k) => k.to !== to), { from, out, to }] }
}
/** Taking out a step joins what was before it to what came after. */
export function without(l: Line, id: string): Line {
  const k = into(l, id), kids = l.links.filter((x) => x.from === id)
  return { ...l, steps: l.steps.filter((s) => s.id !== id), links: [...l.links.filter((x) => x.from !== id && x.to !== id), ...(k ? kids.map((x) => ({ from: k.from, out: k.out, to: x.to })) : [])] }
}
export const W = 176, H = 116, COL = 256, ROW = 172
/** Left to right, with each branch on its own row and a parent level with its first way on. */
export function tidy(l: Line): Line {
  const at = new Map<string, [number, number]>(); let row = 0
  const place = (id: string, col: number): void => {
    if (at.has(id)) return
    at.set(id, [col, row])
    const s = stepOf(l, id); if (!s) return
    const kids = outs(s.kind).flatMap((o) => l.links.filter((k) => k.from === id && k.out === o))
    kids.forEach((k, i) => { if (i || k.out === 'no') row++; place(k.to, col + 1) })
  }
  const first = startOf(l); if (first) place(first.id, 0)
  for (const s of l.steps) if (!at.has(s.id) && !into(l, s.id)) { row++; place(s.id, 1) }
  return { ...l, steps: l.steps.map((s) => { const p = at.get(s.id) ?? [0, 0]; return { ...s, x: p[0] * COL, y: p[1] * ROW } }) }
}
