import { fill, Missing, test } from './fill.ts'
import { before, isStart, newId, outs, pairs, spec, startOf, stepOf, UNIT } from './kinds.ts'
import type { Answer, App, Data, Effect, Json, Line, Run, Step, Stop, World } from './types.ts'

export const TRIES = 3
/** How long to leave a service alone after it has failed once, then twice. */
export const PAUSE = [2000, 6000]
const ahead = (): Stop => ({ state: 'ahead', n: 0, tries: 0, until: null, input: {}, output: {}, status: null, error: null, at: 0, ms: 0 })
const asData = (v: Json): Data => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : { value: v })

export function depart(line: Line, by: Run['by'], data: Data, now: number, id = newId(16)): Run {
  const start = startOf(line)
  if (!start) throw new Error('This line has no start.')
  const stops = Object.fromEntries(line.steps.map((s) => [s.id, ahead()]))
  stops[start.id] = { ...ahead(), state: 'done', n: 1, tries: 1, output: data, at: now }
  return { id, lineId: line.id, line: structuredClone(line), by, data, state: 'running', stops, startedAt: now, endedAt: null }
}
const stopOf = (r: Run, id: string) => (r.stops[id] ??= ahead())
/** Whether the way into a step has been taken. */
function reached(r: Run, id: string): boolean {
  const k = r.line.links.find((x) => x.to === id); if (!k) return false
  const p = stopOf(r, k.from); if (p.state !== 'done') return false
  return stepOf(r.line, k.from)?.kind !== 'if' || (p.output.result === true ? 'yes' : 'no') === k.out
}
const due = (r: Run, now: number) => r.line.steps.find((s) => { const p = stopOf(r, s.id); return (p.state === 'ahead' && reached(r, s.id)) || (p.state === 'held' && p.until !== null && p.until <= now) })
export const wakes = (r: Run): number | null => { const u = Object.values(r.stops).filter((s) => s.state === 'held' && s.until !== null).map((s) => s.until!); return u.length ? Math.min(...u) : null }
export const nextN = (r: Run) => Math.max(0, ...Object.values(r.stops).map((s) => s.n)) + 1
function settle(r: Run, now: number) {
  const all = Object.values(r.stops), has = (...x: Stop['state'][]) => all.some((s) => x.includes(s.state))
  r.state = has('running') || due(r, -1) ? 'running' : has('held') ? 'held' : has('stopped', 'unsure') ? 'stopped' : 'done'
  r.endedAt = r.state === 'done' || r.state === 'stopped' ? now : null
}

/** Takes a run as far as it can go now: to the end, to a wait, or to a step that failed. Branches carry on past each other's trouble. */
export async function work(r: Run, w: World): Promise<Run> {
  for (let guard = 0; guard < 500; guard++) {
    const s = due(r, w.now()); if (!s) break
    await one(r, s, w)
  }
  settle(r, w.now()); await w.commit(r)
  return r
}

/** The store itself failed. That is not the step's fault, so the step isn't blamed for it: the run is picked up again from what was saved. */
export class Unsaved extends Error {}

