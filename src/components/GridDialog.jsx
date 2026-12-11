import { useState } from 'react'
import { Button, Dialog, ErrorText, Field, Segmented, TextField } from './ui'
import { useAction } from '../lib/hooks'
import { perimeterService } from '../services/perimeterService'

// Add or edit a laser grid: how many squares across and deep, and how big each square is on the ground.
// `grid` is the grid being changed (nothing = a new one); `usedBy` are the names of the walls that use it.
export default function GridDialog({ propertyId, suggestedName, grid: editing, usedBy = [], onCreated, onClose }) {
  const [name, setName] = useState(editing?.name ?? suggestedName)
  const [columns, setColumns] = useState(String(editing?.columns ?? 5))
  const [rows, setRows] = useState(String(editing?.rows ?? 5))
  const [size, setSize] = useState(String(editing?.squareSizeMeters ?? 2))
  const [deviceId, setDeviceId] = useState(editing?.deviceId ?? '')
  const [corner, setCorner] = useState(editing?.originCorner ?? 'TopLeft')
  const [deleting, setDeleting] = useState(false)
  const [problem, setProblem] = useState(null)
  const { run, busy, error } = useAction()

  async function submit(e) {
    e.preventDefault()
    const c = Number(columns), r = Number(rows), s = Number(String(size).replace(',', '.'))
    if (!name.trim()) return setProblem('Enter a name for the laser grid.')
    if (!Number.isInteger(c) || c < 1 || c > 50 || !Number.isInteger(r) || r < 1 || r > 50 || !(s >= 0.1 && s <= 100))
      return setProblem('Columns and rows must be from 1 to 50, and the square size from 0.1 to 100 metres.')
    setProblem(null)
    const values = { name: name.trim(), rows: r, columns: c, squareSizeMeters: s, deviceId: deviceId.trim(), originCorner: corner }
    // the server refuses a smaller grid that would leave a linked square or a camera position outside it
    const grid = await run(() => (editing ? perimeterService.updateGrid(propertyId, editing.id, values) : perimeterService.createGrid(propertyId, values)))
    if (grid) onCreated(grid)
  }

  // the server refuses to delete a grid that a wall uses
  async function remove() {
    const done = await run(async () => { await perimeterService.removeGrid(propertyId, editing.id); return true })
    if (done) onCreated(null)
  }

  return (
    <Dialog title={editing ? 'Edit laser grid' : 'Add laser grid'} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <TextField label="Name" value={name} onChange={setName} autoFocus />
        <div className="form-grid">
          <TextField label="Columns (across)" value={columns} onChange={setColumns} inputMode="numeric" />
          <TextField label="Rows (away from the wall)" value={rows} onChange={setRows} inputMode="numeric" />
          <TextField label="Square size (metres)" value={size} onChange={setSize} inputMode="decimal" />
        </div>
        <TextField label="Device ID of the laser ESP32 (optional)" value={deviceId} onChange={setDeviceId} placeholder="grid-1"
          hint="The same text as DEVICE_ID in the ESP32 code. Leave empty if this grid has no real lasers." />
        <Field label="Drone starting corner (this corner is 0,0)">
          <Segmented block value={corner} onChange={setCorner} options={[
            { value: 'TopLeft', label: 'Top left' }, { value: 'TopRight', label: 'Top right' },
            { value: 'BottomLeft', label: 'Bottom left' }, { value: 'BottomRight', label: 'Bottom right' },
          ]} />
        </Field>
        <p className="footnote">Seen from above, with the lasers on the top and left edges.</p>
        <p className="footnote">Row 0 is the row nearest the wall. A square of 2 m means the grid covers {Math.round(Number(columns) * Number(String(size).replace(',', '.')) * 10) / 10 || 0} m across.</p>
        {usedBy.length > 0 ? <p className="footnote">Used by {usedBy.join(', ')}. A grid in use cannot be deleted, or made so small that a linked square or the camera falls outside it.</p> : null}
        {deleting ? <p className="footnote">Delete {editing.name}? The laser grid is removed from this property.</p> : null}
        <ErrorText message={problem || error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          {editing && usedBy.length === 0 ? (
            deleting
              ? <Button type="button" variant="danger" busy={busy} onClick={remove}>Yes, delete grid</Button>
              : <Button type="button" variant="danger-ghost" icon="trash" onClick={() => setDeleting(true)}>Delete grid</Button>
          ) : null}
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={busy}>{editing ? 'Save changes' : 'Add grid'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
