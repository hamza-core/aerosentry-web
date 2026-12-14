import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTitle } from '../components/Layout'
import LaserGridLive from '../components/LaserGridLive'
import { Badge, Button, Card, Confirm, Dialog, Empty, ErrorText, Field, KV, Notice, PageHeader, PageSkeleton, TextField } from '../components/ui'
import { useSession } from '../state/session'
import { useAction, useLoad } from '../lib/hooks'
import { droneService } from '../services/droneService'
import { perimeterService } from '../services/perimeterService'
import { DRONE_STATUS, LASER_STATE } from '../network/alertLive'
import { formatTime } from '../lib/format'

// What a drone is doing, in words, and the badge colour.
export function droneStatusText(d) {
  if (d.status === 'Navigating') return { label: `Flying to cell (${d.targetX},${d.targetY})`, tone: 'warn' }
  if (d.status === 'Arrived') return { label: `Over cell (${d.countX},${d.countY})`, tone: 'bad' }
  if (d.status === 'Returning') return { label: 'Returning home', tone: 'warn' }
  return { label: 'Docked at home', tone: 'ok' }
}

// Keeps a list of drones up to date with the server's "DroneStatusChanged" pushes.
export function useLiveDrones(propertyId) {
  const drones = useLoad(() => droneService.list(propertyId), [propertyId])
  const [live, setLive] = useState({})
  useEffect(() => {
    const onStatus = (e) => setLive((all) => ({ ...all, [e.detail.droneId]: e.detail }))
    window.addEventListener(DRONE_STATUS, onStatus)
    return () => window.removeEventListener(DRONE_STATUS, onStatus)
  }, [])
  const list = (drones.data || []).map((d) => ({ ...d, status: live[d.id] || d.status }))
  return { ...drones, list }
}

// Drones (Feature 8). For now the backend flies a SIMULATED drone over the laser grid: it takes off by itself when the
// lasers see a person, flies to that square, follows the person, and flies home when the beams are clear.
export default function Drones() {
  useTitle('Drones')
  const { isAdmin, property } = useSession()
  const drones = useLiveDrones(property.id)
  const grids = useLoad(() => perimeterService.listGrids(property.id), [property.id])
  const [adding, setAdding] = useState(false)

  if ((drones.loading && !drones.data) || (grids.loading && !grids.data)) return <PageSkeleton rows={3} />
  const gridList = grids.data || []
  return (
    <>
      <PageHeader title="Drones" subtitle="Flies to the cell mapped to a wall section, without GPS"
        actions={<>{isAdmin && gridList.length ? <Button icon="plus" onClick={() => setAdding(true)}>Add drone</Button> : null}</>} />
      <Notice title="How the drone finds its way (no GPS)">
        The drone flies through the laser grid and cuts a beam each time it crosses one. Counting those beams gives its cell:
        crossing a beam moves it one cell on, cutting the same beam again means it moved back. When a camera raises an alert at a
        wall section (A1, A2 ...), the drone is sent to the grid cells mapped to that section. A <b>real</b> drone is tracked
        only by the lasers (a hand or an object cutting the beams stands in for it while testing). A <b>simulated</b> drone is
        flown by the server. You can also send a drone to a cell by clicking the grid, or call it back.
      </Notice>
      <ErrorText message={drones.error || grids.error} />

      {gridList.length === 0 ? (
        <Card><Empty icon="grid" title="Add a laser grid first" action={isAdmin ? <Link to="/perimeter" className="btn">Go to Perimeter</Link> : null}>
          A drone flies over a laser grid: it waits at the grid's drone corner and is sent to the cells mapped to a wall section.
        </Empty></Card>
      ) : drones.list.length === 0 ? (
        <Card><Empty icon="drone" title="No drone yet" action={isAdmin ? <Button onClick={() => setAdding(true)}>Add a drone</Button> : null}>
          Add a drone and choose the laser grid it flies over.
        </Empty></Card>
      ) : drones.list.map((d) => <DronePanel key={d.id} drone={d} propertyId={property.id} isAdmin={isAdmin} onRemoved={() => drones.reload({ quiet: true })} />)}

      {adding ? <AddDroneDialog propertyId={property.id} grids={gridList} suggestedName={`Drone ${drones.list.length + 1}`}
        onClose={() => setAdding(false)} onCreated={() => { setAdding(false); drones.reload({ quiet: true }) }} /> : null}
    </>
  )
}

