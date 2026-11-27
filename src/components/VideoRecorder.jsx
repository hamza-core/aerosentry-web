import { useEffect, useRef, useState } from 'react'
import { Button, Card, Notice } from './ui'

// About 20 seconds: the server takes a frame every 0.4 s and needs 30 with one clear face (12 s if every one is good).
export const RECORD_SECONDS = 20

// Records a short video of the person from this computer's camera, or takes a video file. onVideo(blob | null).
// (A browser allows the camera only on http://localhost or https. From another computer on the network, choose a file.)
export default function VideoRecorder({ video, onVideo }) {
  const preview = useRef(null)
  const stream = useRef(null)
  const recorder = useRef(null)
  const timer = useRef(null)
  const fileInput = useRef(null)
  const [mode, setMode] = useState('idle')            // idle | ready (camera on) | recording
  const [left, setLeft] = useState(RECORD_SECONDS)
  const [problem, setProblem] = useState(null)
  const [url, setUrl] = useState(null)

  const stopCamera = () => {
    clearInterval(timer.current)
    stream.current?.getTracks().forEach((t) => t.stop())     // the camera light goes off
    stream.current = null
  }
  useEffect(() => () => { if (recorder.current) recorder.current.onstop = null; stopCamera() }, [])

  useEffect(() => {
    if (!video) { setUrl(null); return undefined }
    const next = URL.createObjectURL(video)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [video])

  useEffect(() => {
    if (mode !== 'idle' && preview.current && stream.current) preview.current.srcObject = stream.current
  }, [mode])

  async function startCamera() {
    setProblem(null)
    onVideo(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This page may not use a camera here')
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      setMode('ready')
    } catch (e) {
      setProblem(`The camera could not be opened (${e.message}). Allow it in the browser, or choose a video file instead.`)
    }
  }

  function record() {
    const chunks = []
    const type = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => window.MediaRecorder.isTypeSupported(t))
    const mine = new MediaRecorder(stream.current, type ? { mimeType: type, videoBitsPerSecond: 2_500_000 } : undefined)
    mine.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    mine.onstop = () => { stopCamera(); setMode('idle'); onVideo(new Blob(chunks, { type: mine.mimeType || 'video/webm' })) }
    recorder.current = mine
    mine.start(500)
    setMode('recording')
    setLeft(RECORD_SECONDS)
    const end = Date.now() + RECORD_SECONDS * 1000
    timer.current = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining === 0) { clearInterval(timer.current); mine.stop() }
    }, 250)
  }

  const cancel = () => { if (recorder.current) recorder.current.onstop = null; recorder.current?.state === 'recording' && recorder.current.stop(); stopCamera(); setMode('idle') }

  return (
    <Card title="Face video" sub={`About ${RECORD_SECONDS} seconds, one person only`}>
      <div className="stack">
        {mode !== 'idle' ? <video ref={preview} muted autoPlay playsInline data-testid="recorder-live" style={{ width: '100%', borderRadius: 10, transform: 'scaleX(-1)' }} /> : null}
        {mode === 'idle' && url ? <video src={url} controls muted playsInline data-testid="recorder-result" style={{ width: '100%', borderRadius: 10 }} /> : null}
        {mode === 'recording' ? <Notice title={`Recording… ${left} s`}>Keep looking at the camera. Move your head only a little, so the frames differ slightly.</Notice> : null}
        {problem ? <Notice tone="warn" title={problem} /> : null}
        <div className="btn-row">
          {mode === 'idle' ? <Button type="button" icon="camera" onClick={startCamera}>{video ? 'Record again' : 'Start camera'}</Button> : null}
          {mode === 'ready' ? <Button type="button" icon="video" onClick={record}>Start recording</Button> : null}
          {mode !== 'idle' ? <Button type="button" variant="secondary" onClick={cancel}>Cancel</Button> : null}
          {mode === 'idle' ? <Button type="button" variant="secondary" icon="upload" onClick={() => fileInput.current.click()}>Choose a video file…</Button> : null}
          <input ref={fileInput} type="file" accept="video/*" hidden onChange={(e) => { if (e.target.files[0]) { setProblem(null); onVideo(e.target.files[0]) } e.target.value = '' }} />
        </div>
        <p className="footnote">Stand close so your face fills a good part of the picture, in good light, looking at the camera. Nobody else may be in view.</p>
      </div>
    </Card>
  )
}
