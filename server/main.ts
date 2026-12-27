import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startOf } from '../src/engine/kinds.ts'
import type { Data, Json, Line } from '../src/engine/types.ts'
import { Store } from './store.ts'
import { Works } from './yard.ts'

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' }
class Refuse extends Error { status: number; constructor(status: number, why: string) { super(why); this.status = status } }

async function body(q: IncomingMessage, most = 1_000_000): Promise<Json> {
  const parts: Buffer[] = []; let size = 0
  for await (const c of q as AsyncIterable<Buffer>) { size += c.length; if (size > most) throw new Refuse(413, 'Over 1 MB'); parts.push(c) }
  const t = Buffer.concat(parts).toString('utf8'); if (!t.trim()) return {}
  // curl -d says it is a form even when it sends JSON, so the text itself decides.
  try { return JSON.parse(t) as Json } catch { if ((q.headers['content-type'] ?? '').startsWith('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(t)); throw new Refuse(400, 'That isn’t JSON') }
}
const isData = (v: Json): v is Data => v !== null && typeof v === 'object' && !Array.isArray(v)
const isLine = (v: Json): boolean => isData(v) && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.on === 'boolean' && typeof v.key === 'string' && v.key.length >= 16 && Number.isInteger(v.version) && Array.isArray(v.steps) && v.steps.length <= 200 && Array.isArray(v.links) && v.steps.every((s) => isData(s) && typeof s.id === 'string' && typeof s.kind === 'string' && isData(s.set as Json) && Object.values(s.set as Data).every((x) => typeof x === 'string'))

export async function serve(o: { port?: number; host?: string; data?: string; samples?: boolean; dist?: string } = {}) {
  const store = await new Store(o.data).open(), works = await new Works(store).open(o.samples ?? true), listeners = new Set<ServerResponse>()
  const host = o.host ?? '127.0.0.1', own = host === '127.0.0.1' || host === 'localhost'
  let soon: NodeJS.Timeout | undefined
  works.changed = () => { soon ??= setTimeout(() => { soon = undefined; for (const l of listeners) l.write('data: changed\n\n') }, 40) }
  const say = (a: ServerResponse, status: number, v: unknown) => { a.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); a.end(JSON.stringify(v)) }

  async function api(q: IncomingMessage, a: ServerResponse, path: string) {
    // The desk has no login, so only its own page may use it. A webhook address is a secret, and has its own door below.
    if (own && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(q.headers.host ?? '')) throw new Refuse(403, 'Not from here')
    const origin = q.headers.origin; if (origin && new URL(origin).host !== q.headers.host) throw new Refuse(403, 'Not from here')
    if (q.method !== 'GET' && !(q.headers['content-type'] ?? '').startsWith('application/json')) throw new Refuse(415, 'JSON only')
    if (path === '/state' && q.method === 'GET') return say(a, 200, await store.state())
    if (path === '/events') { a.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' }); a.write(':\n\n'); listeners.add(a); q.on('close', () => listeners.delete(a)); return }
    const line = path.match(/^\/lines\/([\w-]{1,40})(\/runs)?$/), run = path.match(/^\/runs\/([\w-]{1,40})\/carry-on$/)
    if (line && !line[2] && q.method === 'PUT') { const v = await body(q); if (!isLine(v) || (v as Data).id !== line[1]) throw new Refuse(400, 'That isn’t a line'); if (!(await store.save(v as unknown as Line))) throw new Refuse(409, 'Somebody saved it since'); works.changed(); return say(a, 200, {}) }
    if (line && !line[2] && q.method === 'DELETE') { await store.remove(line[1]!); works.changed(); return say(a, 200, {}) }
    if (line?.[2] && q.method === 'POST') { const l = await store.line(line[1]!), v = await body(q); if (!l) throw new Refuse(404, 'No such line'); return say(a, 202, { run: (await works.start(l, 'hand', isData(v) ? v : { value: v })).id }) }
    if (run && q.method === 'POST') { const v = await body(q) as Data; const ok = await works.carryOn(run[1]!, String(v.step), v.arrived === true); return say(a, ok ? 202 : 409, {}) }
    if (path === '/courier' && q.method === 'PUT') { const m = (await body(q) as Data).mood; if (m !== 'well' && m !== 'down' && m !== 'cuts') throw new Refuse(400, 'No such mood'); await store.mood(m); works.changed(); return say(a, 200, {}) }
    throw new Refuse(404, 'Nothing here')
  }
  async function hook(q: IncomingMessage, a: ServerResponse, key: string) {
    if (q.method !== 'POST') throw new Refuse(405, 'Send it with POST')
    const l = await store.byKey(key); if (!l || startOf(l)?.kind !== 'hook') throw new Refuse(404, 'No line has this address')
    if (!l.on) throw new Refuse(409, 'This line is switched off')
    const v = await body(q), id = q.headers['idempotency-key'] ?? q.headers['x-shopify-webhook-id'] ?? q.headers['x-github-delivery'], got = await works.start(l, 'hook', isData(v) ? v : { value: v }, id ? `hook:${String(id).slice(0, 200)}` : null)
    say(a, 202, { run: got.id, ...(got.first ? {} : { again: true }) })
  }
  const dist = o.dist ?? fileURLToPath(new URL('../dist', import.meta.url))
  async function file(a: ServerResponse, path: string) {
    const p = normalize(join(dist, path === '/' ? 'index.html' : decodeURIComponent(path))); if (!p.startsWith(normalize(dist))) throw new Refuse(404, 'Nothing here')
    const f = await readFile(p).catch(() => { throw new Refuse(404, path === '/' ? 'Build it first: npm run build' : 'Nothing here') })
    // The page asks this server for its lines instead of keeping its own.
    a.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' }); a.end(p.endsWith('index.html') ? f.toString('utf8').replace('<html', '<html data-yard="server"') : f)
  }
  const server = createServer((q, a) => {
    const path = new URL(q.url ?? '/', 'http://x').pathname
    const job = path.startsWith('/api/') ? api(q, a, path.slice(4)) : path.startsWith('/hook/') ? hook(q, a, path.slice(6)) : file(a, path)
    job.catch((e: unknown) => { const r = e instanceof Refuse ? e : new Refuse(500, 'Something broke here'); if (!(e instanceof Refuse)) console.error(e); if (!a.headersSent) say(a, r.status, { error: r.message }); else a.end() })
  })
  await new Promise<void>((f, no) => { server.once('error', no); server.listen(o.port ?? 4280, host, f) })
  const at = server.address() as { port: number }
  return { port: at.port, store, works, close: async () => { for (const l of listeners) l.end(); server.closeAllConnections(); await new Promise((f) => server.close(f)); await works.close(); await store.close() } }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const data = process.env.BRANCHLINE_DATA ?? 'data'; mkdirSync(data, { recursive: true })
  const s = await serve({ port: Number(process.env.PORT ?? 4280), host: process.env.HOST, data })
  console.log(`Branchline is running at http://localhost:${s.port}`)
  for (const x of ['SIGINT', 'SIGTERM'] as const) process.on(x, () => void s.close().then(() => process.exit(0)))
}
