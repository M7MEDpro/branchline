export type Kind = 'hook' | 'clock' | 'hand' | 'http' | 'email' | 'sheet' | 'slack' | 'if' | 'set' | 'wait'
export type Out = 'next' | 'yes' | 'no'
/** Settings are kept as text. A list of pairs (columns, fields, headers) is kept as JSON. */
export interface Step { id: string; kind: Kind; name: string; x: number; y: number; set: Record<string, string> }
export interface Link { from: string; out: Out; to: string }
/** One automation. It is a tree: a step can lead to many, and is reached from one. */
export interface Line { id: string; name: string; on: boolean; key: string; version: number; steps: Step[]; links: Link[] }

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json }
export type Data = { [k: string]: Json }
/** went: not started. unsure: it was sent, and nobody heard whether it arrived. */
export type StopState = 'ahead' | 'running' | 'held' | 'done' | 'stopped' | 'unsure'
export interface Stop { state: StopState; n: number; tries: number; until: number | null; input: Data; output: Data; status: number | null; error: string | null; at: number; ms: number }
export type RunState = 'running' | 'held' | 'done' | 'stopped'
/** A run keeps its own copy of the line, so an edit never changes one that has left. */
export interface Run { id: string; lineId: string; line: Line; by: 'hook' | 'clock' | 'hand'; data: Data; state: RunState; stops: Record<string, Stop>; startedAt: number; endedAt: number | null }

export type App = 'mail' | 'sheet' | 'slack' | 'courier'
/** Something that happened outside the line. The key is the run and the step, so the same one can't happen twice. */
export interface Effect { key: string; app: App; at: number; runId: string; line: string; data: Data }
export interface Request { method: string; url: string; headers: [string, string][]; body: string | null; key: string }
/** refused: nobody picked up, so nothing was sent. lost: it was sent, and then silence. */
export type Answer = { status: number; body: Json } | { fail: 'refused' | 'lost' | 'address'; why: string }

/** What a line needs from the place it runs in. */
export interface World {
  now(): number
  http(r: Request): Promise<Answer>
  /** Saves the run, and the effect with it, in one step. Both or neither. */
  commit(run: Run, effect?: Effect): Promise<void>
}
