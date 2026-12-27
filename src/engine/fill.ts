import type { Data, Json } from './types.ts'

export interface Need { step: string; path: string }
const HOLE = /\{\{\s*([a-z0-9_]+)\.([^{}]+?)\s*\}\}/gi
export const holes = (text: string): Need[] => [...text.matchAll(HOLE)].map((m) => ({ step: m[1]!, path: m[2]! }))
export const hole = (step: string, path: string) => `{{${step}.${path}}}`
export type Piece = string | Need
export function pieces(text: string): Piece[] { const out: Piece[] = []; let i = 0; for (const m of text.matchAll(HOLE)) { if (m.index > i) out.push(text.slice(i, m.index)); out.push({ step: m[1]!, path: m[2]! }); i = m.index + m[0].length } if (i < text.length) out.push(text.slice(i)); return out }

export function dig(data: Json | undefined, path: string): Json | undefined {
  let v: Json | undefined = data
  for (const k of path.split('.')) { if (v === null || typeof v !== 'object') return undefined; v = Array.isArray(v) ? v[Number(k)] : Object.hasOwn(v, k) ? v[k] : undefined }
  return v
}
export const text = (v: Json | undefined): string => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
export class Missing extends Error { need: Need; constructor(need: Need) { super(`${need.step}.${need.path}`); this.need = need } }

/** Puts the data into the text. A value that isn't there stops the step: nobody should get an email that says "Hello undefined". */
export function fill(t: string, had: Record<string, Data>, soft = false): Json {
  const p = pieces(t), get = (n: Need) => { const v = dig(had[n.step], n.path); if ((v === undefined || v === null || v === '') && !soft) throw new Missing(n); return v }
  // On its own, a value keeps its type: 120 stays a number.
  if (p.length === 1 && typeof p[0] === 'object') return get(p[0]) ?? ''
  return p.map((x) => (typeof x === 'string' ? x : text(get(x)))).join('')
}
/** Every value in some data, as a path and an example, for the picker. */
export function leaves(data: Json, at = '', out: [string, string][] = []): [string, string][] {
  if (data !== null && typeof data === 'object') { for (const [k, v] of Object.entries(data)) if (out.length < 60) leaves(v, at ? `${at}.${k}` : k, out) } else if (at) out.push([at, text(data)])
  return out
}
const number = (s: string) => { const t = s.replace(/[\s,£$€]/g, ''); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null }
export function test(left: string, op: string, right: string): boolean {
  const a = number(left), b = number(right), same = a !== null && b !== null ? a === b : left.trim().toLowerCase() === right.trim().toLowerCase()
  if (op === 'is') return same
  if (op === 'not') return !same
  if (op === 'over' || op === 'under') { if (a === null || b === null) throw new Error(`“${(a === null ? left : right) || 'nothing'}” isn’t a number, so it can’t be more or less than anything.`); return op === 'over' ? a > b : a < b }
  if (op === 'has') return left.toLowerCase().includes(right.toLowerCase())
  return op === 'some' ? left.trim() !== '' : left.trim() === ''
}
