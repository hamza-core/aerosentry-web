import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTitle } from '../components/Layout'
import VideoRecorder from '../components/VideoRecorder'
import { Button, Card, ErrorText, Field, Notice, PageHeader, TextField } from '../components/ui'
import { useSession } from '../state/session'
import { useAction } from '../lib/hooks'
import { personService } from '../services/personService'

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
  const [video, setVideo] = useState(null)
  const [problem, setProblem] = useState(null)
  const { run, busy, error } = useAction()

  async function submit(e) {
    e.preventDefault()
    if (!name.trim()) return setProblem("Enter the person's name.")
    if (phone.trim() && !/^[0-9+ ()-]+$/.test(phone.trim())) return setProblem('Enter a valid phone number, or leave it empty.')
    if (!video) return setProblem('Record the face video first, or choose a video file.')
    setProblem(null)
    const created = await run(() => personService.enrollFrames(property.id, { name: name.trim(), category, phone: phone.trim(), validUntil, note: note.trim() }, video))
    if (created) navigate('/settings/people', { replace: true })
  }

  return (
    <form onSubmit={submit} className="stack">
      <PageHeader title="Enroll a person" subtitle="Add a face that is not treated as an intruder"
        actions={<><Button type="button" variant="secondary" onClick={() => navigate('/settings/people')}>Cancel</Button><Button type="submit" busy={busy} disabled={!video}>{busy ? 'Reading the video…' : 'Enroll person'}</Button></>} />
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
          <Notice title={video ? 'Video ready' : 'No video yet'}>The server takes a frame about every 0.4 seconds and needs 30 with exactly one face, close enough. The 30 frames are stored with the person and deleted when the person is removed.</Notice>
          <p className="footnote">This does not check that a live person is in front of the camera: a video of a video would pass. Enrol only people who are present and agree.</p>
        </div>
        <div className="stack">
          <VideoRecorder video={video} onVideo={setVideo} />
        </div>
      </div>
    </form>
  )
}
