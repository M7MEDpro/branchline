// Films the app one frame at a time on a clock that only moves when told to,
// so the footage is a true 60 frames a second however long a frame takes.
//   npm run preview -- --port 4291 &   node film/shoot.mjs http://localhost:4291/ [set,set]
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const from = process.argv[2]
const url = 'https://branchline.example/'
const only = process.argv[3]
const out = 'footage'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--use-angle=d3d11', '--font-render-hinting=none'],
})
const FRAME = 1000 / 60

async function set(name, { width, height, dpr, touch, time = '10:12:00' }, play) {
  if (only && !only.split(',').includes(name)) return
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: !!touch, timezoneId: 'Europe/London', locale: 'en-GB' })
  await context.clock.install({ time: new Date(`2026-12-28T${time}Z`) })
  await context.route(`${url}**`, async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace(url, from) }) }))
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => console.log(name, 'error', e.message))
  let ready = false
  // CSS transitions run on the compositor's own clock. Hold each by hand.
  const arm = () => Promise.all(page.frames().map((f) => f.evaluate(() => {
    if (window.__step) return
    const seen = new Map(), over = new WeakSet() // one that fills forwards is still listed once it has ended
    window.__step = (ms) => {
      const all = new Set([document, ...[...document.querySelectorAll('*')].map((e) => e.shadowRoot).filter(Boolean)].flatMap((r) => r.getAnimations()))
      for (const a of all) {
        if (over.has(a)) continue
        if (!seen.has(a)) { a.pause(); seen.set(a, 0) }
        const t = seen.get(a) + ms
        seen.set(a, t)
        if (t >= a.effect.getComputedTiming().endTime) { a.finish(); seen.delete(a); over.add(a) } else a.currentTime = t
      }
    }
  })))
  const load = async (hash = '') => {
    ready = false
    await page.goto('about:blank')
    await page.goto(url + hash)
    await page.evaluate((touch) => {
      const c = document.createElement('div')
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483600;pointer-events:none;will-change:transform'
      c.innerHTML = touch
        ? '<div style="width:46px;height:46px;margin:-23px;border-radius:50%;background:#2a236233;border:1.5px solid #2a236288"></div>'
        : '<svg width="30" height="36" viewBox="0 0 30 36" style="filter:drop-shadow(0 3px 5px #0005)"><path d="M3 2v26l7-6 5 11 5-2.4-5-10.6h9z" fill="#2a2362" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>'
      document.body.append(c)
      window.__cursor = (x, y, on) => { c.style.transform = `translate(${x}px,${y}px)`; c.style.opacity = on ? 1 : 0 }
    }, touch)
    await arm()
    ready = true
  }

  let ff = null
  let mouse = [width * 0.6, height * 0.62]
  let on = !touch
  const frame = async () => {
    await page.clock.runFor(FRAME)
    if (ready) await Promise.all([page.evaluate(([x, y, on]) => window.__cursor(x, y, on), [...mouse, on]), ...page.frames().map((f) => f.evaluate((ms) => window.__step?.(ms), FRAME))])
    if (!ff) return
    const jpg = await page.screenshot({ type: 'jpeg', quality: 96 })
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r))
  }
  const hold = async (s) => { for (let i = 0; i < Math.round(s * 60); i++) await frame() }
  const roll = async (shot, f) => {
    ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '13', '-g', '15', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', `${out}/${name}_${shot}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise((r) => ff.once('close', r))
    await f()
    ff.stdin.end()
    ff = null
    await done
    console.log(name, shot)
  }
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
  const glide = async (x, y, s) => {
    const [a, b] = mouse
    const n = Math.round(s * 60)
    for (let i = 1; i <= n; i++) {
      const k = ease(i / n)
      mouse = [a + (x - a) * k, b + (y - b) * k + Math.sin(k * Math.PI) * -14]
      await page.mouse.move(...mouse)
      await frame()
    }
  }
  const mid = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
  const press = async (s = 0.08) => { await page.mouse.down(); await hold(s); await page.mouse.up() }
  /** Goes to something and clicks it, or touches it. */
  const click = async (l, s = 0.5) => {
    const p = await mid(l)
    if (touch) { mouse = p; on = true; await page.mouse.move(...p); await hold(0.06); await press(); on = false } else { await glide(...p, s); await press() }
  }
  const type = async (l, text, each = 2) => {
    await l.focus()
    for (const c of text) { await page.keyboard.type(c); for (let i = 0; i < each; i++) await frame() }
  }
  const button = (n, exact) => page.getByRole('button', { name: n, exact })
  try {
    await page.clock.pauseAt(new Date(new Date(`2026-12-28T${time}Z`).getTime() + 5000))
    await play({ context, page, load, arm, roll, hold, glide, mid, press, click, type, button, at: (x, y) => (mouse = [x, y]), label: (n) => page.getByLabel(n, { exact: true }) })
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 500)) }
  await context.close()
}

