// The intruder alarm in a real Chrome, with REAL alerts (camera frames through the backend and the model).
// Needs: backend + model running, the web app on :5173, no worker.  FRAMES_DIR=... WALL_FILE=... node e2e/alarm.mjs
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const WEB = process.env.WEB_URL || 'http://localhost:5173', API = process.env.API_URL || 'http://localhost:5078/api/v1'
const FRAMES = process.env.FRAMES_DIR, WALL = JSON.parse(fs.readFileSync(process.env.WALL_FILE, 'utf8')), OUT = process.env.SHOT_DIR
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function api(method, path, { token, body, form } = {}) {
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: form ?? (body ? JSON.stringify(body) : undefined) })
  const t = await res.text(); if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null
}
const email = `alarm${Date.now() % 1000000}@example.test`, password = 'Passw0rd!x'
await api('POST', '/auth/register', { body: { fullName: 'Alarm Test', email, password, phoneNumber: '0' } })
const token = (await api('POST', '/auth/login', { body: { email, password } })).accessToken
const P = (await api('POST', '/properties/create', { token, body: { name: 'Alarm Yard', address: 'x' } })).id
const cam = (await api('POST', `/cameras/create?propertyId=${P}`, { token, body: { name: 'Cam', sourceType: 'MobileApp', host: '127.0.0.1', port: 1, streamPath: '/video' } })).id
const W = (await api('POST', `/walls/create?propertyId=${P}`, { token, body: { name: 'Alarm wall', cameraId: cam, ...WALL } })).id
await api('PUT', `/walls/save-cells?propertyId=${P}&wallId=${W}`, { token, body: [{ label: 'B1', lengthMeters: 10, topLeft: [0, 0], bottomLeft: [0, 1], topRight: [1, 0], bottomRight: [1, 1] }] })
const index = JSON.parse(fs.readFileSync(`${FRAMES}/index.json`, 'utf8'))
async function makeAlert() {
  await api('POST', `/detection/start?propertyId=${P}&wallId=${W}&threshold=0.5`, { token })
  for (const f of index) {
    const form = new FormData()
    form.append('frame', new Blob([fs.readFileSync(`${FRAMES}/f_${String(f.i).padStart(5, '0')}.jpg`)], { type: 'image/jpeg' }), 'f.jpg')
    form.append('frameIndex', String(f.i)); form.append('timestampSeconds', String(f.t))
    const r = await api('POST', `/detection/send-frame?propertyId=${P}&wallId=${W}`, { token, form })
    if (r.alarmRaised) { await api('POST', `/detection/stop?propertyId=${P}&wallId=${W}`, { token }); return r }
  }
  throw new Error('the frames raised no alarm')
}
const newest = async () => (await api('GET', `/alerts/list?propertyId=${P}`, { token })).items[0]

async function open(blockSound) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 900 } })
  const page = await browser.newPage()
  const problems = []; page.on('pageerror', (e) => problems.push(e.message))
  // Automated Chrome counts the test's own commands as a person, so it never blocks sound. To see what the app does
  // when a browser does, pretend: audio stays 'suspended' until a real click or key press reaches the page.
  if (blockSound) await page.evaluateOnNewDocument(() => {
    let touched = false
    for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, (e) => { if (e.isTrusted) touched = true }, true)
    const proto = Object.getPrototypeOf(AudioContext.prototype)
    const real = Object.getOwnPropertyDescriptor(proto, 'state').get
    Object.defineProperty(AudioContext.prototype, 'state', { get() { return touched ? real.call(this) : 'suspended' } })
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = function () { return touched ? resume.call(this) : Promise.reject(new Error('blocked')) }
  })
  // count what the browser really plays
  await page.evaluateOnNewDocument(() => {
    window.__sound = { on: 0, contexts: [] }
    const start = OscillatorNode.prototype.start, stop = OscillatorNode.prototype.stop
    OscillatorNode.prototype.start = function (...a) { window.__sound.on++; window.__sound.contexts.push(this.context); return start.apply(this, a) }
    OscillatorNode.prototype.stop = function (...a) { window.__sound.on--; return stop.apply(this, a) }
  })
  const wait = (fn, ms = 10000, ...a) => page.waitForFunction(fn, { timeout: ms, polling: 100 }, ...a).then(() => true, () => false)
  const click = async (sel, label) => { await wait((s, l) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().includes(l) && !e.disabled), 10000, sel, label); const h = await page.evaluateHandle((s, l) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().includes(l) && !e.disabled), sel, label); await h.asElement().click() }
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type=email]')
  await page.type('input[type=email]', email); await page.type('input[type=password]', password); await click('button', 'Sign In')
  await wait(() => document.querySelector('[data-testid=live-pill]')?.textContent === 'Live', 15000)
  return { browser, page, wait, click, problems }
}
const shown = () => !!document.querySelector('[data-testid=alarm]')
// really audible = an oscillator is running AND the browser's audio clock is moving
const playing = async (page) => page.evaluate(async () => { const c = window.__sound.contexts.at(-1); if (window.__sound.on < 1 || !c || c.state !== 'running') return false; const t = c.currentTime; await new Promise((r) => setTimeout(r, 300)); return c.currentTime > t })
const quiet = (page) => page.evaluate(() => !document.querySelector('[data-testid=alarm]') && window.__sound.on === 0)

