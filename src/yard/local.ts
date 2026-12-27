import { carryOn, depart, recover, slot, wakes, work } from '../engine/engine.ts'
import { startOf } from '../engine/kinds.ts'
import { isPractice, practice, type Mood } from '../engine/practice.ts'
import { history, makeLines } from '../engine/samples.ts'
import type { Answer, Data, Effect, Json, Line, Request, Run } from '../engine/types.ts'
import { Stale, type State, type Yard } from './yard.ts'

const KEY = 'branchline-1'
type Box = Pick<Storage, 'getItem' | 'setItem'>
/** Some private windows refuse storage. The demo then lasts as long as the page. */
export function storage(): Box { try { localStorage.setItem(KEY + '-try', '1'); localStorage.removeItem(KEY + '-try'); return localStorage } catch { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v) } } } }
interface Kept extends State { slots: Record<string, number> }

/** The whole platform in one browser. Every change is one write, so a run and what it did are saved together. */
export class LocalYard implements Yard {
  server = false
  private box: Box
  private clock: () => number
  private heard = new Set<(s: State) => void>()
  private busy = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private driving = false
  constructor(box: Box = storage(), clock = () => Date.now()) { this.box = box; this.clock = clock }

  private read(): Kept { try { const s = JSON.parse(this.box.getItem(KEY) ?? '') as Kept; if (Array.isArray(s.lines) && Array.isArray(s.runs) && Array.isArray(s.effects)) return { ...s, slots: s.slots ?? {}, mood: s.mood ?? 'well' } } catch { /* start again */ } return { lines: [], runs: [], effects: [], mood: 'well', slots: {} } }
  private write(f: (s: Kept) => void) { const s = this.read(); f(s); s.runs = s.runs.slice(0, 60); s.effects = s.effects.slice(0, 200); this.box.setItem(KEY, JSON.stringify(s)); this.tell(s) }
  private tell(s: State) { for (const f of this.heard) f(s) }

  async open() {
    if (!this.read().lines.length && !this.box.getItem(KEY)?.includes('"lines":[')) { const lines = makeLines(), h = await history(lines[0]!, this.clock()); this.write((s) => { if (!s.lines.length) Object.assign(s, { lines, runs: h.runs, effects: h.effects.sort((a, b) => b.at - a.at) }) }) }
    if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { this.tell(this.read()); this.drive() } })
    // One tab does the work. If it is closed, another takes over.
    const lead = () => { this.driving = true; for (const r of this.read().runs) if (r.state === 'running' && !this.busy.has(r.id)) this.keep(recover(r)); this.drive() }
    if (globalThis.navigator?.locks) void navigator.locks.request(KEY, () => { lead(); return new Promise(() => {}) }).catch(lead); else lead()
    return this.read()
  }
  watch(f: (s: State) => void) { this.heard.add(f); return () => { this.heard.delete(f) } }
  private keep(r: Run, e?: Effect) { this.write((s) => { const i = s.runs.findIndex((x) => x.id === r.id); if (i < 0) s.runs.unshift(r); else s.runs[i] = r; if (e && !s.effects.some((x) => x.key === e.key)) s.effects.unshift(e) }) }

  /** Moves everything that can move, and sets an alarm for the next thing that will. */
  private drive() {
    if (!this.driving) return
    const now = this.clock(), s = this.read()
    for (const l of s.lines) { const st = startOf(l); if (!l.on || st?.kind !== 'clock') continue; const at = slot(st, new Date(now)); if (at !== null && s.slots[l.id] !== undefined && at > s.slots[l.id]!) { this.write((x) => { x.slots[l.id] = at }); this.keep(depart(l, 'clock', { time: new Date(at).toISOString() }, now)) } else if (s.slots[l.id] === undefined) this.write((x) => { x.slots[l.id] = at ?? now }) }
    let next = 30_000
    for (const r of this.read().runs) {
      const w = wakes(r)
      if (this.busy.has(r.id)) continue
      if (r.state === 'running' || (r.state === 'held' && w !== null && w <= now)) { this.busy.add(r.id); void work(r, { now: this.clock, http: (q) => this.http(q, r), commit: async (x, e) => this.keep(x, e) }).catch(() => {}).finally(() => { this.busy.delete(r.id); this.drive() }) }
      else if (w !== null) next = Math.min(next, Math.max(20, w - now))
    }
    clearTimeout(this.timer); this.timer = setTimeout(() => this.drive(), next)
  }
  private async http(q: Request, r: Run): Promise<Answer> {
    if (isPractice(q.url)) { await new Promise((f) => setTimeout(f, 450)); return practice(q, this.read().mood, this.clock(), { runId: r.id, line: r.line.name }, async (e) => { this.write((s) => { if (!s.effects.some((x) => x.key === e.key)) s.effects.unshift(e) }) }) }
    let url: URL; try { url = new URL(q.url) } catch { return { fail: 'address', why: `“${q.url}” isn’t a web address.` } }
    if (!/^https?:$/.test(url.protocol)) return { fail: 'address', why: 'The address has to start with https://.' }
    try {
      const a = await fetch(url, { method: q.method, headers: { ...(q.body ? { 'Content-Type': 'application/json' } : {}), ...Object.fromEntries(q.headers) }, body: q.body, signal: AbortSignal.timeout(20_000), credentials: 'omit' }), t = await a.text()
      let body: Json = t.slice(0, 20_000); try { body = JSON.parse(t) as Json } catch { /* plain text */ }
      return { status: a.status, body }
    } catch { return { fail: 'lost', why: 'This browser couldn’t reach it. Many services only answer a server.' } }
  }

  async save(l: Line) { this.write((s) => { const i = s.lines.findIndex((x) => x.id === l.id), next = { ...l, version: l.version + 1 }; if (i >= 0 && s.lines[i]!.version !== l.version) throw new Stale(); if (i < 0) s.lines.push(next); else { if (s.lines[i]!.on !== l.on) delete s.slots[l.id]; s.lines[i] = next } }); this.drive() }
  async remove(id: string) { this.write((s) => { s.lines = s.lines.filter((l) => l.id !== id) }) }
  async start(lineId: string, data: Data) { const l = this.read().lines.find((x) => x.id === lineId); if (!l) throw new Error('gone'); const r = depart(l, 'hand', data, this.clock()); this.keep(r); this.drive(); return r.id }
  async carryOn(runId: string, stepId: string, arrived: boolean) { const s = this.read(), r = s.runs.find((x) => x.id === runId); if (!r || this.busy.has(runId)) return; this.keep(carryOn(r, stepId, s.lines.find((l) => l.id === r.lineId), arrived)); this.drive() }
  async mood(m: Mood) { this.write((s) => { s.mood = m }) }
}
