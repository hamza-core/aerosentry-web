import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from './icons'
import { alertService } from '../services/alertService'
import { ALERTS_CHANGED } from '../network/alertLive'
import { createAlertWatcher, nextRinging } from '../lib/alarmRules'
import { isBlocked, onSoundChange, startAlarm, stopAlarm, unlock } from '../lib/alarmSound'

// New intruder alerts: pop-ups on top of every screen, and the siren. EVERY waiting alert has its own pop-up, and it
// stays until it is opened or closed (or somebody takes the alert). Opening or closing one silences the siren and keeps
// the others on screen; a newer alert starts the siren again. The siren also stops by itself after 30 seconds.
// Works while this page is open; it watches the selected property.
export default function AlertAlarm({ propertyId }) {
  const navigate = useNavigate()
  const [ringing, setRinging] = useState([])
  const [blocked, setBlocked] = useState(isBlocked)
  const current = useRef([])

  const show = useCallback((list) => { current.current = list; setRinging(list) }, [])
  const dismissAll = useCallback(() => { show([]); stopAlarm() }, [show])
  // Removes ONE pop-up. The alert itself is not changed: it stays on the Incidents page.
  const dismiss = (id) => { show(current.current.filter((a) => a.id !== id)); stopAlarm() }

  useEffect(() => {
    if (!propertyId) return undefined
    const watch = createAlertWatcher()
    let stopped = false
    let asked = 0
    const check = async () => {
      const mine = ++asked
      let open
      try { open = (await alertService.list({ propertyId, status: 'New', pageSize: 100 })).items } catch { return }
      if (stopped || mine !== asked) return                      // an older answer must not undo a newer one
      const fresh = watch(open)
      const before = current.current
      const next = nextRinging(before, fresh, open)
      if (next.map((a) => a.id).join() !== before.map((a) => a.id).join()) show(next)
      if (fresh.length > 0) startAlarm()
      else if (next.length === 0 && before.length > 0) stopAlarm()
    }
    check()
    // Fired when the server pushes a new or changed alert, and after the live connection comes back.
    window.addEventListener(ALERTS_CHANGED, check)
    return () => { stopped = true; window.removeEventListener(ALERTS_CHANGED, check); dismissAll() }   // sign out, other property
  }, [propertyId, show, dismissAll])

  // Any click or key press allows the sound.
  useEffect(() => {
    const off = onSoundChange(() => setBlocked(isBlocked()))
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    setBlocked(isBlocked())
    return () => { off(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [])

  if (ringing.length === 0) {
    return blocked ? <button type="button" className="alarm-hint" data-testid="alarm-sound-off" onClick={unlock}>Alarm sound is off. Click here to turn it on.</button> : null
  }
  const open = (id) => { dismiss(id); navigate(`/incidents/${id}`) }
  return (
    <div className="alarm-stack" role="alertdialog" aria-label="Intruder alerts" data-testid="alarm">
      {ringing.length > 1 ? (
        <div className="alarm-summary">
          <strong>{ringing.length} intruder alerts</strong>
          <button type="button" className="alarm-close-all" onClick={dismissAll}>Close all</button>
        </div>
      ) : null}
      {blocked ? <div className="alarm-summary">The browser is blocking the sound: click anywhere on this page.</div> : null}
      {ringing.map((alert) => (
        <div className="alarm" key={alert.id} data-testid="alarm-card">
          <button type="button" className="alarm-open" onClick={() => open(alert.id)}>
            <Icon name="alert" width="28" height="28" />
            <span>
              <strong>Intruder alert</strong>
              <span>{alert.wallName} · cell {alert.cellLabel ?? 'outside the cells'} · {Math.round(alert.probability * 100)}%</span>
              <small>{alert.incidentCode} · {alert.cameraName} · {new Date(alert.createdAtUtc).toLocaleTimeString()} · Click to open</small>
            </span>
          </button>
          <button type="button" className="alarm-close" onClick={() => dismiss(alert.id)} aria-label={`Close the pop-up of ${alert.incidentCode}`}><Icon name="x" width="20" height="20" /></button>
        </div>
      ))}
    </div>
  )
}
