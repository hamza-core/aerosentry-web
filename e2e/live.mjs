// Step 4d: the whole live chain in the browser. Real worker + backend + model + web app; a pretend phone camera
// (../../03-stream/verify/fake_camera.py long: 15 s empty, a climb, 15 s empty, a climb ...).
//   needs: the web app (5173), the backend with the fast model, the pretend camera on 8099, NO other worker running.
//   run:   node e2e/live.mjs
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
const WEB = 'http://localhost:5173', API = 'http://localhost:5078/api/v1', V = '/Users/ab/AeroSentry-Verified'
const OUT = `${V}/04-web-app/verify/shots`; fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++ }
async function api(method, path, { token, body } = {}) {
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); const json = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`)
  return json
}
// ---- set up by API: a property with one ready wall on the pretend camera
const groups = JSON.parse(fs.readFileSync(`${V}/03-stream/verify/scenes/groups.json`))
const ann = JSON.parse(fs.readFileSync(`/Users/ab/wall-intrusion-detection/artifacts/wall_region_annotations/test/Wall crossing/${groups.crossing.seed}.json`))
const email = `live${Date.now() % 1000000}@example.test`, password = 'Passw0rd!x'
await api('POST', '/auth/register', { body: { fullName: 'Live Test', email, password, phoneNumber: '0' } })
const token = (await api('POST', '/auth/login', { body: { email, password } })).accessToken
const P = (await api('POST', '/properties/create', { token, body: { name: 'Live Yard', address: 'x' } })).id
const cam = await api('POST', `/cameras/create?propertyId=${P}`, { token, body: { name: 'Pretend phone', sourceType: 'MobileApp', host: '127.0.0.1', port: 8099, streamPath: '/video' } })
const grid = await api('POST', `/laser-grids/create?propertyId=${P}`, { token, body: { name: 'Grid', rows: 4, columns: 4, squareSizeMeters: 2 } })
const lines = { name: 'Red wall', cameraId: cam.id, frameWidth: 1920, frameHeight: 1080, wallTopPoints: ann.wall_top_points, wallBottomPoints: ann.wall_bottom_points }
const wall = await api('POST', `/walls/create?propertyId=${P}`, { token, body: lines })
const q = (l, a, b) => ({ label: l, lengthMeters: 5, topLeft: [a, 0], bottomLeft: [a, 1], topRight: [b, 0], bottomRight: [b, 1] })
await api('PUT', `/walls/save-cells?propertyId=${P}&wallId=${wall.id}`, { token, body: [q('A1', 0, 0.5), q('A2', 0.5, 1)] })
await api('PUT', `/walls/update?propertyId=${P}&wallId=${wall.id}`, { token, body: { ...lines, laserGridId: grid.id, cameraGridRow: 3, cameraGridCol: 0 } })
const cells = (await api('GET', `/walls/get?propertyId=${P}&wallId=${wall.id}`, { token })).cells
for (const [i, c] of cells.entries()) await api('PUT', `/walls/set-cell-route?propertyId=${P}&wallId=${wall.id}&cellId=${c.id}`, { token, body: [{ row: 1, col: i }] })
const alerts = async () => (await api('GET', `/alerts/list?propertyId=${P}&pageSize=50`, { token })).items

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } })
const page = await browser.newPage(); const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const wait = (fn, ms = 15000, ...a) => page.waitForFunction(fn, { timeout: ms, polling: 200 }, ...a).then(() => true, () => false)
const text = (n, ms) => wait((s) => document.body.innerText.toLowerCase().includes(s.toLowerCase()), ms, n)
const click = async (sel, label) => { if (!await wait((s, l) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().includes(l) && !e.disabled), 10000, sel, label)) throw new Error(`no ${sel} "${label}"`); await page.evaluate((s, l) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().includes(l) && !e.disabled).click(), sel, label) }
const nav = async (l) => { await click('nav.nav a', l); await sleep(400) }
const previewLive = (ms) => wait(() => { const v = document.querySelector('[data-live-detection=live] img.live'); return v && v.naturalWidth > 0 }, ms)
let worker = null; let log = ''
try {
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type=email]')
  await page.type('input[type=email]', email); await page.type('input[type=password]', password); await click('button', 'Sign In'); await text('Live Yard')
  check(await wait(() => document.querySelector('[data-testid=live-pill]')?.textContent.trim() === 'Live', 8000), 'top bar: shows Live right after signing in')
  await nav('Live detection'); check(await text('No wall is being watched'), 'live page: says nothing is watched before activation')
  await nav('Settings'); await click('a', 'Automatic response')
  check(await text('Running'), 'response: the model is shown as running')
  await page.waitForFunction(() => [...document.querySelectorAll('.field label')].some((l) => l.textContent.includes('Raise an alarm')), { timeout: 8000 })
  const shown = await page.evaluate(() => [...document.querySelectorAll('select')].map((s) => `${s.closest('.field')?.querySelector('label')?.textContent ?? '(no label)'} = ${s.value}`))
  console.log('     dropdowns on the page:', shown.join(' ; '))
  check(shown.some((x) => x.startsWith('Raise an alarm') && x.endsWith('= 85')), 'response: the confidence is the default 85%')
  await click('button', 'Activate'); check(await text('Deactivate'), 'response: Activate switches the wall on')
  const key = JSON.parse(fs.readFileSync(`${V}/02-backend/backend/AeroSentry.Api/appsettings.Local.json`)).Worker.ApiKey
  const jobs = await (await fetch(`${API}/worker/get-jobs`, { headers: { 'X-Worker-Key': key } })).json()
  check(jobs.length === 1 && jobs[0].threshold === 0.85, `the backend watches with threshold ${jobs.map((j) => j.threshold).join(', ')} (${jobs.length} wall)`)
  await nav('Live detection')
  check(await text('worker', 15000), 'live page: before the worker runs it says what is missing')
  worker = spawn(`${V}/04-web-app/start-worker.sh`, ['--report-seconds', '15'], { stdio: ['ignore', 'pipe', 'pipe'] })
  worker.stdout.on('data', (d) => (log += d)); worker.stderr.on('data', (d) => (log += d))
  const t0 = Date.now()
  check(await previewLive(30000), 'live page: the worker\'s picture appears by itself')
  const first = await page.evaluate(() => document.querySelector('[data-live-detection] img.live').src)
  await sleep(1500); check(await page.evaluate(() => document.querySelector('[data-live-detection] img.live').src) !== first, 'live page: the picture keeps changing')
  check(await text('INC-', 60000), `live page: the first climb raises an incident shown without refresh (${((Date.now() - t0) / 1000).toFixed(0)} s after the worker started; the climb begins at about 15 s)`)
  await sleep(1500); await page.screenshot({ path: `${OUT}/15-live-alarm.png` })
  check(await page.waitForSelector('.toast', { timeout: 8000 }).then(() => true, () => false), 'a pop-up announces the incident')
  let list = await alerts(); check(list.length === 1 && !!list[0].cellLabel, `one incident saved, with a cell (${list.map((a) => `${a.incidentCode} ${a.cellLabel} ${(a.probability * 100).toFixed(0)}%`).join(', ')})`)
  await click('a', list[0].incidentCode)
  check(await text('Live now') && await previewLive(15000), 'incident page: "Live now" shows the wall live')
  check(await page.waitForSelector('img[alt="The moment of the alarm"]', { timeout: 8000 }).then(() => true, () => false), 'incident page: the picture of the alarm moment is shown')
  await click('button', 'I am on it'); check(await text('Acknowledged'), 'incident: "I am on it" -> Acknowledged')
  await nav('Incidents')
  const before = await page.evaluate(() => new Set(document.body.innerText.match(/INC-\d+/g)).size)
  check(await wait((n) => new Set(document.body.innerText.match(/INC-\d+/g)).size > n, 75000, before), 'a SECOND climb, after the empty pause, raises a SECOND incident on the open screen')
  list = await alerts(); check(list.length === 2 && list.every((a) => a.cellLabel), `two incidents saved, both with a cell (${list.map((a) => `${a.incidentCode} ${a.cellLabel}`).join(', ')})`)
  const events = await api('GET', `/detection/list-events?propertyId=${P}&wallId=${wall.id}`, { token }); const rows = Array.isArray(events) ? events : events.items
  check(rows.length === 2 && rows.every((e) => e.timestampSeconds > 5), `the worker's frame times arrive (alarms at ${rows.map((e) => e.timestampSeconds.toFixed(1)).join(' s, ')} s into the stream; they were all 0 before)`)
  await nav('Live detection'); check(await previewLive(15000), 'live page: still live after moving between pages')
  worker.kill('SIGINT'); await sleep(500)
  check(await wait(() => !!document.querySelector('[data-live-detection=waiting]'), 25000), 'live page: when the worker stops, it stops claiming to be live')
  await nav('Settings'); await click('a', 'Automatic response'); await click('button', 'Deactivate'); check(await text('Activate'), 'response: Deactivate switches it off')
  await nav('Live detection'); check(await text('No wall is being watched'), 'live page: nothing is watched after deactivation')
  check(problems.length === 0, `no page errors ${problems.slice(0, 3).join(' | ')}`)
} catch (e) { check(false, `unexpected: ${e.message}`); await page.screenshot({ path: `${OUT}/15-live-failure.png` }) } finally {
  worker?.kill('SIGINT')
  await api('POST', `/detection/stop?propertyId=${P}&wallId=${wall.id}`, { token }).catch(() => {})
  await api('DELETE', `/walls/delete?propertyId=${P}&wallId=${wall.id}`, { token }).catch(() => {})
  fs.writeFileSync(`${V}/04-web-app/verify/live_worker.log`, log)
  await browser.close()
}
console.log(`failures: ${failures}`); process.exit(failures ? 1 : 0)
