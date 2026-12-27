import type { Answer, Data, Effect, Request } from './types.ts'

/** A courier and a warehouse to practise on. They can be broken on purpose, which real ones do by themselves. */
export type Mood = 'well' | 'down' | 'cuts'
export const isPractice = (url: string) => url.startsWith('practice://')
/** The same request gets the same answer, as a good service does. */
function code(key: string) { let h = 2166136261; for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return 'KC' + String(h % 900000 + 100000) }

export async function practice(r: Request, mood: Mood, now: number, about: { runId: string; line: string }, note: (e: Effect) => Promise<void>): Promise<Answer> {
  const where = r.url.slice('practice://'.length).replace(/\/$/, '')
  if (where === 'warehouse/low') return r.method === 'GET' ? { status: 200, body: { count: 2, items: 'Oat mug, Small bowl', worst: 'Oat mug' } } : { status: 405, body: { error: 'Only GET here' } }
  if (where !== 'courier/pickups') return { status: 404, body: { error: 'No such address' } }
  if (r.method !== 'POST') return { status: 405, body: { error: 'Only POST here' } }
  if (mood === 'down') return { status: 503, body: { error: 'Down for repairs' } }
  const sent = JSON.parse(r.body || '{}') as Data
  await note({ key: `${r.key}:courier`, app: 'courier', at: now, runId: about.runId, line: about.line, data: { tracking: code(r.key), ...sent } })
  if (mood === 'cuts') return { fail: 'lost', why: 'The connection dropped.' }
  return { status: 201, body: { tracking: code(r.key), pickup: 'Tomorrow, 9 to 11', price: 6.4 } }
}
