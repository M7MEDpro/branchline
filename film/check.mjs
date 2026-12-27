// The things a picture of the happy path misses. node film/check.mjs <url> [step,step]
import { chromium } from 'playwright-core'
const [url, only] = process.argv.slice(2), KEY = 'branchline-1'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const context = (o = {}) => b.newContext({ viewport: { width: 1280, height: 800 }, ...o })
const open = async (page = '', c) => { const p = await (c ?? (await context())).newPage(); p.setDefaultTimeout(9000); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/Reduced Motion/.test(m.text()) && console.log('console:', m.text().slice(0, 200))); p.on('pageerror', (e) => console.log('error:', e.message)); await p.goto(url + page); await p.locator('main').waitFor(); await p.waitForTimeout(350); return p }
const step = async (name, f) => { if (only && !only.split(',').includes(name)) return; const t = Date.now(); try { console.log(name.padEnd(9), (await f()) ?? 'ok', `(${((Date.now() - t) / 1000).toFixed(1)} s)`) } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 600)) } }
const kept = (p) => p.evaluate((k) => JSON.parse(localStorage[k]), KEY)
const did = async (p, run) => { const s = await kept(p), n = {}; for (const e of s.effects.filter((e) => e.runId === run)) n[e.app] = (n[e.app] ?? 0) + 1; return JSON.stringify(n) }
const orders = async (p) => { await p.locator('.line').first().click(); await p.locator('.card').first().waitFor(); await p.waitForTimeout(350) }
const runId = (p) => p.evaluate(() => location.hash.split('/')[4])
const mood = async (p, m) => { await p.evaluate(() => { location.hash = '#/apps/courier' }); await p.locator('.pick label', { hasText: m }).click(); await p.evaluate(() => { location.hash = '#/' }); await p.waitForTimeout(150) }
const head = (p, t, o = {}) => p.locator('.verdict h2', { hasText: t }).waitFor(o)
const must = (ok, why) => { if (!ok) throw new Error(why) }
const focused = (p) => p.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 34) })

