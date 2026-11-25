import { useEffect, useRef, useState } from 'react'
import PointPicker from './PointPicker'
import { Button, Card, ErrorText, Icon, Notice, PageSkeleton } from './ui'
import { useSnapshot } from '../lib/useSnapshot'
import { annotationFromPoints } from '../lib/domain'

const STEPS = ['top edge, LEFT end', 'top edge, RIGHT end', 'bottom edge, LEFT end', 'bottom edge, RIGHT end']

// Where the wall is on the camera picture. The administrator taps four points on a real picture from the camera:
// the two ends of the wall's TOP edge, then the two ends of its BOTTOM edge. The intrusion model works from exactly
// these lines, so they decide what it watches.
export default function AnnotationEditor({ propertyId, cameraId, initial, submitLabel, busy, error, onSubmit }) {
  const { picture, loading, error: pictureError, reload, useFile } = useSnapshot(propertyId, cameraId)
  const [points, setPoints] = useState([])
  const seeded = useRef(false)
  const fileInput = useRef(null)

  // When editing, start from the points the wall already has.
  useEffect(() => {
    if (initial && picture && !seeded.current) {
      seeded.current = true
      const top = initial.wallTopPoints ?? [], bottom = initial.wallBottomPoints ?? []
      if (top.length === 2 && bottom.length === 2) setPoints([...top, ...bottom].map(([x, y]) => ({ x, y })))
    }
  }, [initial, picture])

  if (loading && !picture) return <PageSkeleton rows={2} />

  if (!picture) {
    return (
      <Card title="No picture from the camera">
        <div className="stack">
          <Notice tone="warn" title={pictureError}>The server can take pictures from phone cameras only. For a CCTV camera, choose a picture file with the same shape as the camera's frames.</Notice>
          <div className="btn-row">
            <Button variant="secondary" icon="refresh" onClick={reload}>Try again</Button>
            <Button variant="secondary" icon="upload" onClick={() => fileInput.current.click()}>Choose a picture file…</Button>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && useFile(e.target.files[0])} />
          </div>
        </div>
      </Card>
    )
  }

  const done = points.length === 4
  const hint = done ? 'Drag a point to adjust it' : `Tap the ${STEPS[points.length]}`
  return (
    <div className="grid main-side">
      <PointPicker src={picture.url} points={points} onChange={setPoints} max={4} labels={['TL', 'TR', 'BL', 'BR']} hint={hint}
        lines={[{ from: 0, to: 1 }, { from: 2, to: 3 }]} polygon={done ? [points[0], points[1], points[3], points[2]] : null} ariaLabel="Camera picture: mark the wall" />
      <div className="stack sticky">
        <Card title="Mark the wall" sub={`Picture size ${picture.width} × ${picture.height}`} flush footer={<>
          <Button variant="secondary" small onClick={() => setPoints([])}>Reset points</Button>
          <Button disabled={!done} busy={busy} onClick={() => onSubmit(annotationFromPoints(points, picture.width, picture.height))}>{submitLabel}</Button>
        </>}>
          <ol className="steps-list">
            {STEPS.map((s, i) => (
              <li key={s} className={i < points.length ? 'done' : i === points.length ? 'next' : ''}>
                <span className="n">{i < points.length ? <Icon name="check" /> : i + 1}</span>
                <span>{`${s[0].toUpperCase()}${s.slice(1)}`}</span>
                <span className="spacer" /><span className="footnote">{i < points.length ? 'Marked' : 'Not set'}</span>
              </li>
            ))}
          </ol>
        </Card>
        <ErrorText message={error} />
        <p className="footnote">The system watches the wall between these lines. Mark the top and the bottom edge of the whole wall as you see it from this camera. Keep the camera and its picture size fixed afterwards: if the camera moves, mark the wall again.</p>
      </div>
    </div>
  )
}
