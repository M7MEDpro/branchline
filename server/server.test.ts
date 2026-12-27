import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { tidy } from '../src/engine/kinds.ts'
import type { Line, Run, Step } from '../src/engine/types.ts'
import type { State } from '../src/yard/yard.ts'
import { serve } from './main.ts'

// Real requests, over real sockets, to a real Postgres. Only the shop at the other end is ours.
let s: Awaited<ReturnType<typeof serve>>, shop: Server, at = '', away = ''
const heard: { url: string; key: string; body: string }[] = []; let sulk = 0
const step = (id: string, kind: Step['kind'], set: Record<string, string>): Step => ({ id, kind, name: id, x: 0, y: 0, set })
const line = (id: string, steps: Step[], on = true): Line => tidy({ id, name: id, on, key: `key-${id}-0123456789abcdef`, version: 0, steps, links: steps.slice(1).map((x, i) => ({ from: steps[i]!.id, out: 'next', to: x.id })) })
const api = (method: string, path: string, body?: object, headers = {}) => fetch(`${at}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) })
const send = (l: Line, body: object, headers = {}) => fetch(`${at}/hook/${l.key}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
const state = async () => (await (await api('GET', '/state')).json()) as State
const end = (id: string, want: Run['state'], wait = 12_000) => vi.waitFor(async () => { const r = (await state()).runs.find((x) => x.id === id); expect(r?.state).toBe(want); return r! }, { timeout: wait, interval: 60 })

beforeAll(async () => {
  shop = createServer((q, a) => { let b = ''; q.on('data', (c) => { b += c }); q.on('end', () => { heard.push({ url: q.url!, key: String(q.headers['idempotency-key']), body: b }); if (q.url === '/hang') return; if (q.url === '/cut') return void q.socket.destroy(); if (q.url === '/sulk' && sulk-- > 0) { a.writeHead(503); return void a.end() } a.writeHead(200, { 'Content-Type': 'application/json' }); a.end(JSON.stringify({ stock: 7 })) }) })
  await new Promise<void>((f) => shop.listen(0, '127.0.0.1', f)); away = `http://127.0.0.1:${(shop.address() as { port: number }).port}`
  s = await serve({ port: 0 }); at = `http://127.0.0.1:${s.port}`
})
afterAll(async () => { await s.close(); shop.closeAllConnections(); shop.close() })

test('a webhook from outside runs the sample line to the end', async () => {
  const l = (await state()).lines[0]!, r = await send(l, { number: 7, name: 'Ana', email: 'ana@example.com', item: 'Bowl', total: 210, address: 'Here' }); expect(r.status).toBe(202)
  const run = await end(((await r.json()) as { run: string }).run, 'done'); expect((await state()).effects.filter((e) => e.runId === run.id).map((e) => e.app).sort()).toEqual(['courier', 'mail', 'sheet', 'slack'])
})
test('curl -d sends JSON and calls it a form', async () => {
  const l = line('curl', [step('in', 'hook', {}), step('row', 'sheet', { sheet: 'C', cells: '[["n","{{in.n}}"]]' })]); await api('PUT', '/lines/curl', l)
  const post = async (body: string) => end(((await (await fetch(`${at}/hook/${l.key}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body })).json()) as { run: string }).run, 'done')
  expect((await post('{"n":3}')).data).toEqual({ n: 3 }); expect((await post('n=4&who=Ana')).data).toEqual({ n: '4', who: 'Ana' })
})
test('the same delivery ten times at once is one run', async () => {
  const l = line('twice', [step('in', 'hook', {}), step('row', 'sheet', { sheet: 'A', cells: '[["n","{{in.n}}"]]' })]); await api('PUT', '/lines/twice', l)
  const all = await Promise.all(Array.from({ length: 10 }, () => send(l, { n: 1 }, { 'Idempotency-Key': 'order-1' }).then((r) => r.json() as Promise<{ run: string }>))); expect(new Set(all.map((x) => x.run)).size).toBe(1)
  await end(all[0]!.run, 'done'); expect((await state()).effects.filter((e) => e.line === 'twice')).toHaveLength(1)
})
test('a real service that fails twice is tried until it answers, with one key', async () => {
  sulk = 1; const l = line('sulk', [step('in', 'hook', {}), step('call', 'http', { method: 'POST', url: away + '/sulk', body: '[["n","{{in.n}}"]]', headers: '[]' })]); await api('PUT', '/lines/sulk', l)
  const run = await end(((await (await send(l, { n: 5 })).json()) as { run: string }).run, 'done'); expect(run.stops.call).toMatchObject({ tries: 2, output: { stock: 7 } })
  const h = heard.filter((x) => x.url === '/sulk'); expect(h).toHaveLength(2); expect(new Set(h.map((x) => x.key)).size).toBe(1); expect(h[0]!.body).toBe('{"n":5}')
})
test('a line cut in the middle of sending stops and asks', async () => {
  const l = line('cut', [step('in', 'hook', {}), step('call', 'http', { method: 'POST', url: away + '/cut', body: '[]', headers: '[]' })]); await api('PUT', '/lines/cut', l)
  const run = await end(((await (await send(l, {})).json()) as { run: string }).run, 'stopped'); expect(run.stops.call!.state).toBe('unsure'); expect(heard.filter((x) => x.url === '/cut')).toHaveLength(1)
  expect((await api('POST', `/runs/${run.id}/carry-on`, { step: 'call', arrived: true })).status).toBe(202); await end(run.id, 'done'); expect((await api('POST', `/runs/${run.id}/carry-on`, { step: 'call', arrived: false })).status).toBe(409)
})
test('nobody at the address is safe to try again, and a bad address is not tried', async () => {
  const shut = createServer(); await new Promise<void>((f) => shut.listen(0, '127.0.0.1', f)); const { port } = shut.address() as { port: number }; await new Promise((f) => shut.close(f))
  const l = line('none', [step('in', 'hook', {}), step('call', 'http', { method: 'POST', url: `http://127.0.0.1:${port}/x`, body: '[]', headers: '[]' })]); await api('PUT', '/lines/none', l); await send(l, {})
  const run = await vi.waitFor(async () => { const r = (await state()).runs.find((x) => x.lineId === 'none'); expect(r?.stops.call?.state).toBe('held'); return r! }, { timeout: 6000 })
  expect(run.stops.call!.error).toContain('pick up'); const b = line('bad', [step('in', 'hook', {}), step('call', 'http', { method: 'GET', url: 'ftp://x', headers: '[]' })]); await api('PUT', '/lines/bad', b)
  expect((await end(((await (await send(b, {})).json()) as { run: string }).run, 'stopped')).stops.call!.tries).toBe(1)
})
test('two people saving: the second is told, not obeyed', async () => { const l = (await state()).lines[1]!; expect((await api('PUT', `/lines/${l.id}`, { ...l, name: 'Mine' })).status).toBe(200); expect((await api('PUT', `/lines/${l.id}`, { ...l, name: 'Theirs' })).status).toBe(409); expect((await state()).lines[1]!.name).toBe('Mine') })
test('the doors', async () => {
  const l = (await state()).lines[0]!
  expect((await api('GET', '/state', undefined, { Origin: 'https://evil.example' })).status).toBe(403); expect((await fetch(`${at}/api/courier`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '{"mood":"down"}' })).status).toBe(415)
  expect((await fetch(`${at}/hook/wrong`, { method: 'POST' })).status).toBe(404); expect((await fetch(`${at}/hook/${l.key}`)).status).toBe(405); expect((await fetch(`${at}/hook/${l.key}`, { method: 'POST', body: '{no' })).status).toBe(400)
  const off = (await state()).lines.find((x) => !x.on)!; expect((await fetch(`${at}/hook/${off.key}`, { method: 'POST' })).status).toBe(404); expect((await fetch(`${at}/%2e%2e/package.json`)).status).toBe(404); expect((await api('PUT', '/lines/x', { id: 'x' })).status).toBe(400)
})
test('the same minute starts a clock line once', async () => { const l = line('tick', [step('t', 'clock', { every: '5' }), step('row', 'sheet', { sheet: 'T', cells: '[["at","{{t.time}}"]]' })]); await s.store.save(l); const saved = (await s.store.line('tick'))!; const runs = await Promise.all([1, 2, 3].map(() => s.works.start(saved, 'clock', { time: 'x' }, 'clock:1'))); expect(runs.filter((r) => r.first)).toHaveLength(1) })

test('killed in the middle of sending, it comes back, asks, and sends nothing again by itself', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'branchline-')), port = 4300 + Math.floor(Math.random() * 500), here = `http://127.0.0.1:${port}`
  const up = async (): Promise<ChildProcess> => { const c = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT: String(port), BRANCHLINE_DATA: dir }, stdio: 'ignore' }); await vi.waitFor(async () => { expect((await fetch(`${here}/api/state`)).status).toBe(200) }, { timeout: 25_000, interval: 150 }); return c }
  const dead = (c: ChildProcess) => new Promise((f) => { c.once('exit', f); c.kill('SIGKILL') })
  let c = await up()
  try {
    const l = line('hang', [step('in', 'hook', {}), step('row', 'sheet', { sheet: 'H', cells: '[["n","{{in.n}}"]]' }), step('call', 'http', { method: 'POST', url: away + '/hang', body: '[]', headers: '[]' }), step('last', 'slack', { channel: '#x', text: 'after' })])
    await fetch(`${here}/api/lines/hang`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(l) }); await fetch(`${here}/hook/${l.key}`, { method: 'POST', body: '{"n":1}' })
    await vi.waitFor(() => { expect(heard.filter((x) => x.url === '/hang')).toHaveLength(1) }, { timeout: 8000 })
    await dead(c); c = await up()
    const now = (await (await fetch(`${here}/api/state`)).json()) as State, r = now.runs.find((x) => x.lineId === 'hang')!
    expect(r.stops.call).toMatchObject({ state: 'unsure' }); expect(r.stops.row!.state).toBe('done'); expect(heard.filter((x) => x.url === '/hang')).toHaveLength(1)
    await fetch(`${here}/api/runs/${r.id}/carry-on`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"step":"call","arrived":true}' })
    await vi.waitFor(async () => { const z = (await (await fetch(`${here}/api/state`)).json()) as State; expect(z.runs.find((x) => x.id === r.id)!.state).toBe('done'); expect(z.effects.filter((e) => e.line === 'hang').map((e) => e.app).sort()).toEqual(['sheet', 'slack']) }, { timeout: 8000 })
  } finally { await dead(c); rmSync(dir, { recursive: true, force: true }) }
}, 60_000)