function DronePanel({ drone, propertyId, isAdmin, onRemoved }) {
  const s = drone.status
  const laser = useLoad(() => perimeterService.laserLive(propertyId, drone.laserGridId), [drone.laserGridId])
  const flights = useLoad(() => droneService.flights(propertyId, drone.id, 10), [drone.id])
  const { run, busy, error } = useAction()
  const [deleting, setDeleting] = useState(false)

  // the grid's beams live, and the flight list when a flight starts or ends
  useEffect(() => {
    const onLaser = (e) => { if (e.detail.gridId === drone.laserGridId) laser.setData(e.detail) }
    window.addEventListener(LASER_STATE, onLaser)
    return () => window.removeEventListener(LASER_STATE, onLaser)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drone.laserGridId])
  useEffect(() => { flights.reload({ quiet: true }) }, [s.flightId, s.status === 'Arrived']) // eslint-disable-line react-hooks/exhaustive-deps

  const text = droneStatusText(s)
  const sendTo = (x, y) => run(() => droneService.dispatch(propertyId, drone.id, x, y))
  const atHome = s.status === 'Idle'

  return (
    <div className="drone-grid" style={{ marginBottom: 16 }}>
      <Card title={drone.name} sub={`Flies over ${drone.laserGridName} · click a cell to send it there`}
        actions={<Badge tone={text.tone} dot>{text.label}</Badge>}>
        {laser.data ? <LaserGridLive state={laser.data} drones={[s]} onPickCell={sendTo} /> : <PageSkeleton rows={2} />}
        <div className="btn-row" style={{ marginTop: 12 }}>
          <Button variant="secondary" busy={busy} disabled={atHome} onClick={() => run(() => droneService.recall(propertyId, drone.id))}>Return home</Button>
          {isAdmin ? <Button variant="danger-ghost" icon="trash" onClick={() => setDeleting(true)}>Remove</Button> : null}
        </div>
        <ErrorText message={error} />
      </Card>

      <div className="stack">
        <Card title="Live status">
          <KV items={[
            ['State', text.label],
            ['Beams crossed', `X ${s.countX} · Y ${s.countY}${s.lastCrossed && !atHome ? ` (last: ${s.lastCrossed})` : ''}`],
            ['Cell', atHome ? '(0,0), at home' : `(${s.countX},${s.countY}) · ${s.xMeters} m, ${s.yMeters} m from home`],
            ['Target cell', s.targetX !== null && s.targetX !== undefined ? `(${s.targetX},${s.targetY})` : 'none'],
            ['Drone', drone.isSimulated ? 'Simulated by the server' : 'Real: tracked by the lasers'],
          ]} />
        </Card>
        <Card title="Flight log" flush>
          {flights.data?.length ? (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Started</th><th>Why</th><th>Target</th><th>Result</th></tr></thead>
              <tbody>
                {flights.data.map((f) => (
                  <tr key={f.id}>
                    <td>{formatTime(f.startedAtUtc)}</td>
                    <td>{f.trigger === 'Laser' ? 'Lasers saw a person' : 'Sent by hand'}</td>
                    <td className="cell-main">({f.targetX},{f.targetY}){f.followedMoves ? ` +${f.followedMoves} moves` : ''}</td>
                    <td>{f.result ? <Badge tone={f.result === 'Completed' ? 'ok' : 'grey'}>{f.result}</Badge> : <Badge tone="warn">Flying</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <Empty icon="drone" title="No flights yet">Every flight is listed here.</Empty>}
        </Card>
      </div>

      {deleting ? <Confirm title={`Remove ${drone.name}?`} message="The drone and its flight log are removed from this property." danger confirmLabel="Remove"
        busy={busy} onCancel={() => setDeleting(false)}
        onConfirm={async () => { const ok = await run(async () => { await droneService.remove(propertyId, drone.id); return true }); if (ok) onRemoved() }} /> : null}
    </div>
  )
}

function AddDroneDialog({ propertyId, grids, suggestedName, onClose, onCreated }) {
  const [name, setName] = useState(suggestedName)
  const [gridId, setGridId] = useState((grids.find((g) => g.deviceId) || grids[0]).id)
  const [real, setReal] = useState(false)
  const { run, busy, error } = useAction()

  async function submit(e) {
    e.preventDefault()
    const drone = await run(() => droneService.create(propertyId, { name: name.trim(), laserGridId: gridId, isSimulated: !real }))
    if (drone) onCreated(drone)
  }

  return (
    <Dialog title="Add drone" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <TextField label="Name" value={name} onChange={setName} autoFocus />
        <Field label="Laser grid it flies over">
          <select value={gridId} onChange={(e) => setGridId(e.target.value)}>
            {grids.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.columns} × {g.rows})</option>)}
          </select>
        </Field>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} />
          Real drone: its position comes from the lasers it cuts
        </label>
        <p className="footnote">The drone waits at the grid's drone corner, cell (0,0). {real
          ? 'A real drone (or a hand / object cutting the beams while you test) is tracked only by the laser beams it crosses.'
          : 'A simulated drone is flown by the server: it counts the beams it crosses by itself.'}</p>
        <ErrorText message={error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={busy}>Add drone</Button>
        </div>
      </form>
    </Dialog>
  )
}
