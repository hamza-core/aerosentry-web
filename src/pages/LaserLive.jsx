import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTitle } from '../components/Layout'
import LaserGridLive from '../components/LaserGridLive'
import { Badge, Card, Empty, ErrorText, KV, PageHeader, PageSkeleton, Segmented } from '../components/ui'
import { useSession } from '../state/session'
import { useLoad } from '../lib/hooks'
import { perimeterService } from '../services/perimeterService'
import { LASER_STATE } from '../network/alertLive'
import { formatTime } from '../lib/format'
import { droneStatusText, useLiveDrones } from './Drones'

const CORNER_TEXT = { TopLeft: 'top-left', TopRight: 'top-right', BottomLeft: 'bottom-left', BottomRight: 'bottom-right' }

// The live laser grid: the drone has no GPS, so it flies THROUGH the laser grid and cuts a beam each time it crosses one.
// The backend counts those crossings and works out which cell the drone is in. Pushed by the server ("LaserState").
export default function LaserLive() {
  useTitle('Laser grid')
  const { isAdmin, property } = useSession()
  const grids = useLoad(() => perimeterService.listGrids(property.id), [property.id])
  const [gridId, setGridId] = useState(null)

  // choose the first grid with real lasers (or just the first grid)
  useEffect(() => {
    const list = grids.data || []
    if (list.length && !list.some((g) => g.id === gridId)) setGridId((list.find((g) => g.deviceId) || list[0]).id)
  }, [grids.data, gridId])

  if (grids.loading && !grids.data) return <PageSkeleton rows={3} />
  const list = grids.data || []
  return (
    <>
      <PageHeader title="Laser grid" subtitle="Live position of anyone crossing the laser beams, counted from the drone's starting corner" />
      <ErrorText message={grids.error} />
      {list.length === 0 ? (
        <Card><Empty icon="grid" title="No laser grids yet" action={isAdmin ? <Link to="/perimeter" className="btn">Add a laser grid</Link> : null}>
          Add a laser grid on the Perimeter page, and enter the Device ID of its ESP32.
        </Empty></Card>
      ) : (
        <>
          {list.length > 1 ? <div style={{ marginBottom: 16 }}><Segmented options={list.map((g) => ({ value: g.id, label: g.name }))} value={gridId} onChange={setGridId} /></div> : null}
          {gridId ? <GridPanel key={gridId} propertyId={property.id} gridId={gridId} isAdmin={isAdmin} /> : null}
        </>
      )}
    </>
  )
}

function GridPanel({ propertyId, gridId, isAdmin }) {
  const live = useLoad(() => perimeterService.laserLive(propertyId, gridId), [gridId])
  const cuts = useLoad(() => perimeterService.laserCuts(propertyId, gridId), [gridId])
  const [, tick] = useState(0)
  const drones = useLiveDrones(propertyId)
  const myDrones = drones.list.filter((d) => d.laserGridId === gridId)

  // The server pushes every change. Also reload the log when a new cut arrives.
  useEffect(() => {
    const onState = (e) => {
      if (e.detail.gridId !== gridId) return
      live.setData(e.detail)
      if (e.detail.cutX.length || e.detail.cutY.length) cuts.reload({ quiet: true })
    }
    window.addEventListener(LASER_STATE, onState)
    return () => window.removeEventListener(LASER_STATE, onState)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridId])

  // keep "last seen ... s ago" fresh
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])

  const state = live.data
  if (!state) return live.error ? <ErrorText message={live.error} /> : <PageSkeleton rows={2} />

  const seen = state.lastSeenUtc ? Math.max(0, Math.round((Date.now() - new Date(state.lastSeenUtc).getTime()) / 1000)) : null
  // Where the DRONE is, counted from the beams it crossed (forward = +1 cell, the same beam again = back). A number is null
  // until a beam of that axis was crossed: the drone is still in cell 0 (home) on that axis.
  const droneX = state.droneX === null || state.droneX === undefined ? 0 : state.droneX
  const droneY = state.droneY === null || state.droneY === undefined ? 0 : state.droneY
  const where = `cell (${droneX},${droneY})${droneX === 0 && droneY === 0 ? ' · home' : ''}`
  const realDrones = myDrones.filter((d) => !d.isSimulated)

  return (
    <div className="laser-layout">
      <Card title={state.gridName}
        sub={`${state.columns} × ${state.rows} beams, ${state.squareSizeMeters} m apart · drone starts ${CORNER_TEXT[state.originCorner]}`}
        actions={state.deviceId
          ? <Badge tone={state.online ? 'ok' : 'bad'} dot>{state.online ? 'Lasers online' : 'Lasers offline'}</Badge>
          : <Badge tone="grey">No ESP32 linked</Badge>}>
        <LaserGridLive state={state} drones={myDrones.map((d) => d.status)} />
        <div className="laser-legend">
          <span><i className="lg-origin" /> Drone home cell (0,0)</span>
          <span><i className="lg-beam" /> Beam fine</span>
          <span><i className="lg-cut" /> Beam cut</span>
          <span><i className="lg-drone" /> Drone</span>
        </div>
      </Card>

      <div className="stack">
        <Card title="Drone position (counted from the lasers)">
          <div className="laser-position">{where}</div>
          <p className="footnote">The middle of that cell is {state.droneXMeters ?? 0.5 * state.squareSizeMeters} m and {state.droneYMeters ?? 0.5 * state.squareSizeMeters} m from the drone's corner.</p>
          <KV items={[
            ['Last move', state.lastMove || '—'],
            ['Cut X beams', state.cutX.length ? state.cutX.map((x) => `x${x}`).join(', ') : 'none'],
            ['Cut Y beams', state.cutY.length ? state.cutY.map((y) => `y${y}`).join(', ') : 'none'],
            ['ESP32', state.deviceId ? `${state.deviceId} · ${seen === null ? 'never seen' : `last seen ${seen} s ago`}` : 'not linked'],
            ...myDrones.map((d) => [d.name, droneStatusText(d.status).label]),
          ]} />
          {drones.data && realDrones.length === 0 ? (
            <p className="footnote">No REAL drone is tracked on this grid, so no marker follows the beams.{' '}
              {isAdmin ? <Link to="/drones">Add a drone on the Drones page and choose "Real drone"</Link> : 'Ask your administrator to add one.'}</p>
          ) : null}
        </Card>

        <Card title="Recent crossings" flush>
          {cuts.data?.length ? (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Time</th><th>Drone cell</th><th>Beams</th></tr></thead>
              <tbody>
                {cuts.data.map((c) => (
                  <tr key={c.id}>
                    <td>{formatTime(c.atUtc)}</td>
                    <td className="cell-main">{c.x !== null || c.y !== null ? `(${c.x === null ? 0 : c.x},${c.y === null ? 0 : c.y})` : '—'}</td>
                    <td>{[...c.cutX.map((x) => `x${x}`), ...c.cutY.map((y) => `y${y}`)].join(' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <Empty icon="grid" title="No crossings yet">When the drone crosses a beam it is listed here.</Empty>}
        </Card>
      </div>
    </div>
  )
}