async function one(r: Run, s: Step, place: World) {
  const w: World = { ...place, commit: async (x, e) => { try { await place.commit(x, e) } catch (why) { throw new Unsaved(why instanceof Error ? why.message : 'not saved') } } }
  const p = stopOf(r, s.id), began = w.now()
  if (!p.n) p.n = nextN(r)
  p.at ||= began
  const had = Object.fromEntries(before(r.line, s.id).map((b) => [b.id, stopOf(r, b.id).output]))
  const done = async (output: Data, effect?: { app: App; data: Data }) => {
    Object.assign(p, { state: 'done', output, error: null, until: null, ms: w.now() - p.at }); p.tries ||= 1
    const e: Effect | undefined = effect && { key: `${r.id}:${s.id}`, app: effect.app, at: w.now(), runId: r.id, line: r.line.name, data: effect.data }
    settle(r, w.now()); await w.commit(r, e)
  }
  const halt = async (error: string, state: 'stopped' | 'unsure' = 'stopped') => { Object.assign(p, { state, error, until: null, ms: w.now() - p.at }); settle(r, w.now()); await w.commit(r) }
  const put = (key: string, soft = false) => fill(s.set[key] ?? '', had, soft), str = (key: string) => String(put(key)).trim()
  const table = (key: string) => Object.fromEntries(pairs(s.set[key]).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), fill(v, had, true)]))
  try {
    if (s.kind === 'wait') {
      if (p.state === 'held') return await done({ waited: `${s.set.many} ${s.set.unit}` })
      const many = Number(str('many')); if (!(many > 0)) return await halt('How long should it wait? Write a number above zero.')
      Object.assign(p, { state: 'held', until: began + many * (UNIT[s.set.unit ?? ''] ?? 6e4) }); settle(r, began); return await w.commit(r)
    }
    if (s.kind === 'if') { const left = String(put('left', true)), right = String(put('right', true)); p.input = { left, right }; return await done({ result: test(left, s.set.op ?? 'is', right) }) }
    if (s.kind === 'set') { const v = table('fields'); p.input = v; return await done(v) }
    if (s.kind === 'email') {
      const to = str('to'), subject = str('subject'), body = str('text'); p.input = { to, subject, text: body }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return await halt(to ? `“${to}” isn’t an email address.` : 'Who is it for? The address is empty.')
      return await done({ to, subject }, { app: 'mail', data: { to, subject, text: body } })
    }
    if (s.kind === 'sheet') {
      const sheet = str('sheet'), cells = table('cells'); p.input = { sheet, ...cells }
      if (!sheet) return await halt('Which sheet? The name is empty.')
      if (!Object.keys(cells).length) return await halt('There is nothing to write. Add a column.')
      return await done(cells, { app: 'sheet', data: { sheet, cells } })
    }
    if (s.kind === 'slack') { const channel = str('channel'), body = str('text'); p.input = { channel, text: body }; if (!channel || !body) return await halt(channel ? 'The message is empty.' : 'Which channel? The name is empty.'); return await done({ channel }, { app: 'slack', data: { channel, text: body } }) }
    if (s.kind === 'http') return await call()
    await halt('A line can’t start twice.')
  } catch (e) {
    if (e instanceof Unsaved) throw e
    if (e instanceof Missing) { const from = stepOf(r.line, e.need.step); return await halt(from ? `“${from.name}” gave no ${e.need.path.split('.').pop()!.replace(/_/g, ' ')}, and this step needs it.` : 'This step uses data from a step that isn’t before it any more.') }
    await halt(e instanceof Error ? e.message : 'Something went wrong here.')
  }

  async function call() {
    const method = s.set.method || 'GET', url = str('url'), sends = method !== 'GET' && method !== 'DELETE', body = sends ? table('body') : null, headers = pairs(s.set.headers).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), String(fill(v, had))] as [string, string])
    p.input = { method, url, ...(body ? { body } : {}) }
    if (!url) return halt('Which address? It is empty.')
    // Written down before it is sent. If we die now, the next start knows this one may have arrived.
    p.state = 'running'; p.tries++; p.until = null; settle(r, w.now()); await w.commit(r)
    const a: Answer = await w.http({ method, url, headers, body: body ? JSON.stringify(body) : null, key: `${r.id}:${s.id}` })
    if ('fail' in a) {
      if (a.fail === 'address') return halt(a.why)
      if (a.fail === 'lost' && method !== 'GET') return halt('It was sent, and then the connection dropped. It may have arrived.', 'unsure')
      return again(a.why)
    }
    p.status = a.status
    if (a.status >= 200 && a.status < 300) return done(asData(a.body))
    p.output = asData(a.body)
    if (a.status === 429 || a.status >= 500) return again(a.status === 429 ? 'The service said it is too busy (429).' : `The service said something broke on its side (${a.status}).`)
    return halt(a.status === 404 ? 'There is nothing at that address (404).' : a.status === 401 || a.status === 403 ? `The service wouldn’t let us in (${a.status}).` : `The service turned it down (${a.status}).`)
  }
  async function again(why: string) {
    if (p.tries >= TRIES) return halt(`${why} We tried ${TRIES} times.`)
    Object.assign(p, { state: 'held', until: w.now() + PAUSE[p.tries - 1]!, error: why }); settle(r, w.now()); await w.commit(r)
  }
}

