// Draws a laser grid as seen from above, the way it is built: lasers on the TOP and LEFT edges, receivers opposite.
// The beams cut the ground into equal CELLS: 4 X beams and 4 Y beams make 5 x 5 cells.
// Cut beams are red, and a red dot marks where a cut X beam crosses a cut Y beam (where someone stands).
// A drone is drawn in the MIDDLE of the cell it is in. It knows that cell only by counting the beams it crossed;
// the beam it crossed last lights up blue while it flies.
// The numbers are DRONE coordinates: (0,0) is the corner the drone starts from (state.originCorner).
//
// state: the LaserState from the backend.
// onPick(x, y): optional, called when a beam crossing is clicked (laser page: simulate a person there).
// onPickCell(x, y): optional, called when a cell is clicked (drones page: send the drone there).
// onPickBeam(axis, n): optional, called when ONE beam is clicked ('X' or 'Y', its number): cut / restore just that beam.
// drones: optional DroneStatus list from the backend.

const CELL = 64         // pixels per cell
const PAD = 44          // room for the lasers, receivers and numbers

export default function LaserGridLive({ state, onPick, onPickCell, onPickBeam, drones = [] }) {
  const cols = state.columns          // X beams; there are cols + 1 cells across
  const rows = state.rows
  const flipX = state.originCorner === 'TopRight' || state.originCorner === 'BottomRight'
  const flipY = state.originCorner === 'BottomLeft' || state.originCorner === 'BottomRight'

  // drawing order (left to right, top to bottom) <-> drone coordinates: the same flip both ways
  const beamX = (i) => (flipX ? cols - 1 - i : i)        // drawing beam i -> drone beam number
  const beamY = (j) => (flipY ? rows - 1 - j : j)
  const cellX = (c) => (flipX ? cols - c : c)            // drawing cell c -> drone cell number (and back)
  const cellY = (c) => (flipY ? rows - c : c)
  const bx = (i) => PAD + (i + 1) * CELL                 // drawing beam i sits between cell i and cell i + 1
  const by = (j) => PAD + (j + 1) * CELL

  const groundW = (cols + 1) * CELL
  const groundH = (rows + 1) * CELL
  const width = groundW + PAD * 2
  const height = groundH + PAD * 2
  const cutX = new Set(state.cutX)
  const cutY = new Set(state.cutY)
  const hit = new Set(state.points.map((p) => `${p.x},${p.y}`))
  const xs = [...Array(cols).keys()]
  const ys = [...Array(rows).keys()]

  // the beam a flying drone crossed last ("X1" / "Y0", drone numbers): drawn blue
  const crossed = new Set(drones.filter((d) => d.laserGridId === state.gridId && (d.status === 'Navigating' || d.status === 'Returning') && d.lastCrossed).map((d) => d.lastCrossed))

  // the drone's home: cell (0,0), the cell in the drone's corner (drawing position of its top-left corner)
  const homeX = PAD + cellX(0) * CELL
  const homeY = PAD + cellY(0) * CELL
  const beamClick = (axis, n) => (onPickBeam ? () => onPickBeam(axis, n) : undefined)

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="laser-svg" role="img"
      aria-label={state.points.length ? `Someone at ${state.points.map((p) => `(${p.x},${p.y})`).join(', ')}` : 'All beams clear'}>
      {/* the ground, and the drone's home cell (0,0) */}
      <rect x={PAD} y={PAD} width={groundW} height={groundH} rx="6" className="laser-ground" />
      <rect x={homeX + 3} y={homeY + 3} width={CELL - 6} height={CELL - 6} rx="6" className="drone-home" />
      <text x={homeX + CELL / 2} y={homeY + 13} className="drone-home-label">HOME 0,0</text>

      {/* cells: clickable on the drones page */}
      {onPickCell ? [...Array(cols + 1).keys()].map((c) => [...Array(rows + 1).keys()].map((r) => (
        <rect key={`c${c}-${r}`} x={PAD + c * CELL} y={PAD + r * CELL} width={CELL} height={CELL} className="laser-cell pickable"
          onClick={() => onPickCell(cellX(c), cellY(r))}><title>{`Cell (${cellX(c)},${cellY(r)})`}</title></rect>
      ))) : null}

      {/* X beams: from the top edge down */}
      {xs.map((i) => {
        const n = beamX(i)
        const cls = cutX.has(n) ? 'laser-beam cut' : crossed.has(`X${n}`) ? 'laser-beam drone-crossed' : 'laser-beam'
        return (
          <g key={`bx${i}`}>
            <line x1={bx(i)} y1={PAD - 10} x2={bx(i)} y2={PAD + groundH + 10} className={cls} />
            {onPickBeam ? <line x1={bx(i)} y1={PAD - 30} x2={bx(i)} y2={PAD + groundH + 22} className="laser-beam-hit" onClick={beamClick('X', n)}><title>{`Cut / restore beam x${n}`}</title></line> : null}
            <rect x={bx(i) - 6} y={PAD - 22} width="12" height="12" rx="2" className="laser-emitter" />
            <circle cx={bx(i)} cy={PAD + groundH + 16} r="6" className={cutX.has(n) ? 'laser-receiver cut' : 'laser-receiver'} />
            <text x={bx(i)} y={PAD - 28} className="laser-label">x{n}</text>
          </g>
        )
      })}

      {/* Y beams: from the left edge to the right */}
      {ys.map((j) => {
        const n = beamY(j)
        const cls = cutY.has(n) ? 'laser-beam cut' : crossed.has(`Y${n}`) ? 'laser-beam drone-crossed' : 'laser-beam'
        return (
          <g key={`by${j}`}>
            <line x1={PAD - 10} y1={by(j)} x2={PAD + groundW + 10} y2={by(j)} className={cls} />
            {onPickBeam ? <line x1={PAD - 40} y1={by(j)} x2={PAD + groundW + 22} y2={by(j)} className="laser-beam-hit" onClick={beamClick('Y', n)}><title>{`Cut / restore beam y${n}`}</title></line> : null}
            <rect x={PAD - 22} y={by(j) - 6} width="12" height="12" rx="2" className="laser-emitter" />
            <circle cx={PAD + groundW + 16} cy={by(j)} r="6" className={cutY.has(n) ? 'laser-receiver cut' : 'laser-receiver'} />
            <text x={PAD - 30} y={by(j) + 4} className="laser-label" textAnchor="end">y{n}</text>
          </g>
        )
      })}

      {/* beam crossings: a dot where someone stands; clickable on the laser page (simulate) */}
      {xs.map((i) => ys.map((j) => {
        const x = beamX(i), y = beamY(j)
        const on = hit.has(`${x},${y}`)
        return (
          <g key={`p${i}-${j}`} className={onPick ? 'laser-cross pickable' : 'laser-cross'} onClick={onPick ? () => onPick(x, y) : undefined}>
            {onPick ? <circle cx={bx(i)} cy={by(j)} r={CELL / 2.6} className="laser-hitarea" /> : null}
            {on ? (
              <>
                <circle cx={bx(i)} cy={by(j)} r="16" className="laser-person-pulse" />
                <circle cx={bx(i)} cy={by(j)} r="10" className="laser-person" />
                <text x={bx(i)} y={by(j) - 20} className="laser-point-label">({x},{y})</text>
              </>
            ) : <circle cx={bx(i)} cy={by(j)} r="3" className="laser-dot" />}
            <title>{`Beams x${x} and y${y}`}</title>
          </g>
        )
      }))}

      {/* drones: in the middle of their cell (x, y in cells; whole numbers = the middle of a cell) */}
      {drones.filter((d) => d.laserGridId === state.gridId).map((d) => {
        const px = PAD + (cellX(d.x) + 0.5) * CELL
        const py = PAD + (cellY(d.y) + 0.5) * CELL
        const flying = d.status !== 'Idle'
        const hasTarget = d.targetX !== null && d.targetX !== undefined
        return (
          <g key={d.droneId}>
            {hasTarget && d.status === 'Navigating' ? (
              <rect x={PAD + cellX(d.targetX) * CELL + 4} y={PAD + cellY(d.targetY) * CELL + 4} width={CELL - 8} height={CELL - 8} rx="6" className="drone-target" />
            ) : null}
            <g className={`drone-mark ${flying ? 'flying' : ''}`} style={{ transform: `translate(${px}px, ${py}px)` }}>
              <title>{`${d.name}: ${d.status}, cell (${d.countX},${d.countY})`}</title>
              {[[-9, -9], [9, -9], [-9, 9], [9, 9]].map(([rx, ry]) => <circle key={`${rx}${ry}`} cx={rx} cy={ry} r="6" className="drone-rotor" />)}
              <line x1="-9" y1="-9" x2="9" y2="9" className="drone-arm" />
              <line x1="9" y1="-9" x2="-9" y2="9" className="drone-arm" />
              <circle r="5" className="drone-body" />
              <text y="27" className="drone-label">{d.name}</text>
            </g>
          </g>
        )
      })}

    </svg>
  )
}
