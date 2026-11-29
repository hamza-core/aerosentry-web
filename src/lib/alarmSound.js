// The alarm: a two-tone siren made by the browser itself (Web Audio), so there is no sound file and nothing to download.
// On a phone it also vibrates, where the browser can.
//
// Browsers do not let a page make sound until the person has clicked or pressed a key on it (for example after the page
// was reloaded). `unlock` is called on every click and key press; `isBlocked` says when that is still needed.

export const LONGEST_SECONDS = 30

let context = null
let siren = null                 // what is playing now: { oscillator, timer, buzz }
const listeners = new Set()
const tell = () => listeners.forEach((f) => f())

function audio() {
  if (context) return context
  const Context = window.AudioContext || window.webkitAudioContext
  if (!Context) return null
  context = new Context()
  context.onstatechange = tell
  return context
}

export const isBlocked = () => { const c = audio(); return !!c && c.state !== 'running' }
export const onSoundChange = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
export function unlock() {
  const c = audio()
  if (c && c.state !== 'running') c.resume().then(tell).catch(() => {})
}

export function startAlarm() {
  stopAlarm()
  const c = audio()
  if (!c) return
  unlock()
  const oscillator = c.createOscillator()
  const volume = c.createGain()
  oscillator.type = 'square'
  volume.gain.value = 0.18
  // 960 Hz and 720 Hz, a quarter of a second each, for the whole length of the alarm.
  for (let step = 0; step < LONGEST_SECONDS * 4; step++) oscillator.frequency.setValueAtTime(step % 2 ? 720 : 960, c.currentTime + step * 0.25)
  oscillator.connect(volume).connect(c.destination)
  oscillator.start()
  const buzz = setInterval(() => navigator.vibrate?.(600), 1500)
  navigator.vibrate?.(600)
  siren = { oscillator, buzz, timer: setTimeout(stopAlarm, LONGEST_SECONDS * 1000) }
}

export function stopAlarm() {
  if (!siren) return
  const { oscillator, buzz, timer } = siren
  siren = null
  clearTimeout(timer)
  clearInterval(buzz)
  navigator.vibrate?.(0)
  try { oscillator.stop() } catch { /* already stopped */ }
  oscillator.disconnect()
}