/** Goes on from a step that failed. Everything before it stays done and is not done again.
    If the line has been mended since, the rest of the run uses it, as long as the steps already done are still in it. */
export function carryOn(r: Run, id: string, line: Line | undefined, arrived = false): Run {
  const p = r.stops[id]; if (!p || (p.state !== 'stopped' && p.state !== 'unsure')) return r
  const been = Object.entries(r.stops).filter(([, s]) => s.state !== 'ahead').map(([k]) => k)
  const way = (l: Line, x: string) => { const k = l.links.find((y) => y.to === x); return k ? `${k.from}/${k.out}` : '' }
  if (line && been.every((x) => stepOf(line, x) && way(line, x) === way(r.line, x))) { r.line = structuredClone(line); r.stops = Object.fromEntries(line.steps.map((s) => [s.id, r.stops[s.id] ?? ahead()])) }
  const s = r.stops[id]!
  if (arrived) Object.assign(s, { state: 'done', error: null, until: null }); else Object.assign(s, { state: 'ahead', tries: 0, at: 0, ms: 0, until: null, error: null, status: null })
  r.state = 'running'; r.endedAt = null
  return r
}
/** After the power went: a call that was in the air. Fetching is safe to repeat. Sending is not. */
export function recover(r: Run): Run {
  for (const [id, p] of Object.entries(r.stops)) if (p.state === 'running') {
    if ((stepOf(r.line, id)?.set.method ?? 'GET') === 'GET') Object.assign(p, { state: 'ahead', tries: Math.max(0, p.tries - 1) })
    else Object.assign(p, { state: 'unsure', error: 'Branchline was switched off while this was being sent. It may have arrived.' })
  }
  return r
}

/** What stands in the way of switching a line on. */
export function faults(l: Line): Record<string, string> {
  const out: Record<string, string> = {}
  for (const s of l.steps) {
    if (isStart(s.kind)) { const j = s.set.sample; if (j !== undefined) try { const v: unknown = JSON.parse(j); if (v === null || typeof v !== 'object' || Array.isArray(v)) throw 0 } catch { out[s.id] = 'The data to try isn’t valid JSON.' } continue }
    if (!l.links.some((k) => k.to === s.id)) { out[s.id] = 'Nothing leads here.'; continue }
    const must: Partial<Record<Step['kind'], [string, string][]>> = { http: [['url', 'Needs an address.']], email: [['to', 'Needs someone to send to.'], ['subject', 'Needs a subject.'], ['text', 'Needs a message.']], slack: [['channel', 'Needs a channel.'], ['text', 'Needs a message.']], sheet: [['sheet', 'Needs a sheet.'], ['cells', 'Needs a column.']], if: [['left', 'Needs something to test.']], set: [['fields', 'Needs a value.']] }
    for (const [k, why] of must[s.kind] ?? []) if (!out[s.id] && !(s.set[k] ?? '').trim().replace(/^\[\]$/, '')) out[s.id] = why
    const known = new Set(before(l, s.id).map((b) => b.id))
    if (!out[s.id] && Object.values(s.set).some((v) => [...v.matchAll(/\{\{\s*([a-z0-9_]+)\./gi)].some((m) => !known.has(m[1]!)))) out[s.id] = 'Uses data from a step that isn’t before it.'
  }
  return out
}
/** The moment a clock line last fell due, or null. */
export function slot(s: Step, now: Date): number | null {
  const every = s.set.every ?? 'day'
  if (every !== 'day' && every !== 'week') { const n = Number(every) * 6e4; return Math.floor(now.getTime() / n) * n }
  const [h, m] = (s.set.time || '08:00').split(':').map(Number), d = new Date(now); d.setHours(h ?? 8, m ?? 0, 0, 0)
  if (d > now) return null
  return every === 'week' && (d.getDay() === 0 || d.getDay() === 6) ? null : d.getTime()
}
export const waysOn = (s: Step) => outs(s.kind)
export const titleOf = (s: Step) => s.name || spec(s.kind).title
