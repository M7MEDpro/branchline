import { expect, test } from 'vitest'
import { carryOn, depart, faults, recover, slot, wakes, work } from './engine.ts'
import { fill, leaves, pieces, test as check } from './fill.ts'
import { after, connect, idFor, tidy, without } from './kinds.ts'
import { practice, type Mood } from './practice.ts'
import { history, makeLines, ORDER } from './samples.ts'
import type { Answer, Effect, Line, Request, Run, World } from './types.ts'

const [orders, enquiries] = makeLines() as [Line, Line]
function world(o: { mood?: Mood; http?: (r: Request) => Answer | Promise<Answer> } = {}) {
  const x = { t: 1_000_000, mood: o.mood ?? ('well' as Mood), saved: [] as Run[], sent: [] as Request[], effects: new Map<string, Effect>() }
  const note = async (e: Effect) => { if (!x.effects.has(e.key)) x.effects.set(e.key, e) }
  const w: World = { now: () => x.t, http: async (r) => { x.sent.push(r); return o.http ? o.http(r) : practice(r, x.mood, x.t, { runId: '', line: '' }, note) }, commit: async (r, e) => { x.saved.push(structuredClone(r)); if (e) await note(e) } }
  const all = async (r: Run) => { await work(r, w); for (let i = 0; i < 9; i++) { const u = wakes(r); if (!u) break; x.t = u; await work(r, w) } return r }
  return { ...x, x, w, all, apps: () => [...x.effects.values()].map((e) => e.app).sort().join(' ') }
}
const go = (l = orders, data = ORDER) => depart(l, 'hook', data, 1_000_000, 'run1')

