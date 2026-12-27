import type { Answer, Json, Request } from '../src/engine/types.ts'

const MOST = 1_000_000
/** Never reached the other side, so nothing can have happened there. */
const NEVER = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ERR_TLS_CERT_ALTNAME_INVALID'])

export async function call(q: Request, patience = 20_000): Promise<Answer> {
  let url: URL; try { url = new URL(q.url) } catch { return { fail: 'address', why: `“${q.url}” isn’t a web address.` } }
  if (!/^https?:$/.test(url.protocol)) return { fail: 'address', why: 'The address has to start with http:// or https://.' }
  try {
    const a = await fetch(url, { method: q.method, headers: { 'User-Agent': 'Branchline', 'Idempotency-Key': q.key, ...(q.body ? { 'Content-Type': 'application/json' } : {}), ...Object.fromEntries(q.headers) }, body: q.body, signal: AbortSignal.timeout(patience) })
    const parts: Uint8Array[] = []; let size = 0
    if (a.body) for await (const c of a.body) { size += c.length; if (size > MOST) { await a.body.cancel().catch(() => {}); return { status: a.status, body: { note: 'The answer was over 1 MB, so it was left out.' } } } parts.push(c) }
    const t = Buffer.concat(parts).toString('utf8'); let body: Json = t
    try { body = JSON.parse(t) as Json } catch { /* plain text */ }
    return { status: a.status, body }
  } catch (e) {
    const err = e as Error & { cause?: { message?: string; code?: string; errors?: { code?: string }[] } }, code = err.cause?.code ?? err.cause?.errors?.[0]?.code ?? ''
    if (err.cause?.message === 'bad port' || err instanceof TypeError && !err.cause) return { fail: 'address', why: 'That address or one of its headers can’t be used.' }
    return NEVER.has(code) ? { fail: 'refused', why: code === 'ENOTFOUND' ? `There is no “${url.hostname}”.` : `${url.host} didn’t pick up.` } : { fail: 'lost', why: err.name === 'TimeoutError' ? `${url.host} took longer than ${patience / 1000} seconds.` : 'The connection dropped.' }
  }
}
