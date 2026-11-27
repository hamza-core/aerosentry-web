// SDP / RTSP with a REAL phone camera app: media server settings -> live video in the web app -> grab frame and mark ->
// worker through the media server -> live detection. Nobody has to move. Needs: start-fast.sh running (backend, model,
// media server), the web app, no other worker, and the phone:   PHONE=192.168.0.110:8080 SDP=/h264_ulaw.sdp node e2e/sdp.mjs
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
const WEB = 'http://localhost:5173', API = 'http://localhost:5078/api/v1', V = '/Users/ab/AeroSentry-Verified'
const [HOST, PORT] = (process.env.PHONE || '192.168.0.110:8080').split(':'), SDP = process.env.SDP || '/h264_ulaw.sdp'
const OUT = `${V}/04-web-app/verify/shots`, sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++ }
async function api(method, path, { token, body } = {}) {
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`); return text ? JSON.parse(text) : null
}
const yml = () => fs.readFileSync(`${V}/03-stream/media/mediamtx.yml`, 'utf8')
const KEY = JSON.parse(fs.readFileSync(`${V}/02-backend/backend/AeroSentry.Api/appsettings.Local.json`)).Worker.ApiKey
const email = `sdp${Date.now() % 1000000}@example.test`, password = 'Passw0rd!x'
await api('POST', '/auth/register', { body: { fullName: 'SDP Test', email, password, phoneNumber: '0' } })
const token = (await api('POST', '/auth/login', { body: { email, password } })).accessToken
const P = (await api('POST', '/properties/create', { token, body: { name: 'SDP Yard', address: 'x' } })).id
const cam = await api('POST', `/cameras/create?propertyId=${P}`, { token, body: { name: 'Phone SDP', sourceType: 'MobileApp', host: HOST, port: Number(PORT), streamPath: SDP } })
check(yml().includes(`cam-${cam.id}:`) && yml().includes(`source: "rtsp://${HOST}:${PORT}${SDP}"`), 'saving the camera writes it into the media server settings (rtsp)')

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1280, height: 900 } })
const page = await browser.newPage(); const problems = []; page.on('pageerror', (e) => problems.push(e.message))
let rtcCodes = []; page.on('response', (r) => { if (r.url().includes(':8889/') && r.request().method() === 'POST') rtcCodes.push(r.status()) })
const wait = (fn, ms = 15000, ...a) => page.waitForFunction(fn, { timeout: ms, polling: 250 }, ...a).then(() => true, () => false)
const text = (n, ms) => wait((s) => document.body.innerText.toLowerCase().includes(s.toLowerCase()), ms, n)
const click = async (sel, label) => { if (!await wait((s, l) => [...document.querySelectorAll(s)].some((e) => e.textContent.trim().includes(l) && !e.disabled), 12000, sel, label)) throw new Error(`no ${sel} "${label}"`); await page.evaluate((s, l) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().includes(l) && !e.disabled).click(), sel, label) }
const nav = async (l) => { await click('nav.nav a', l); await sleep(400) }
let PLAYER = 'webrtc'
async function videoPlays(what) {                         // the HLS <video> really plays: has a size and its clock moves
  const t0 = Date.now()
  const ready = await wait(() => { const v = document.querySelector('.video video'); return v && v.videoWidth > 0 && v.currentTime > 0.2 }, 45000)
  const a = ready ? await page.$eval('.video video', (v) => ({ w: v.videoWidth, h: v.videoHeight, t: v.currentTime, n: v.getVideoPlaybackQuality().totalVideoFrames, player: v.dataset.player })) : null
  const started = (Date.now() - t0) / 1000
  await sleep(6000); const n = ready ? await page.$eval('.video video', (v) => v.getVideoPlaybackQuality().totalVideoFrames).catch(() => 0) : 0
  check(ready && a.player === PLAYER && n - a.n > 30, `${what}: ${ready ? `${a.player} plays ${a.w}x${a.h}, started after ${started.toFixed(1)} s, ${n - a.n} new frames in 6 s` : 'did NOT start within 45 s'}`)
}
let worker = null, log = '', wall = null
try {
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type=email]')
  await page.type('input[type=email]', email); await page.type('input[type=password]', password); await click('button', 'Sign In'); await text('SDP Yard')
  await nav('Cameras'); await videoPlays('cameras page, live video through the media server'); await page.screenshot({ path: `${OUT}/16-sdp-camera.png` })
  await nav('Perimeter'); await click('a', 'Create wall')
  await page.waitForSelector('.field input'); await page.type('.field input', 'SDP wall'); await click('button', 'Next: annotate wall')
  await videoPlays('annotate screen, live video first')
  await click('button', 'Grab frame')
  check(await wait(() => document.querySelector('[data-testid=picker] img')?.naturalWidth > 0, 20000), 'annotate: Grab frame gives a still picture while the media server is reading the stream')
  const size = await page.$eval('[data-testid=picker] img', (i) => `${i.naturalWidth}x${i.naturalHeight}`)
  const tap = async (fx, fy) => { const el = await page.$('[data-testid=picker]'); await el.evaluate((e) => e.scrollIntoView({ block: 'start' })); await sleep(80); const b = await el.boundingBox(); await page.mouse.click(b.x + b.width * fx, Math.min(b.y + b.height * fy, 880)) }
  await tap(0.05, 0.55); await tap(0.95, 0.55); await click('button', 'Top edge done'); await tap(0.05, 0.9); await tap(0.95, 0.9); await click('button', 'Save wall and mark cells')
  check(await text('cell', 12000), `annotate: the wall is saved on the ${size} frame`)
  await sleep(800); wall = (await api('GET', `/walls/list?propertyId=${P}`, { token }))[0]
  const q = (l, a, b) => ({ label: l, lengthMeters: 5, topLeft: [a, 0.2], bottomLeft: [a, 0.5], topRight: [b, 0.2], bottomRight: [b, 0.5] })
  await api('PUT', `/walls/save-cells?propertyId=${P}&wallId=${wall.id}`, { token, body: [q('A1', 0.05, 0.5), q('A2', 0.5, 0.95)] })
  await api('POST', `/detection/start?propertyId=${P}&wallId=${wall.id}&threshold=0.85`, { token })
  const jobs = await (await fetch(`${API}/worker/get-jobs`, { headers: { 'X-Worker-Key': KEY } })).json()
  check(jobs.length === 1 && jobs[0].cameraSourceUrl.startsWith('rtsp://') && jobs[0].mediaSourceUrl === `rtsp://localhost:8554/cam-${cam.id}`, `worker job: camera address is rtsp, media address is the local media server (${jobs.length} job)`)
  worker = spawn(`${V}/04-web-app/start-worker.sh`, ['--report-seconds', '20'], { stdio: ['ignore', 'pipe', 'pipe'] })
  worker.stdout.on('data', (d) => (log += d)); worker.stderr.on('data', (d) => (log += d))
  await nav('Live detection'); await click('a, button', 'Live detection').catch(() => {}); await page.reload({ waitUntil: 'domcontentloaded' })
  check(await wait(() => { const v = document.querySelector('[data-live-detection=live] img.live'); return v && v.naturalWidth > 0 }, 45000), 'live detection: the worker\'s picture appears')
  await sleep(65000)
  check(log.includes(`from localhost:8554/cam-${cam.id}`) || log.includes(`rtsp://localhost:8554/cam-${cam.id}`), 'the worker reads through the media server, not the phone directly')
  const rates = [...log.matchAll(/camera ([\d.]+) fps \| sent ([\d.]+)\/s \| dropped (\d+) \| analysis (\d+) ms/g)].map((m) => ({ cam: +m[1], sent: +m[2], dropped: +m[3], ms: +m[4] }))
  console.log(`     worker reports (every 20 s): ${rates.map((r) => `camera ${r.cam} fps, sent ${r.sent}/s, ${r.ms} ms`).join(' | ')}`)
  const settled = rates.slice(1)
  check(settled.length > 0 && settled.reduce((a, r) => a + r.sent, 0) / settled.length >= 4, `after the start, the worker sends ${(settled.reduce((a, r) => a + r.sent, 0) / (settled.length || 1)).toFixed(1)} pictures a second to the model (target 5)`)
  check(await page.evaluate(() => !!document.querySelector('[data-live-detection=live]')), 'live detection: still live after a minute')
  await nav('Cameras'); await videoPlays('web video WHILE the worker is reading the same camera')
  // WebRTC blocked (its address unreachable): the page must change to HLS by itself
  await nav('Overview'); await page.setRequestInterception(true)
  const blockWebRtc = (r) => { if (r.url().includes(':8889/')) r.abort(); else r.continue() }
  page.on('request', blockWebRtc)
  PLAYER = 'hls'; await nav('Cameras'); await videoPlays('with WebRTC blocked, the HLS backup')
  await nav('Overview'); page.off('request', blockWebRtc); await page.setRequestInterception(false)
  // a mistyped address (one digit): the screen must name the address it is trying, and never claim to be live
  const wrongHost = HOST.replace(/^192/, '102') === HOST ? '10.255.255.1' : HOST.replace(/^192/, '102')
  await api('DELETE', `/walls/delete?propertyId=${P}&wallId=${wall.id}`, { token }).catch(() => {}); wall = null
  await api('PUT', `/cameras/update?propertyId=${P}&cameraId=${cam.id}`, { token, body: { name: 'Phone SDP', sourceType: 'MobileApp', host: wrongHost, port: Number(PORT), streamPath: SDP, isActive: true } })
  rtcCodes = []
  await sleep(2000); await page.reload({ waitUntil: 'domcontentloaded' }); await nav('Cameras')
  check(await text(`No video from ${wrongHost}:${PORT}${SDP}`, 40000), `wrong address ${wrongHost}: the screen says which address gives no video`)
  check(await page.evaluate(() => !document.querySelector('.video .live-badge')), 'wrong address: no LIVE badge')
  await sleep(15000); check(await page.$eval('.video video', (v) => v.dataset.player) === 'webrtc', 'wrong address: it keeps trying the low-delay player (does not drop to HLS)')
  await page.screenshot({ path: `${OUT}/17-sdp-wrong-address.png` })
  console.log(`     media server's answers to the WebRTC requests for the wrong address: ${rtcCodes.join(', ') || 'none yet'} | player now: ${await page.$eval('.video video', (v) => v.dataset.player)}`)
  // the address is corrected: the same open page must come back by itself, on the low-delay player
  await api('PUT', `/cameras/update?propertyId=${P}&cameraId=${cam.id}`, { token, body: { name: 'Phone SDP', sourceType: 'MobileApp', host: HOST, port: Number(PORT), streamPath: SDP, isActive: true } })
  await sleep(2000); await page.reload({ waitUntil: 'domcontentloaded' }); await nav('Cameras'); PLAYER = 'webrtc'; await videoPlays('address corrected')
  check(problems.length === 0, `no page errors ${problems.slice(0, 3).join(' | ')}`)
} catch (e) { check(false, `unexpected: ${e.message}`); await page.screenshot({ path: `${OUT}/16-sdp-failure.png` }) } finally {
  worker?.kill('SIGINT'); await sleep(1000); await browser.close()
  fs.writeFileSync(`${V}/04-web-app/verify/sdp_worker.log`, log)
  if (wall) { await api('POST', `/detection/stop?propertyId=${P}&wallId=${wall.id}`, { token }).catch(() => {}); await api('DELETE', `/walls/delete?propertyId=${P}&wallId=${wall.id}`, { token }).catch(() => {}) }
  await api('DELETE', `/cameras/delete?propertyId=${P}&cameraId=${cam.id}`, { token }).catch((e) => console.log(e.message))
  check(!yml().includes(`cam-${cam.id}:`), 'deleting the camera removes it from the media server settings')
}
console.log(`failures: ${failures}`); process.exit(failures ? 1 : 0)