const wide = { width: 1440, height: 900, dpr: 1.75 }
const phone = { width: 390, height: 844, dpr: 2.6, touch: true }
const mood = async (t, m) => { await t.page.evaluate(() => { location.hash = '#/apps/courier' }); await t.hold(0.4); await t.page.locator('.pick label', { hasText: m }).click(); await t.hold(0.3) }
const line = async (t) => { await t.page.evaluate(() => { location.hash = '#/' }); await t.hold(0.5); await t.page.locator('.line').first().click(); await t.hold(1) }
const start = async (t) => { await t.load(); await t.page.waitForTimeout(700); await t.hold(1) }

await Promise.all([
  set('run', wide, async (t) => {
    const { page, roll, hold, click, button, at } = t
    at(980, 560); await start(t); await mood(t, 'Down'); await line(t)
    await roll('go', async () => { await hold(0.3); await click(button('Run', true), 0.6); await hold(3) })
    await page.clock.runFor(4200)
    await roll('stop', async () => { await hold(4.4) })
    await click(page.locator('.verdict .pick label', { hasText: 'Working' }), 0.3); await hold(0.5)
    await roll('carry', async () => { await hold(0.3); await click(button('Carry on from here'), 0.45); await hold(4.4) })
    await page.evaluate(() => { location.hash = '#/apps/mail' }); await hold(0.8)
    await roll('mail', async () => { await hold(2) })
  }),
  set('edit', wide, async (t) => {
    const { page, roll, hold, click, glide, mid, press, type, at } = t
    at(620, 640); await start(t); await roll('lines', async () => { await hold(0.6); await click(page.locator('.line').first(), 0.6); await hold(1.4) })
    await roll('add', async () => { await hold(0.2); const p = await mid(page.locator('.between').nth(2)); await glide(...p, 0.55); await hold(0.16); await press(); await hold(0.45); await click(page.locator('.palette button', { hasText: 'Slack' }), 0.5); await hold(1.5) })
    const write = async (x, each = 2) => { for (const c of x) { await page.keyboard.type(c); await hold(each / 60) } }
    await page.locator('#f-channel').click(); await page.keyboard.press('Control+a'); await write('#packing', 0); at(1150, 700); await hold(0.4)
    await roll('data', async () => { await hold(0.15); await click(page.locator('#f-text'), 0.35); await write('Ready by '); await click(page.locator('.data li button', { hasText: 'pickup' }).first(), 0.45); await write(', tracking '); await click(page.locator('.data li button', { hasText: 'tracking' }).first(), 0.4); await hold(1.3) })
  }),
  set('phone', phone, async (t) => {
    const { page, roll, hold, click, button } = t
    await start(t); await line(t)
    await roll('go', async () => { await hold(0.3); await click(button('Run', true)); await hold(4.6) })
    await mood(t, 'Cuts out'); await line(t)
    await roll('ask', async () => { await hold(0.2); await click(button('Run', true)); await hold(3.4) })
  }),
])
await browser.close()
