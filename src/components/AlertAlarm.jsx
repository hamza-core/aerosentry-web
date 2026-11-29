import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from './icons'
import { alertService } from '../services/alertService'
import { ALERTS_CHANGED } from '../network/alertLive'
import { createAlertWatcher, nextRinging } from '../lib/alarmRules'
import { isBlocked, onSoundChange, startAlarm, stopAlarm, unlock } from '../lib/alarmSound'

// A new intruder alert: a pop-up on top of every screen, and the siren. It stays until it is opened or dismissed (the
// siren stops by itself after 30 seconds). Works while this page is open; it watches the selected property.
export default function AlertAlarm({ propertyId }) {
  const navigate = useNavigate()
  const [ringing, setRinging] = useState([])
  const [blocked, setBlocked] = useState(isBlocked)
  const current = useRef([])

  const show = useCallback((list) => { current.current = list; setRinging(list) }, [])
  const dismiss = useCallback(() => { show([]); stopAlarm() }, [show])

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
    return () => { stopped = true; window.removeEventListener(ALERTS_CHANGED, check); dismiss() }   // sign out, other property
  }, [propertyId, show, dismiss])

  // Any click or key press allows the sound.
  useEffect(() => {
    const off = onSoundChange(() => setBlocked(isBlocked()))
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    setBlocked(isBlocked())
    return () => { off(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [])

  const first = ringing[0]
  if (!first) {
    return blocked ? <button type="button" className="alarm-hint" data-testid="alarm-sound-off" onClick={unlock}>Alarm sound is off. Click here to turn it on.</button> : null
  }
  const open = () => { dismiss(); navigate(`/incidents/${first.id}`) }
  return (
    <div className="alarm" role="alertdialog" aria-label="Intruder alert" data-testid="alarm">
      <button type="button" className="alarm-open" onClick={open}>
        <Icon name="alert" width="28" height="28" />
        <span>
          <strong>Intruder alert</strong>
          <span>{first.wallName} · cell {first.cellLabel ?? 'outside the cells'} · {Math.round(first.probability * 100)}%</span>
          <small>{first.incidentCode}{ringing.length > 1 ? ` and ${ringing.length - 1} more` : ''} · Click to open</small>
          {blocked ? <small className="alarm-blocked">The browser is blocking the sound: click anywhere on this page.</small> : null}
        </span>
      </button>
      <button type="button" className="alarm-close" onClick={dismiss} aria-label="Dismiss and silence"><Icon name="x" width="20" height="20" /></button>
    </div>
  )
}