test('an order goes all the way, down both branches', async () => {
  const w = world(), r = await w.all(go())
  expect(r.state).toBe('done'); expect(w.apps()).toBe('courier mail sheet slack')
  const mail = [...w.x.effects.values()].find((e) => e.app === 'mail')!.data
  expect(mail.to).toBe('nora@example.com'); expect(mail.text).toContain(String(r.stops.courier!.output.tracking)); expect(mail.text).not.toMatch(/undefined|\{\{/)
})
test('a small order takes the other way, and what was not reached says so', async () => {
  const w = world(), r = await w.all(go(orders, { ...ORDER, total: 40 }))
  expect(r.state).toBe('done'); expect(r.stops.team!.state).toBe('ahead'); expect(w.apps()).toBe('courier mail sheet')
})
test('a service that is down is tried three times, then the run stops there, and the other branch still finishes', async () => {
  const w = world({ mood: 'down' }), r = await w.all(go())
  expect(w.x.sent).toHaveLength(3); expect(new Set(w.x.sent.map((s) => s.key)).size).toBe(1)
  expect(r.state).toBe('stopped'); expect(r.stops.courier).toMatchObject({ state: 'stopped', tries: 3, status: 503 }); expect(r.stops.customer!.state).toBe('ahead'); expect(w.apps()).toBe('sheet')
})
test('carrying on does the failed step and what comes after it, and nothing twice', async () => {
  const w = world({ mood: 'down' }), r = await w.all(go())
  w.x.mood = 'well'; carryOn(r, 'courier', orders); await w.all(r)
  expect(r.state).toBe('done'); expect(w.apps()).toBe('courier mail sheet slack')
  // Pressing it again changes nothing.
  carryOn(r, 'courier', orders); await w.all(r); expect(w.x.effects.size).toBe(4)
})
test('a busy service that recovers is not a failure', async () => {
  let n = 0; const w = world({ http: () => (++n < 3 ? { status: 429, body: null } : { status: 200, body: { tracking: 'KC1', pickup: 'soon' } }) })
  const r = await w.all(go()); expect(r.state).toBe('done'); expect(r.stops.courier!.tries).toBe(3)
})
test('being turned down is not tried again', async () => { const w = world({ http: () => ({ status: 422, body: { error: 'bad' } }) }), r = await w.all(go()); expect(w.x.sent).toHaveLength(1); expect(r.stops.courier!.error).toContain('422') })
test('a booking that may have arrived is never sent again by itself', async () => {
  const w = world({ mood: 'cuts' }), r = await w.all(go())
  expect(w.x.sent).toHaveLength(1); expect(r.stops.courier!.state).toBe('unsure'); expect(r.state).toBe('stopped')
  carryOn(r, 'courier', orders, true); await w.all(r)
  // It has no tracking number, so the email stops instead of going out with a hole in it.
  expect(r.stops.customer).toMatchObject({ state: 'stopped' }); expect(r.stops.customer!.error).toContain('gave no pickup')
})
test('sending it again uses the same key, so a good service books it once', async () => {
  const w = world({ mood: 'cuts' }), r = await w.all(go()); w.x.mood = 'well'; carryOn(r, 'courier', orders); await w.all(r)
  expect(r.state).toBe('done'); expect([...w.x.effects.values()].filter((e) => e.app === 'courier')).toHaveLength(1)
})
test.each(['before', 'after'])('the power goes %s every single save, and nothing is ever done twice', async (when) => {
  const full = world(); await full.all(go()); const saves = full.x.saved.length
  for (let cut = 1; cut <= saves; cut++) {
    const w = world(); let n = 0; const commit = w.w.commit
    w.w.commit = async (r, e) => { if (++n === cut && when === 'before') throw new Error('POWER'); await commit(r, e); if (n === cut) throw new Error('POWER') }
    await expect(work(go(), w.w)).rejects.toThrow('POWER')
    w.w.commit = commit
    const back = recover(structuredClone(w.x.saved.at(-1) ?? go())); await w.all(back)
    if (back.stops.courier!.state === 'unsure') { carryOn(back, 'courier', orders); await w.all(back) }
    expect(back.state, `cut ${cut}`).toBe('done'); expect(w.apps(), `cut ${cut}`).toBe('courier mail sheet slack')
  }
})
test('a run finishes on the line it left with, unless it is carried on', async () => {
  const w = world({ mood: 'down' }), r = await w.all(go()), mended = structuredClone(orders)
  mended.steps.find((s) => s.id === 'customer')!.set.subject = 'Mended'; w.x.mood = 'well'
  expect(r.line.steps.find((s) => s.id === 'customer')!.set.subject).not.toBe('Mended')
  carryOn(r, 'courier', mended); await w.all(r); expect([...w.x.effects.values()].find((e) => e.app === 'mail')!.data.subject).toBe('Mended')
})
test('a line that lost a finished step is not used to carry on', async () => { const w = world({ mood: 'down' }), r = await w.all(go()), cut = without(orders, 'book'); w.x.mood = 'well'; carryOn(r, 'courier', cut); await w.all(r); expect(r.line.steps).toHaveLength(6); expect(r.state).toBe('done') })
test('a missing value stops the step and names it', async () => { const { email: _, ...rest } = ORDER, w = world(), r = await w.all(go(orders, rest)); expect(r.stops.customer!.error).toBe('“New order” gave no email, and this step needs it.'); expect(w.apps()).toBe('courier sheet') })
test('waiting holds the run and lets it go on time', async () => {
  const l: Line = { ...orders, steps: [orders.steps[0]!, { id: 'w', kind: 'wait', name: 'Wait', x: 0, y: 0, set: { many: '2', unit: 'hours' } }, { ...orders.steps[4]!, set: { channel: '#a', text: 'hi' } }], links: [{ from: 'order', out: 'next', to: 'w' }, { from: 'w', out: 'next', to: 'team' }] }
  const w = world(), r = go(l); await work(r, w.w); expect(r.state).toBe('held'); expect(wakes(r)).toBe(1_000_000 + 72e5); await work(r, w.w); expect(w.apps()).toBe(''); w.x.t += 72e5; await work(r, w.w); expect(r.state).toBe('done'); expect(w.apps()).toBe('slack')
})
test('asking about a word sends it the right way', async () => { const w = world(); expect((await w.all(go(enquiries, { name: 'A', email: 'a@b.co', message: 'A QUOTE please' }))).stops.sales!.state).toBe('done'); const v = world(); expect((await v.all(go(enquiries, { name: 'A', email: 'a@b.co', message: 'Hello' }))).stops.thanks!.state).toBe('done') })

test('text and data', () => {
  const had = { o: { total: 120, who: { name: 'Ana' }, list: [{ sku: 'x' }], blank: '' } }
  expect(fill('{{o.total}}', had)).toBe(120); expect(fill('Hi {{o.who.name}}, £{{ o.total }}', had)).toBe('Hi Ana, £120'); expect(fill('{{o.list.0.sku}}', had)).toBe('x')
  expect(() => fill('Hi {{o.nope}}', had)).toThrow(); expect(() => fill('{{o.blank}}', had)).toThrow(); expect(fill('{{o.constructor}}', had, true)).toBe('')
  expect(pieces('a {{o.x}} b')).toEqual(['a ', { step: 'o', path: 'x' }, ' b']); expect(leaves(had.o).map((l) => l[0])).toEqual(['total', 'who.name', 'list.0.sku', 'blank'])
  expect(check('£1,200', 'over', '900')).toBe(true); expect(check('9', 'under', '10')).toBe(true); expect(check('Yes ', 'is', 'yes')).toBe(true); expect(check('', 'none', '')).toBe(true); expect(() => check('soon', 'over', '3')).toThrow(/isn’t a number/)
})
test('drawing: no circles, one way in, and a gap closes', () => {
  expect(connect(orders, 'team', 'next', 'courier')).toBeNull(); expect(connect(orders, 'team', 'next', 'order')).toBeNull(); expect(connect(orders, 'courier', 'yes', 'book')).toBeNull()
  const moved = connect(orders, 'team', 'next', 'book')!; expect(moved.links.filter((k) => k.to === 'book')).toEqual([{ from: 'team', out: 'next', to: 'book' }])
  expect(without(orders, 'customer').links).toContainEqual({ from: 'courier', out: 'next', to: 'big' }); expect(after(orders, 'courier')).toEqual(['customer', 'big', 'team'])
  expect(idFor('Book the courier', orders)).toBe('book_the_courier'); expect(idFor('Order', orders)).toBe('order_2')
  const t = tidy(orders); expect(new Set(t.steps.map((s) => `${s.x},${s.y}`)).size).toBe(6)
})
test('what is wrong with a line before it is switched on', () => {
  expect(faults(orders)).toEqual({}); const l = structuredClone(orders); l.steps[1]!.set.url = ''; l.links = l.links.filter((k) => k.to !== 'book'); l.steps[4]!.set.text = '{{gone.x}}'
  expect(Object.keys(faults(l)).sort()).toEqual(['book', 'courier', 'team'])
})
test('the clock', () => {
  const s = (set: Record<string, string>) => ({ id: 'c', kind: 'clock' as const, name: '', x: 0, y: 0, set }), at = (x: string) => new Date(x)
  expect(slot(s({ every: 'day', time: '08:00' }), at('2026-12-28T07:59:00'))).toBeNull(); expect(slot(s({ every: 'day', time: '08:00' }), at('2026-12-28T09:10:00'))).toBe(at('2026-12-28T08:00:00').getTime())
  expect(slot(s({ every: 'week', time: '08:00' }), at('2026-12-27T09:00:00'))).toBeNull(); expect(slot(s({ every: '15' }), at('2026-12-27T09:22:00'))).toBe(at('2026-12-27T09:15:00').getTime())
})
test('the history is made by the engine', async () => { const h = await history(orders, 1e12); expect(h.runs.map((r) => r.state)).toEqual(['stopped', 'done', 'done', 'done']); expect(h.effects.filter((e) => e.app === 'mail')).toHaveLength(3) })
