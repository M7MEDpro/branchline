// The same screens on the real server: a webhook from outside, a save, and the power going. node film/check-server.mjs
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const dir = mkdtempSync(join(tmpdir(), 'branchline-')), PORT = '4387', url = `http://127.0.0.1:${PORT}/`
const up = async () => { const s = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT, BRANCHLINE_DATA: join(dir, 'data') }, stdio: 'inherit' }); for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) return s } catch { /* not yet */ } await new Promise((f) => setTimeout(f, 150)) } throw new Error('never started') }
let s = await up(); const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
try {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => console.log('error:', e.message))
  await p.goto(url); await p.locator('.line').first().click(); await p.locator('.card').first().click(); const hook = await p.locator('.copy code').textContent(); console.log('address shown:', hook.replace(/hook\/.*/, 'hook/…'))
  await p.keyboard.press('Escape'); const before = await p.locator('.runs li').count()
  const post = (id) => fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id }, body: JSON.stringify({ number: 2077, total: 310, item: 'Oak stool', name: 'Ada Pell', email: 'ada@example.com', address: '3 Mill Lane, Hexham' }) }).then((r) => r.status)
  const both = await Promise.all([post('same'), post('same')]); await p.waitForFunction((n) => document.querySelectorAll('.runs li').length > n, before); await p.waitForTimeout(500); console.log('the same order twice at once:', both, 'made', (await p.locator('.runs li').count()) - before, 'run, seen without reloading')
  await p.locator('.runs li a').first().click(); await p.waitForTimeout(5200); console.log('it ended:', await p.locator('.verdict h2').textContent())
  await p.locator('.back').click(); await p.locator('.title').fill('Orders, renamed'); await p.locator('.save').click(); await p.waitForTimeout(400)
  s.kill('SIGKILL'); await new Promise((f) => s.once('exit', f)); s = await up(); await p.goto(url); await p.reload(); await p.locator('.line').first().waitFor(); console.log('after pulling the plug:', await p.locator('.line h2').first().textContent())
} catch (e) { console.log('FAILED', e.message.slice(0, 400)) } finally { await b.close(); s.kill(); await new Promise((f) => setTimeout(f, 500)); rmSync(dir, { recursive: true, force: true }) }
