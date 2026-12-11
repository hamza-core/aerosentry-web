import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTitle } from '../components/Layout'
import LaserGridLive from '../components/LaserGridLive'
import { Badge, Button, Card, Empty, ErrorText, KV, PageHeader, PageSkeleton, Segmented } from '../components/ui'
import { useSession } from '../state/session'
import { useLoad, useAction } from '../lib/hooks'
import { perimeterService } from '../services/perimeterService'
import { LASER_STATE } from '../network/alertLive'
import { formatTime } from '../lib/format'
import { droneStatusText, useLiveDrones } from './Drones'

const CORNER_TEXT = { TopLeft: 'top-left', TopRight: 'top-right', BottomLeft: 'bottom-left', BottomRight: 'bottom-right' }

// The live laser grid: which beams are cut right now and where someone stands, pushed by the server ("LaserState").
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
  const { run, busy, error } = useAction()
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

  const simulate = (x, y) => run(async () => { live.setData(await perimeterService.simulateLaser(propertyId, gridId, [x], [y])) })
  // cut or restore ONE beam, keeping the others as they are
  const toggleBeam = (axis, n) => run(async () => {
    const flip = (list) => (list.includes(n) ? list.filter((v) => v !== n) : [...list, n])
    const cutX = axis === 'X' ? flip(state.cutX) : state.cutX
    const cutY = axis === 'Y' ? flip(state.cutY) : state.cutY
    live.setData(await perimeterService.simulateLaser(propertyId, gridId, cutX, cutY))
  })
  const clear = () => run(async () => { live.setData(await perimeterService.simulateLaser(propertyId, gridId, [], [])) })

  const seen = state.lastSeenUtc ? Math.max(0, Math.round((Date.now() - new Date(state.lastSeenUtc).getTime()) / 1000)) : null
  const where = state.points.length
    ? state.points.map((p) => `cell (${p.x},${p.y})`).join(' ')
    : state.cutX.length ? `column x${state.cutX.join(', x')} (no row yet)`
      : state.cutY.length ? `row y${state.cutY.join(', y')} (no column yet)` : 'Clear'

  return (
    <div className="laser-layout">
      <Card title={state.gridName}
        sub={`${state.columns} × ${state.rows} beams, ${state.squareSizeMeters} m apart · drone starts ${CORNER_TEXT[state.originCorner]}`}
        actions={state.deviceId
          ? <Badge tone={state.online ? 'ok' : 'bad'} dot>{state.online ? 'Lasers online' : 'Lasers offline'}</Badge>
          : <Badge tone="grey">No ESP32 linked</Badge>}>
        <LaserGridLive state={state} onPickCell={isAdmin ? simulate : undefined} intruderCells onPickBeam={isAdmin ? toggleBeam : undefined} drones={myDrones.map((d) => d.status)} />
        <div className="laser-legend">
          <span><i className="lg-origin" /> Drone home cell (0,0)</span>
          <span><i className="lg-beam" /> Beam fine</span>
          <span><i className="lg-cut" /> Beam cut</span>
          <span><i className="lg-person" /> Someone here</span>
        </div>
        {isAdmin ? (
          <div className="btn-row" style={{ marginTop: 12, alignItems: 'center' }}>
            <span className="footnote" style={{ margin: 0, flex: 1 }}>Test without the lasers: click a cell to put a person there (it cuts the two beams on that cell's far edges), or click one beam to cut / restore only that beam.</span>
            <Button variant="secondary" small busy={busy} onClick={clear}>Clear</Button>
          </div>
        ) : null}
        <ErrorText message={error} />
      </Card>

      <div className="stack">
        <Card title="Position">
          <div className={`laser-position ${state.points.length ? 'hot' : ''}`}>{where}</div>
          {state.points.map((p) => (
            <p key={`${p.x},${p.y}`} className="footnote">Cell ({p.x},{p.y}): its middle is {p.xMeters} m and {p.yMeters} m from the drone's corner.</p>
          ))}
          <KV items={[
            ['Cut X beams', state.cutX.length ? state.cutX.map((x) => `x${x}`).join(', ') : 'none'],
            ['Cut Y beams', state.cutY.length ? state.cutY.map((y) => `y${y}`).join(', ') : 'none'],
            ['ESP32', state.deviceId ? `${state.deviceId} · ${seen === null ? 'never seen' : `last seen ${seen} s ago`}` : 'not linked'],
            ['Source', state.simulated ? 'Simulated' : 'Lasers'],
            ...myDrones.map((d) => [d.name, droneStatusText(d.status).label]),
          ]} />
          {drones.data && myDrones.length === 0 ? (
            <p className="footnote">No drone flies over this grid, so nothing is sent when someone is found.{' '}
              {isAdmin ? <Link to="/drones">Add a drone on the Drones page</Link> : 'Ask your administrator to add one.'}</p>
          ) : null}
        </Card>

        <Card title="Recent cuts" flush>
          {cuts.data?.length ? (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Time</th><th>Position</th><th>Beams</th></tr></thead>
              <tbody>
                {cuts.data.map((c) => (
                  <tr key={c.id}>
                    <td>{formatTime(c.atUtc)}</td>
                    <td className="cell-main">{c.x !== null ? `(${c.x},${c.y})` : '—'}{c.simulated ? <> <Badge tone="grey">sim</Badge></> : null}</td>
                    <td>{[...c.cutX.map((x) => `x${x}`), ...c.cutY.map((y) => `y${y}`)].join(' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <Empty icon="grid" title="No cuts yet">When someone crosses a beam it is listed here.</Empty>}
        </Card>
      </div>
    </div>
  )
}