await Promise.all([
  step('widths', async () => {
    const p = await open(), out = [], s = await kept(p), l = s.lines[0], r = s.runs.find((x) => x.state === 'stopped'), pages = ['', `line/${l.id}`, `line/${l.id}/step/${l.steps[1].id}`, `line/${l.id}/run/${r.id}`, 'apps/mail', 'apps/sheet', 'apps/slack', 'apps/courier', 'line/none']
    for (const w of [320, 360, 390, 600, 768, 1024, 1280, 1440]) for (const h of pages) {
      await p.setViewportSize({ width: w, height: w < 700 ? 700 : 800 }); await p.evaluate((x) => { location.hash = '#/' + x }, h); await p.waitForTimeout(130)
      out.push(...await p.evaluate(([w, h]) => {
        const bad = [], W = document.documentElement.clientWidth; if (Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) > W) bad.push(`${h} ${w} scrolls sideways`)
        for (const e of document.querySelectorAll('.panel')) if (e.scrollWidth > e.clientWidth + 1) bad.push(`${h} ${w} panel +${e.scrollWidth - e.clientWidth}`)
        for (const e of document.querySelectorAll('button, a, select, input')) { if (e.closest('.world, .hidden, .pick') || !e.offsetParent) continue; const r = e.getBoundingClientRect(); if (r.right > W + 1 && !e.closest('.tabs')) bad.push(`${h} ${w} ${e.textContent.slice(0, 16)} off the side`); if (r.height < 24 && !e.matches('.from')) bad.push(`${h} ${w} small ${e.className} ${Math.round(r.height)}`) }
        return bad
      }, [w, h]))
    }
    must(!out.length, [...new Set(out)].slice(0, 12).join(' | ')); return `9 pages at 8 widths, nothing off the side`
  }),
  step('contrast', async () => {
    const p = await open(), s = await kept(p), l = s.lines[0], r = s.runs.find((x) => x.state === 'stopped'), out = new Set()
    for (const h of ['', `line/${l.id}`, `line/${l.id}/step/${l.steps[1].id}`, `line/${l.id}/run/${r.id}`, 'apps/mail', 'apps/sheet', 'apps/slack']) {
      await p.evaluate((x) => { location.hash = '#/' + x }, h); await p.waitForTimeout(600)
      for (const x of await p.evaluate(() => {
        const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1] }, over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0), bad = []
        for (const e of document.querySelectorAll('body *')) { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length || e.closest('.hidden') || e.closest(':disabled')) continue; const st = [], cs = getComputedStyle(e); for (let n = e; n; n = n.parentElement) st.push(rgb(getComputedStyle(n).backgroundColor)); let g = [255, 255, 255]; for (const c of st.reverse()) if (c[3]) g = over(c, g); const f = over(rgb(cs.color), g), [a, c] = [lum(f), lum(g)].sort((x, y) => y - x), k = (a + 0.05) / (c + 0.05); if (k < 4.5) bad.push(`${e.className || e.tagName} "${e.textContent.trim().slice(0, 18)}" ${k.toFixed(2)}`) }
        return bad
      })) out.add(x)
    }
    must(!out.size, [...out].slice(0, 10).join(' | ')); return 'all text at least 4.5 to 1'
  }),
  step('fails', async () => {
    const p = await open(); await mood(p, 'Down'); await orders(p); await p.locator('.end .go').click(); await head(p, 'Waiting at Book the courier'); const wait = await p.locator('.verdict > p').first().textContent()
    await head(p, 'Stopped at Book the courier', { timeout: 20000 }); const id = await runId(p), before = await did(p, id)
    await p.locator('.verdict .pick label', { hasText: 'Working' }).click(); await p.getByRole('button', { name: 'Carry on from here' }).dblclick(); await head(p, 'Arrived', { timeout: 15000 }); const after = await did(p, id)
    must(after === '{"slack":1,"mail":1,"courier":1,"sheet":1}' || Object.values(JSON.parse(after)).every((n) => n === 1), after); return `"${wait}" then ${before}, and after a double press on Carry on ${after}`
  }),
  step('cuts', async () => {
    const p = await open(), out = []; await mood(p, 'Cuts out')
    for (const say of ['It arrived, go on without the answer', 'It didn’t arrive, send it again']) { await p.evaluate(() => { location.hash = '#/' }); await orders(p); await p.locator('.end .go').click(); await head(p, 'Did it arrive?', { timeout: 15000 }); const id = await runId(p); if (/again/.test(say)) await p.locator('.verdict .pick label', { hasText: 'Working' }).click(); await p.getByRole('button', { name: say }).click(); await p.locator('.verdict.done, .verdict.stopped').waitFor({ timeout: 15000 }); out.push(`${await p.locator('.verdict h2').textContent()} ${await did(p, id)}`) }
    return out.join('; ')
  }),
  step('draw', async () => {
    const p = await open(); await p.getByRole('button', { name: 'New line' }).click(); await p.locator('.card').first().waitFor(); await p.waitForTimeout(400); const n = () => p.locator('.card').count(), start = await n()
    const add = async (i, title) => { const c = await p.locator('.card').nth(i).locator('.way button').first().boundingBox(); await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.locator('.palette button', { hasText: title }).click(); await p.waitForTimeout(450) }
    await add(start - 1, 'Send an email'); must(await p.getByRole('switch', { name: 'The line is on' }).isDisabled(), 'an unfinished line could be switched on'); must(await p.locator('.end .go').isDisabled(), 'an unfinished line could be run')
    await p.locator('#f-to').click(); await p.keyboard.type('ops@example.com'); await p.locator('#f-subject').click(); await p.keyboard.type('Hello '); await p.locator('.data li button').first().click(); await p.keyboard.type(' again'); const v = await p.locator('#f-subject').innerText()
    await add(0, 'Slack').catch(() => {}); const many = await n(); await p.locator('.canvas').click({ position: { x: 20, y: 20 } }); await p.keyboard.press('Control+z'); await p.waitForTimeout(350); const undone = await n(); await p.keyboard.press('Control+y'); await p.waitForTimeout(350)
    must(undone === many - 1 && (await n()) === many, `undo ${many} ${undone} ${await n()}`)
    await p.keyboard.press('Control+s'); await p.waitForTimeout(500); await p.reload(); await p.locator('.card').first().waitFor(); must((await n()) === many, 'lost after reloading'); return `${start} card to ${many}, chip in "${v}", undone, redone, saved and still there after reloading`
  }),
  step('pull', async () => {
    const p = await open(); await orders(p); const at = async (i, s) => { const r = await p.locator('.card').nth(i).locator(s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
    const i = await p.locator('.card').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label').split('.')[0])), no = await at(i.indexOf('Is it a big one?'), '.way.under button'); await p.mouse.move(...no); await p.mouse.down(); await p.mouse.move(no[0] + 40, no[1] + 90, { steps: 6 }); await p.mouse.up(); await p.locator('.palette button', { hasText: 'Send an email' }).click(); await p.waitForTimeout(500); must((await p.locator('.card').count()) === i.length + 1, 'nothing was added')
    // Onto a step before it: a line can't go round in a circle.
    const back = await at(i.indexOf('Is it a big one?'), '.way.side button'), first = await at(1, '.what'); await p.mouse.move(...back); await p.mouse.down(); await p.mouse.move(...first, { steps: 8 }); const no2 = await p.locator('.card.refuse').count(); await p.mouse.up(); must(no2 === 1, 'a circle was not refused')
    const c = await p.locator('.card').nth(5).boundingBox(); await p.mouse.move(c.x + 80, c.y + 60); await p.mouse.down(); await p.mouse.move(c.x + 160, c.y + 150, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(350); const d = await p.locator('.card').nth(5).boundingBox(); must(Math.abs(d.x - c.x - 80) < 6, `moved ${d.x - c.x}`); return `pulled a new step out of No, a circle is refused, a card moves with the hand${await p.locator('.aside .name').count() ? '' : ''}`
  }),
  step('keys', async () => {
    const p = await open(); await orders(p); await p.locator('.card').first().focus(); await p.keyboard.press('ArrowRight'); const a = await focused(p); await p.keyboard.press('ArrowDown'); const d = await focused(p); await p.keyboard.press('Enter'); await p.waitForTimeout(300); const name = await p.locator('.aside .name').inputValue(); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
    const n = await p.locator('.card').count(); await p.keyboard.press('Delete'); await p.waitForTimeout(400); const m = await p.locator('.card').count(); must(m === n - 1, `delete ${n} ${m}, on ${await focused(p)}`); return `right to "${a}", down to "${d}", Enter opens "${name}", Delete takes it out and leaves you on "${await focused(p)}"`
  }),
  step('calm', async () => { const p = await open('', await context({ reducedMotion: 'reduce' })); await orders(p); await p.locator('.end .go').click(); await head(p, 'Arrived', { timeout: 6000 }); return 'a run arrives with motion turned down' }),
  step('nostore', async () => { const c = await context(); await c.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('no') } }) }); const p = await open('', c); await orders(p); await p.locator('.end .go').click(); await head(p, 'Arrived', { timeout: 9000 }); return 'works with storage refused' }),
  step('junk', async () => { const c = await context(), p = await open('', c); await p.evaluate((k) => { localStorage[k] = '{"lines":' }, KEY); await p.reload(); await p.locator('h1').waitFor(); await p.waitForTimeout(300); return `${await p.locator('.lines li').count()} lines after broken storage` }),
  step('two', async () => {
    const c = await context(), a = await open('', c), z = await open('', c); await orders(a); await orders(z); await a.locator('.title').fill('Mine'); await z.locator('.title').fill('Theirs'); await z.locator('.save').click(); await z.waitForTimeout(300); await a.locator('.save').click(); await a.locator('.clash').waitFor(); await a.getByRole('button', { name: 'Keep mine' }).click(); await a.locator('.save').click(); await a.waitForTimeout(300); const s = await kept(a); must(s.lines[0].name === 'Mine', s.lines[0].name)
    await a.locator('.end .go').click(); await head(a, 'Arrived', { timeout: 9000 }); return `the second save is told, and nothing is lost; two tabs did ${await did(a, await runId(a))}`
  }),
  step('json', async () => { const p = await open(); await orders(p); await p.locator('.card').first().click(); await p.locator('textarea').fill('{ nope'); await p.waitForTimeout(200); must(await p.locator('.end .go').isDisabled(), 'ran on broken JSON'); return await p.locator('.hint.bad').textContent() }),
])
await b.close()
