import type { Mood } from '../engine/practice.ts'
import type { Data, Effect, Line, Run } from '../engine/types.ts'

export interface State { lines: Line[]; runs: Run[]; effects: Effect[]; mood: Mood }
/** Where the lines live and run: in this browser for the demo, or on the server. The screens can't tell. */
export interface Yard {
  /** Whether webhooks and times work with the page closed. */
  server: boolean
  open(): Promise<State>
  watch(f: (s: State) => void): () => void
  save(l: Line): Promise<void>
  remove(id: string): Promise<void>
  start(lineId: string, data: Data): Promise<string>
  carryOn(runId: string, stepId: string, arrived: boolean): Promise<void>
  mood(m: Mood): Promise<void>
}
/** Somebody saved this line since you opened it. */
export class Stale extends Error {}
