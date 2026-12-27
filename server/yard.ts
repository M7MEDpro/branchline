import { carryOn, depart, recover, slot, wakes, work } from '../src/engine/engine.ts'
import { startOf } from '../src/engine/kinds.ts'
import { isPractice, practice } from '../src/engine/practice.ts'
import { history, makeLines } from '../src/engine/samples.ts'
import type { Data, Line, Run } from '../src/engine/types.ts'
import { call } from './call.ts'
import type { Store } from './store.ts'

/** Runs the lines on the server: what arrives, what is due, and what was in the air when it was last switched off. */
export class Works {
  store: Store
  private busy = new Map<string, Promise<void>>()
  private alarms = new Map<string, NodeJS.Timeout>()
  private tick: NodeJS.Timeout | undefined
  changed: () => void = () => {}
  constructor(store: Store) { this.store = store }

  async open(samples = true) {
    if (samples && !(await this.store.state()).lines.length) { const lines = makeLines(), h = await history(lines[0]!, Date.now()); for (const l of lines) await this.store.save(l); for (const r of h.runs) await this.store.commit(r); for (const e of h.effects) await this.store.note(e) }
    for (const r of await this.store.unfinished()) { recover(r); await this.store.commit(r); this.go(r) }
    this.tick = setInterval(() => void this.times(), 15_000); await this.times()
    return this
  }
  async close() { clearInterval(this.tick); for (const a of this.alarms.values()) clearTimeout(a); this.alarms.clear(); await Promise.allSettled(this.busy.values()) }

  private go(r: Run) {
    clearTimeout(this.alarms.get(r.id)); this.alarms.delete(r.id)
    if (this.busy.has(r.id)) return
    const http = async (q: Parameters<typeof call>[0]) => { if (!isPractice(q.url)) return call(q); await new Promise((f) => setTimeout(f, 350)); return practice(q, await this.store.mood(), Date.now(), { runId: r.id, line: r.line.name }, async (e) => { await this.store.note(e) }) }
    const job = work(r, { now: Date.now, http, commit: async (x, e) => { await this.store.commit(x, e); this.changed() } })
      .then(() => { this.busy.delete(r.id); const at = wakes(r); if (r.state === 'held' && at !== null) this.alarm(r.id, at) })
      .catch((e: Error) => { this.busy.delete(r.id); console.error(`Run ${r.id} could not be saved: ${e.message}`); this.alarm(r.id, Date.now() + 10_000, true) })
    this.busy.set(r.id, job)
  }
  /** Timers stop working past 24 days, so a long wait is looked at again every day. */
  private alarm(id: string, at: number, mend = false) { this.alarms.set(id, setTimeout(async () => { if (Date.now() < at) return this.alarm(id, at, mend); const r = await this.store.run(id).catch(() => undefined); if (r) this.go(mend ? recover(r) : r) }, Math.min(Math.max(0, at - Date.now()), 864e5))) }
  private async times() {
    const now = new Date()
    for (const l of await this.store.clocks()) {
      const s = startOf(l); if (s?.kind !== 'clock') continue
      // Only what fell due in the last two minutes: a server that was off all night doesn't send yesterday's news.
      const at = slot(s, now); if (at === null || now.getTime() - at > 120_000) continue
      await this.start(l, 'clock', { time: new Date(at).toISOString() }, `clock:${at}`)
    }
  }
  async start(l: Line, by: Run['by'], data: Data, key: string | null = null) { const r = depart(l, by, data, Date.now()), got = await this.store.arrive(r, key); if (got.first) { this.changed(); this.go(r) } return got }
  async carryOn(id: string, step: string, arrived: boolean) {
    if (this.busy.has(id)) return false
    const r = await this.store.run(id); if (!r || !['stopped', 'unsure'].includes(r.stops[step]?.state ?? '')) return false
    carryOn(r, step, await this.store.line(r.lineId), arrived); await this.store.commit(r); this.changed(); this.go(r); return true
  }
  idle() { return Promise.allSettled(this.busy.values()) }
}