await makeAlert()                                       // already there before anybody signs in
let b = await open(false)
try {
  const { page, wait, click } = b
  await sleep(2500)
  check(await quiet(page), 'an alert that was there at sign-in stays quiet (number on Incidents only)')

  let t = Date.now(); await makeAlert()
  check(await wait(shown) && await playing(page), `new alert: pop-up shown and the siren is playing (${((Date.now() - t) / 1000).toFixed(1)} s including detection)`)
  check(await page.evaluate(() => { const x = document.querySelector('[data-testid=alarm]').innerText; return x.includes('Intruder alert') && x.includes('Alarm wall') && x.includes('B1') && x.includes('INC-') }), 'the pop-up says wall, cell and incident')
  if (OUT) await page.screenshot({ path: `${OUT}/17-alarm.png` })
  await page.click('.alarm-close'); await sleep(300)
  check(await quiet(page), 'the X button: pop-up gone and siren stopped')

  await page.goto(`${WEB}/settings/appearance`, { waitUntil: 'domcontentloaded' }); await wait(() => document.querySelector('[data-testid=live-pill]')?.textContent === 'Live', 15000)
  await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await sleep(500)
  await makeAlert(); const code = (await newest()).incidentCode
  const on = await wait(shown) && await playing(page)
  const onTop = await page.evaluate(() => { const r = document.querySelector('.alarm-open').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 40, r.y + r.height / 2)?.closest('[data-testid=alarm]') })
  check(on && onTop, 'on another page with the search window open: pop-up on top and clickable, siren playing')
  await page.keyboard.press('Escape')
  await page.click('.alarm-open'); await sleep(800)
  const now = await newest()
  check(await quiet(page) && page.url().endsWith(`/incidents/${now.id}`) && await wait((c) => document.body.innerText.includes(c), 5000, code), `clicking it opens ${code} and silences the siren`)

  await makeAlert(); const rang = await wait(shown) && await playing(page)
  await api('POST', `/alerts/acknowledge?alertId=${(await newest()).id}`, { token, body: {} })
  check(rang && await wait(() => !document.querySelector('[data-testid=alarm]') && window.__sound.on === 0, 8000), 'acknowledged on another device: the alarm stops by itself')

  await makeAlert(); await wait(shown); await makeAlert()
  check(await wait(() => document.querySelector('[data-testid=alarm]')?.innerText.includes('and 1 more'), 8000) && await page.evaluate(() => document.querySelectorAll('[data-testid=alarm]').length === 1 && window.__sound.on === 1), 'two new alerts: one pop-up ("and 1 more"), one siren')
  await sleep(31000)
  check(await page.evaluate(() => !!document.querySelector('[data-testid=alarm]') && window.__sound.on === 0), 'the siren stops by itself after 30 s, the pop-up stays')
  await page.click('.alarm-close')

  // missed while the connection was down: it still rings when the connection is back
  await page.setOfflineMode(true); await sleep(500)
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await makeAlert(); await sleep(1000)
  await page.setOfflineMode(false)
  await page.evaluate(() => window.dispatchEvent(new Event('aerosentry:alerts-changed')))   // what the reconnect fires
  check(await wait(shown, 20000) && await playing(page), 'an alert missed during a connection gap rings when the list is read again')
  await page.click('.alarm-close')

  await makeAlert(); await wait(shown)
  await page.click('[data-testid=user-menu]'); await click('.menu button', 'Sign out'); await sleep(1000)
  check(await quiet(page), 'signing out while ringing silences it')
  check(b.problems.length === 0, `no page errors ${b.problems.join(' | ')}`)
  await b.browser.close()

  // a reloaded page that nobody has clicked: the browser blocks sound, and the app must say so
  b = await open(true)                // signing in clicks and types, so the reload below starts untouched again
  await b.page.reload({ waitUntil: 'domcontentloaded' })
  await b.wait(() => document.querySelector('[data-testid=live-pill]')?.textContent === 'Live', 15000)
  const hint = await b.wait(() => !!document.querySelector('[data-testid=alarm-sound-off]'), 5000)
  check(hint, 'after a reload with no click the app says the alarm sound is off')
  await makeAlert()
  check(await b.wait(shown) && await b.page.evaluate(() => document.querySelector('[data-testid=alarm]').innerText.includes('blocking the sound')), 'an alert then still pops up and says how to get sound')
  await b.page.mouse.click(300, 600); await sleep(600)
  check(await playing(b.page), 'one click on the page and the siren is heard')
  check(b.problems.length === 0, `no page errors ${b.problems.join(' | ')}`)
} catch (e) {
  check(false, `unexpected: ${e.message}`)
} finally {
  await b.browser.close()
  await api('DELETE', `/walls/delete?propertyId=${P}&wallId=${W}`, { token }).catch(() => {})
  await api('DELETE', `/cameras/delete?propertyId=${P}&cameraId=${cam}`, { token }).catch(() => {})
  await api('DELETE', `/properties/delete?propertyId=${P}`, { token }).catch((e) => console.log('cleanup:', e.message))
}
console.log(`failures: ${failures}`)
process.exit(failures ? 1 : 0)
