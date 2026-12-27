import { depart, wakes, work } from './engine.ts'
import { newId, tidy } from './kinds.ts'
import { practice, type Mood } from './practice.ts'
import type { Data, Effect, Kind, Line, Link, Out, Run, Step } from './types.ts'

const step = (id: string, kind: Kind, name: string, set: Record<string, string>): Step => ({ id, kind, name, x: 0, y: 0, set })
const line = (id: string, name: string, on: boolean, steps: Step[], links: [string, Out, string][]): Line => tidy({ id, name, on, key: newId(24), version: 1, steps, links: links.map(([from, out, to]): Link => ({ from, out, to })) })
const p = (...x: [string, string][]) => JSON.stringify(x)
const json = (d: Data) => JSON.stringify(d, null, 2)
export const ORDER: Data = { number: 1042, name: 'Nora Whitfield', email: 'nora@example.com', item: 'Oat mug, set of four', total: 148, address: '12 Quay Street, Whitby' }

export const makeLines = (): Line[] => [
  line('orders', 'Orders from the shop', true, [
    step('order', 'hook', 'New order', { sample: json(ORDER) }),
    step('courier', 'http', 'Book the courier', { method: 'POST', url: 'practice://courier/pickups', headers: '[]', body: p(['to', '{{order.address}}'], ['parcel', '{{order.item}}'], ['reference', '{{order.number}}']) }),
    step('customer', 'email', 'Tell the customer', { to: '{{order.email}}', subject: 'Your order {{order.number}} is packed', text: 'Hello {{order.name}},\n\nYour {{order.item}} leaves with the courier. Pickup: {{courier.pickup}}.\nTracking number: {{courier.tracking}}.\n\nThank you.' }),
    step('big', 'if', 'Is it a big one?', { left: '{{order.total}}', op: 'over', right: '100' }),
    step('team', 'slack', 'Tell the team', { channel: '#orders', text: 'Big order: £{{order.total}} from {{order.name}}, tracking {{courier.tracking}}' }),
    step('book', 'sheet', 'Add to the books', { sheet: 'Orders', cells: p(['Order', '{{order.number}}'], ['Name', '{{order.name}}'], ['Item', '{{order.item}}'], ['Total', '{{order.total}}']) }),
  ], [['order', 'next', 'courier'], ['courier', 'next', 'customer'], ['customer', 'next', 'big'], ['big', 'yes', 'team'], ['order', 'next', 'book']]),
  line('enquiries', 'Enquiries from the website', true, [
    step('enquiry', 'hook', 'New enquiry', { sample: json({ name: 'Ravi Menon', email: 'ravi@example.com', message: 'Could I get a quote for forty bowls?' }) }),
    step('quote', 'if', 'Asking for a quote?', { left: '{{enquiry.message}}', op: 'has', right: 'quote' }),
    step('sales', 'slack', 'Tell sales', { channel: '#sales', text: '{{enquiry.name}} wants a quote: “{{enquiry.message}}” {{enquiry.email}}' }),
    step('thanks', 'email', 'Say we got it', { to: '{{enquiry.email}}', subject: 'We got your message', text: 'Hello {{enquiry.name}},\n\nThank you for writing. We answer within a day.' }),
  ], [['enquiry', 'next', 'quote'], ['quote', 'yes', 'sales'], ['quote', 'no', 'thanks']]),
  line('stock', 'Stock running low', false, [
    step('morning', 'clock', 'Weekday mornings', { every: 'week', time: '08:00' }),
    step('shelf', 'http', 'Look at the shelves', { method: 'GET', url: 'practice://warehouse/low', headers: '[]', body: '[]' }),
    step('low', 'if', 'Anything low?', { left: '{{shelf.count}}', op: 'over', right: '0' }),
    step('buyer', 'slack', 'Tell the buyer', { channel: '#stock', text: 'Running low: {{shelf.items}}' }),
  ], [['morning', 'next', 'shelf'], ['shelf', 'next', 'low'], ['low', 'yes', 'buyer']]),
]
export const blank = (n: number): Line => tidy({ id: newId(), name: n ? `New line ${n + 1}` : 'New line', on: false, key: newId(24), version: 1, steps: [step('start', 'hand', 'By hand', { sample: '{\n  "name": "Nora Whitfield",\n  "email": "nora@example.com"\n}' })], links: [] })

const PEOPLE: [number, string, string, string, number, Mood][] = [
  [27, 'Ewan Muir', 'Small bowl', '4 Harbour Row, Oban', 32, 'well'], [21, 'Lucy Fenn', 'Dinner plates, set of six', '9 Mill Lane, Hebden Bridge', 186, 'well'], [6, 'Marco Bianchi', 'Teapot', '77 Castle Road, Bristol', 64, 'well'], [2, 'Isla Grant', 'Oat mug, set of two', '30 Shore Street, Anstruther', 74, 'down'],
]
/** A little history, made by the real engine on a clock turned back. The last one met a courier that was down. */
export async function history(l: Line, now: number): Promise<{ runs: Run[]; effects: Effect[] }> {
  const runs: Run[] = [], effects = new Map<string, Effect>()
  for (const [i, [hours, name, item, address, total, mood]] of PEOPLE.entries()) {
    let t = now - hours * 36e5
    const r = depart(l, 'hook', { ...ORDER, number: 1038 + i, name, email: `${name.split(' ')[0]!.toLowerCase()}@example.com`, item, address, total }, t), note = async (e: Effect) => { if (!effects.has(e.key)) effects.set(e.key, e) }
    const w = { now: () => (t += 40), http: async (q: Parameters<typeof practice>[0]) => { t += 380; return practice(q, mood, t, { runId: r.id, line: l.name }, note) }, commit: async (_: Run, e?: Effect) => { if (e) await note(e) } }
    await work(r, w); for (let k = 0; k < 5; k++) { const u = wakes(r); if (!u) break; t = u; await work(r, w) }
    runs.unshift(r)
  }
  return { runs, effects: [...effects.values()] }
}
