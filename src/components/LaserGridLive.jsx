// Draws a laser grid as seen from above, the way it is built: lasers on the TOP and LEFT edges, receivers opposite.
// One beam runs through the middle of every column (X beams) and every row (Y beams).
// Cut beams are red, and a red dot marks where a cut X beam crosses a cut Y beam (where someone stands).
// The numbers are DRONE coordinates: (0,0) is the corner the drone starts from (state.originCorner).
//
// state: the LaserState from the backend. onPick(x, y): optional, called when an admin clicks a crossing (to simulate).

const SQUARE = 72       // pixels per square
const PAD = 44          // room for the lasers, receivers and numbers

export default function LaserGridLive({ state, onPick }) {
  const cols = state.columns
  const rows = state.rows
  const flipX = state.originCorner === 'TopRight' || state.originCorner === 'BottomRight'
  const flipY = state.originCorner === 'BottomLeft' || state.originCorner === 'BottomRight'

  // drawing position (left to right, top to bottom) <-> drone coordinate: the same flip both ways
  const droneX = (i) => (flipX ? cols - 1 - i : i)
  const droneY = (j) => (flipY ? rows - 1 - j : j)
  const cx = (i) => PAD + (i + 0.5) * SQUARE        // middle of drawing column i
  const cy = (j) => PAD + (j + 0.5) * SQUARE

  const width = cols * SQUARE + PAD * 2
  const height = rows * SQUARE + PAD * 2
  const cutX = new Set(state.cutX)
  const cutY = new Set(state.cutY)
  const hit = new Set(state.points.map((p) => `${p.x},${p.y}`))

  // the drone's corner, in drawing pixels
  const originX = flipX ? PAD + cols * SQUARE : PAD
  const originY = flipY ? PAD + rows * SQUARE : PAD

  const columnsIdx = [...Array(cols).keys()]
  const rowsIdx = [...Array(rows).keys()]

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="laser-svg" role="img"
      aria-label={state.points.length ? `Someone at ${state.points.map((p) => `(${p.x},${p.y})`).join(', ')}` : 'All beams clear'}>
      {/* the ground: squares */}
      <rect x={PAD} y={PAD} width={cols * SQUARE} height={rows * SQUARE} rx="6" className="laser-ground" />
      {columnsIdx.slice(1).map((i) => <line key={`gx${i}`} x1={PAD + i * SQUARE} y1={PAD} x2={PAD + i * SQUARE} y2={PAD + rows * SQUARE} className="laser-square" />)}
      {rowsIdx.slice(1).map((j) => <line key={`gy${j}`} x1={PAD} y1={PAD + j * SQUARE} x2={PAD + cols * SQUARE} y2={PAD + j * SQUARE} className="laser-square" />)}

      {/* X beams: from the top edge down */}
      {columnsIdx.map((i) => {
        const cut = cutX.has(droneX(i))
        return (
          <g key={`bx${i}`}>
            <line x1={cx(i)} y1={PAD - 10} x2={cx(i)} y2={PAD + rows * SQUARE + 10} className={cut ? 'laser-beam cut' : 'laser-beam'} />
            <rect x={cx(i) - 6} y={PAD - 22} width="12" height="12" rx="2" className="laser-emitter" />
            <circle cx={cx(i)} cy={PAD + rows * SQUARE + 16} r="6" className={cut ? 'laser-receiver cut' : 'laser-receiver'} />
            <text x={cx(i)} y={PAD - 28} className="laser-label">x{droneX(i)}</text>
          </g>
        )
      })}

      {/* Y beams: from the left edge to the right */}
      {rowsIdx.map((j) => {
        const cut = cutY.has(droneY(j))
        return (
          <g key={`by${j}`}>
            <line x1={PAD - 10} y1={cy(j)} x2={PAD + cols * SQUARE + 10} y2={cy(j)} className={cut ? 'laser-beam cut' : 'laser-beam'} />
            <rect x={PAD - 22} y={cy(j) - 6} width="12" height="12" rx="2" className="laser-emitter" />
            <circle cx={PAD + cols * SQUARE + 16} cy={cy(j)} r="6" className={cut ? 'laser-receiver cut' : 'laser-receiver'} />
            <text x={PAD - 30} y={cy(j) + 4} className="laser-label" textAnchor="end">y{droneY(j)}</text>
          </g>
        )
      })}

      {/* crossings: a dot where someone stands; clickable for an admin (simulate) */}
      {columnsIdx.map((i) => rowsIdx.map((j) => {
        const x = droneX(i), y = droneY(j)
        const on = hit.has(`${x},${y}`)
        return (
          <g key={`p${i}-${j}`} className={onPick ? 'laser-cross pickable' : 'laser-cross'} onClick={onPick ? () => onPick(x, y) : undefined}>
            <circle cx={cx(i)} cy={cy(j)} r={SQUARE / 2.6} className="laser-hitarea" />
            {on ? (
              <>
                <circle cx={cx(i)} cy={cy(j)} r="18" className="laser-person-pulse" />
                <circle cx={cx(i)} cy={cy(j)} r="11" className="laser-person" />
                <text x={cx(i)} y={cy(j) - 22} className="laser-point-label">({x},{y})</text>
              </>
            ) : <circle cx={cx(i)} cy={cy(j)} r="3" className="laser-dot" />}
            <title>{`(${x},${y})`}</title>
          </g>
        )
      }))}

      {/* the drone's starting corner = (0,0) */}
      <g className="laser-origin">
        <circle cx={originX} cy={originY} r="9" />
        <text x={originX + (flipX ? 12 : -12)} y={originY + (flipY ? 24 : -14)} textAnchor={flipX ? 'start' : 'end'}>0,0</text>
      </g>
    </svg>
  )
}
