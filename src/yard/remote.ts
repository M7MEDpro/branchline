import type { Mood } from '../engine/practice.ts'
import type { Data, Line } from '../engine/types.ts'
import { Stale, type State, type Yard } from './yard.ts'

/** Talks to the server in this repo, and listens for what changes there. */
export class RemoteYard implements Yard {
  server = true
  private heard = new Set<(s: State) => void>()
  private async ask<T>(method: string, path: string, body?: object): Promise<T> {
    const a = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    if (a.status === 409) throw new Stale()
    if (!a.ok) throw new Error(`${a.status}`)
    return (await a.json()) as T
  }
  async open() {
    const s = await this.ask<State>('GET', '/state')
    let again = false, asking = false
    const fresh = async () => { if (asking) { again = true; return } asking = true; do { again = false; try { const n = await this.ask<State>('GET', '/state'); for (const f of this.heard) f(n) } catch { /* the stream reconnects by itself */ } } while (again); asking = false }
    const es = new EventSource('/api/events'); es.onmessage = () => void fresh(); es.onopen = () => void fresh()
    return s
  }
  watch(f: (s: State) => void) { this.heard.add(f); return () => { this.heard.delete(f) } }
  async save(l: Line) { await this.ask('PUT', `/lines/${l.id}`, l) }
  async remove(id: string) { await this.ask('DELETE', `/lines/${id}`) }
  async start(lineId: string, data: Data) { return (await this.ask<{ run: string }>('POST', `/lines/${lineId}/runs`, data)).run }
  async carryOn(runId: string, stepId: string, arrived: boolean) { await this.ask('POST', `/runs/${runId}/carry-on`, { step: stepId, arrived }) }
  async mood(m: Mood) { await this.ask('PUT', '/courier', { mood: m }) }
}
