import { PGlite } from '@electric-sql/pglite'
import { wakes } from '../src/engine/engine.ts'
import type { Mood } from '../src/engine/practice.ts'
import type { Effect, Line, Run } from '../src/engine/types.ts'
import type { State } from '../src/yard/yard.ts'

const TABLES = `
create table if not exists lines (id text primary key, key text not null unique, running boolean not null, version int not null, body jsonb not null, made timestamptz not null default now());
create table if not exists runs (id text primary key, line_id text not null, state text not null check (state in ('running','held','done','stopped')), wakes_at bigint, started_at bigint not null, body jsonb not null);
create index if not exists runs_recent on runs (started_at desc);
-- One run and one step can do a thing once. This is the table that says so.
create table if not exists effects (key text primary key, app text not null, at bigint not null, run_id text not null, line text not null, data jsonb not null);
-- The same delivery twice is one run, and so is the same minute.
create table if not exists arrivals (line_id text not null, key text not null, run_id text not null, primary key (line_id, key));
create table if not exists settings (id int primary key check (id = 1), mood text not null);
insert into settings values (1, 'well') on conflict do nothing;
`
type Q = Pick<PGlite, 'query'>
export class Store {
  db: PGlite
  constructor(dir?: string) { this.db = new PGlite(dir) }
  async open() { await this.db.exec(TABLES); return this }
  close() { return this.db.close() }
  private async rows<T>(sql: string, args: unknown[] = [], q: Q = this.db): Promise<T[]> { return (await q.query<T>(sql, args)).rows }

  async state(): Promise<State> {
    const [lines, runs, effects, s] = await Promise.all([this.rows<{ body: Line }>('select body from lines order by made, id'), this.rows<{ body: Run }>('select body from runs order by started_at desc limit 60'), this.rows<Effect>('select key, app, at, run_id as "runId", line, data from effects order by at desc limit 200'), this.rows<{ mood: Mood }>('select mood from settings')])
    return { lines: lines.map((l) => l.body), runs: runs.map((r) => r.body), effects: effects.map((e) => ({ ...e, at: Number(e.at) })), mood: s[0]!.mood }
  }
  async line(id: string) { return (await this.rows<{ body: Line }>('select body from lines where id = $1', [id]))[0]?.body }
  async byKey(key: string) { return (await this.rows<{ body: Line }>('select body from lines where key = $1', [key]))[0]?.body }
  async clocks() { return (await this.rows<{ body: Line }>('select body from lines where running')).map((r) => r.body) }
  /** Saves over the version you had open, and no other. */
  async save(l: Line) {
    const next = { ...l, version: l.version + 1 }
    const made = await this.rows('insert into lines (id, key, running, version, body) values ($1, $2, $3, $4, $5) on conflict (id) do update set running = excluded.running, version = excluded.version, body = excluded.body where lines.version = $6 returning id', [l.id, l.key, l.on, next.version, next, l.version])
    return made.length ? next : null
  }
  async remove(id: string) { await this.rows('delete from lines where id = $1', [id]) }
  async run(id: string) { return (await this.rows<{ body: Run }>('select body from runs where id = $1', [id]))[0]?.body }
  async unfinished() { return (await this.rows<{ body: Run }>("select body from runs where state in ('running', 'held')")).map((r) => r.body) }
  /** The run and what it did, together or not at all. */
  async commit(r: Run, e?: Effect) { await this.db.transaction(async (t) => { await this.put(r, t); if (e) await this.note(e, t) }) }
  private put(r: Run, q: Q) { return this.rows('insert into runs (id, line_id, state, wakes_at, started_at, body) values ($1, $2, $3, $4, $5, $6) on conflict (id) do update set state = excluded.state, wakes_at = excluded.wakes_at, body = excluded.body', [r.id, r.lineId, r.state, wakes(r), r.startedAt, r], q) }
  note(e: Effect, q: Q = this.db) { return this.rows('insert into effects (key, app, at, run_id, line, data) values ($1, $2, $3, $4, $5, $6) on conflict (key) do nothing', [e.key, e.app, e.at, e.runId, e.line, e.data], q) }
  /** Starts a run, unless this very delivery has already started one. Gives back the run that counts. */
  async arrive(r: Run, key: string | null): Promise<{ id: string; first: boolean }> {
    return this.db.transaction(async (t) => {
      if (key) { const got = await this.rows('insert into arrivals values ($1, $2, $3) on conflict do nothing returning run_id', [r.lineId, key, r.id], t); if (!got.length) return { id: (await this.rows<{ run_id: string }>('select run_id from arrivals where line_id = $1 and key = $2', [r.lineId, key], t))[0]!.run_id, first: false } }
      await this.put(r, t); return { id: r.id, first: true }
    })
  }
  async mood(m?: Mood) { if (m) await this.rows('update settings set mood = $1', [m]); return (await this.rows<{ mood: Mood }>('select mood from settings'))[0]!.mood }
}
