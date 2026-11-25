import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTitle } from '../components/Layout'
import PhotoCapture from '../components/PhotoCapture'
import { Button, Card, ErrorText, Field, Notice, PageHeader, TextField } from '../components/ui'
import { useSession } from '../state/session'
import { useAction } from '../lib/hooks'
import { personService } from '../services/personService'

const SLOTS = [
  { key: 'front', title: '1 · Look straight', instruction: 'Face the camera, eyes open, in good light. Only one face in the picture.' },
  { key: 'left', title: '2 · Turn your head a little to one side', instruction: 'Turn about 20 degrees, still looking towards the camera.' },
  { key: 'right', title: '3 · Turn a little to the other side', instruction: 'The same, to the other side.' },
]
const today = () => new Date().toISOString().slice(0, 10)

export default function EnrollPerson() {
  useTitle('Enroll person', [{ label: 'Settings', to: '/settings' }, { label: 'Authorized people', to: '/settings/people' }])
  const { property } = useSession()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [category, setCategory] = useState('Resident')
  const [phone, setPhone] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState({})
  const [checks, setChecks] = useState({})
  const [problem, setProblem] = useState(null)
  const { run, busy, error } = useAction()

  // Check each photo with the server as soon as it is taken: exactly one face, big enough.
  async function setPhoto(slot, blob) {
    setPhotos((p) => ({ ...p, [slot]: blob }))
    setChecks((c) => ({ ...c, [slot]: { checking: true } }))
    try {
      const result = await personService.checkPhoto(property.id, blob)
      setChecks((c) => ({ ...c, [slot]: { ok: result.ok, message: result.message } }))
    } catch (e) {
      setChecks((c) => ({ ...c, [slot]: { ok: false, message: e.message } }))
    }
  }

  const goodCount = SLOTS.filter((s) => photos[s.key] && checks[s.key]?.ok).length
  const allGood = goodCount === SLOTS.length

  async function submit(e) {
    e.preventDefault()
    if (!name.trim()) return setProblem("Enter the person's name.")
    if (phone.trim() && !/^[0-9+ ()-]+$/.test(phone.trim())) return setProblem('Enter a valid phone number, or leave it empty.')
    if (!allGood) return setProblem('All three photos must be good photos.')
    setProblem(null)
    const created = await run(() => personService.enroll(property.id, { name: name.trim(), category, phone: phone.trim(), validUntil, note: note.trim() }, photos))
    if (created) navigate('/settings/people', { replace: true })
  }

  return (
    <form onSubmit={submit} className="stack">
      <PageHeader title="Enroll a person" subtitle="Add a face that is not treated as an intruder"
        actions={<><Button type="button" variant="secondary" onClick={() => navigate('/settings/people')}>Cancel</Button><Button type="submit" busy={busy} disabled={!allGood}>Enroll person</Button></>} />
      <ErrorText message={problem || error} />
      <div className="grid side-main" style={{ gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)' }}>
        <div className="stack sticky">
          <Card title="Details">
            <div className="stack">
              <TextField label="Name" value={name} onChange={setName} autoFocus />
              <Field label="Category">
                <select value={category} onChange={(e) => setCategory(e.target.value)}><option>Resident</option><option>Employee</option><option>Visitor</option></select>
              </Field>
              <TextField label="Phone (optional)" value={phone} onChange={setPhone} />
              <Field label="Valid until (optional, the last day counts)"><input type="date" min={today()} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></Field>
              <Field label="Note (optional)"><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
          </Card>
          <Notice title={`${goodCount} of 3 photos ready`}>Each photo must show exactly one face, at least 100 px wide. The photos are stored with the person and deleted when the person is removed.</Notice>
          <p className="footnote">This page cannot check that a live person is in front of the camera (the iPhone app does that with a guided video). Enrol only people who are present and agree.</p>
        </div>
        <div className="stack">
          {SLOTS.map((s) => <PhotoCapture key={s.key} title={s.title} instruction={s.instruction} blob={photos[s.key]} check={checks[s.key]} onPhoto={(b) => setPhoto(s.key, b)} />)}
        </div>
      </div>
    </form>
  )
}
