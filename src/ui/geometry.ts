import { COL, H, ROW, tidy, W } from '../engine/kinds.ts'
import type { Line, Link, Step } from '../engine/types.ts'

export interface Spot { x: number; y: number }
/** On a wide screen a line runs left to right, where its cards were put. On a phone it runs downwards. */
export function spots(l: Line, down: boolean): Map<string, Spot> {
  if (!down) return new Map(l.steps.map((s) => [s.id, { x: s.x, y: s.y }]))
  return new Map(tidy(l).steps.map((s) => [s.id, { x: (s.y / ROW) * (W + 26), y: (s.x / COL) * (H + 64) }]))
}
export const port = (s: Spot, out: Link['out'], down: boolean): Spot => (down === (out === 'no') ? { x: s.x + W, y: s.y + H / 2 } : { x: s.x + W / 2, y: s.y + H })
export const mouth = (s: Spot, down: boolean): Spot => (down ? { x: s.x + W / 2, y: s.y } : { x: s.x, y: s.y + H / 2 })
/** The track from a way out to a way in. A siding leaves from the other edge and turns once. */
export function track(a: Spot, b: Spot, out: Link['out'], down: boolean): string {
  const across = down === (out === 'no'), dx = b.x - a.x, dy = b.y - a.y, R = 26
  if (!down && out === 'no' && dx > R && dy > R) return `M${a.x} ${a.y}V${b.y - R}Q${a.x} ${b.y} ${a.x + R} ${b.y}H${b.x}`
  if (down && out === 'no' && dx > R && dy > R) return `M${a.x} ${a.y}H${b.x - R}Q${b.x} ${a.y} ${b.x} ${a.y + R}V${b.y}`
  if ((across && !down && dy === 0 && dx > 0) || (!across && down && dx === 0 && dy > 0)) return `M${a.x} ${a.y}L${b.x} ${b.y}`
  const reach = (d: number) => Math.max(44, Math.abs(d) / 2), c1 = across ? `${a.x + reach(dx)} ${a.y}` : `${a.x} ${a.y + reach(dy)}`, c2 = down ? `${b.x} ${b.y - reach(dy)}` : `${b.x - reach(dx)} ${b.y}`
  return `M${a.x} ${a.y}C${c1} ${c2} ${b.x} ${b.y}`
}
export function box(m: Map<string, Spot>) { const p = [...m.values()]; if (!p.length) return { x: 0, y: 0, w: W, h: H }; const x = Math.min(...p.map((s) => s.x)), y = Math.min(...p.map((s) => s.y)); return { x, y, w: Math.max(...p.map((s) => s.x)) + W - x, h: Math.max(...p.map((s) => s.y)) + H - y } }
/** The nearest card that way, for the arrow keys. */
export function toward(m: Map<string, Spot>, from: string, key: string): string | null {
  const a = m.get(from); if (!a) return null
  const [ux, uy] = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[key] ?? [0, 0]
  let best: string | null = null, least = Infinity
  for (const [id, b] of m) { const along = (b.x - a.x) * ux + (b.y - a.y) * uy, off = Math.abs((b.x - a.x) * uy) + Math.abs((b.y - a.y) * ux); if (id !== from && along > 8 && along + off * 2 < least) { least = along + off * 2; best = id } }
  return best
}
/** A free place for a new card after this one. */
export function room(l: Line, from: Step, out: Link['out']): Spot { const p = { x: from.x + COL, y: from.y + (out === 'no' ? ROW : 0) }; while (l.steps.some((s) => Math.abs(s.x - p.x) < W && Math.abs(s.y - p.y) < H + 10)) p.y += ROW; return p }
