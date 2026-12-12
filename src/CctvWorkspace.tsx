import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ArrowRightIcon, CrosshairIcon, FilmStripIcon, PauseIcon, PlayIcon, UploadSimpleIcon, VideoCameraIcon, WarningCircleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cameras, cameraTime, detections, timelineLength } from './cctv'
import { clipTime, liveThreshold, scanMotion, type MotionScan } from './motion'
import { useLiveMotion } from './useLiveMotion'
import './CctvWorkspace.css'

const sampleFrame = import.meta.env.BASE_URL + 'cctv/camera-contact-sheet.png'
const prompts = ['Which dispatch needs review?', 'When were eggs collected?', 'What happened in the hatchery?']
const reviewKey = 'aviary-cctv-reviewed'

function readReviews(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(reviewKey) ?? '[]')
    return Array.isArray(data) ? data.filter(id => typeof id === 'string') : []
  } catch { return [] }
}

function findEvidence(question: string) {
  const query = question.toLowerCase()
  if (/hatch|incubat|tray movement/.test(query)) return detections.filter(event => event.camera === 'CAM-02')
  if (/feed|pallet|storage|door/.test(query)) return detections.filter(event => event.camera === 'CAM-04')
  if (/collect|layer|nest|house a/.test(query)) return detections.filter(event => event.camera === 'CAM-01')
  if (/unmatch|unlinked|needs review|without|missing/.test(query)) return detections.filter(event => event.camera === 'CAM-03' && !event.record)
  if (/dispatch|load|crate|vehicle|van/.test(query)) return detections.filter(event => event.camera === 'CAM-03')
  return []
}

export function CctvWorkspace({ onOpenRecord }: { onOpenRecord: (reference: string) => void }) {
  const [cameraId, setCameraId] = useState<typeof cameras[number]['id']>('CAM-03')
  const [cursor, setCursor] = useState(detections[3].offset)
  const [playing, setPlaying] = useState(false)
  const [archiveEvent, setArchiveEvent] = useState(detections[3].id)
  const [overlay, setOverlay] = useState(true)
  const [eventFilter, setEventFilter] = useState<'all' | 'review'>('all')
  const [query, setQuery] = useState('')
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState('')
  const [reviewed, setReviewed] = useState(readReviews)
  const [imported, setImported] = useState<{ name: string; url: string } | null>(null)
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [cameraPending, setCameraPending] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const cameraRequest = useRef(0)
  const [videoError, setVideoError] = useState('')
  const [scan, setScan] = useState<MotionScan | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [scanError, setScanError] = useState('')
  const scanner = useRef<AbortController>(null)
  const videoPlayer = useRef<HTMLVideoElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const camera = cameras.find(item => item.id === cameraId)!
  const active = detections.find(item => item.camera === cameraId && item.id === archiveEvent)
  const sourceKey = imported?.url ?? cameraStream?.id ?? cameraId
  const live = useLiveMotion(videoPlayer, sourceKey)
  const visibleEvents = detections.filter(item =>
    (eventFilter === 'all' || (!item.record && !reviewed.includes(item.id))) &&
    [item.title, item.id, item.camera, item.record, cameraTime(item.offset)].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  )
  const answer = asked ? findEvidence(asked) : []
  const reviewsOpen = detections.filter(item => !item.record && !reviewed.includes(item.id)).length

  const atEnd = cursor >= timelineLength

  useEffect(() => {
    if (!playing || atEnd) return
    let last = performance.now()
    const interval = window.setInterval(() => {
      const now = performance.now()
      const elapsed = (now - last) / 1000
      last = now
      setCursor(time => Math.min(time + elapsed, timelineLength))
    }, 250)
    return () => window.clearInterval(interval)
  }, [playing, atEnd])

  useEffect(() => {
    if (atEnd && !imported && !cameraStream) videoPlayer.current?.pause()
  }, [atEnd, imported, cameraStream])

  useEffect(() => {
    if (!cameraStream) return
    const player = videoPlayer.current
    if (!player) return
    player.srcObject = cameraStream
    void player.play().catch(() => setVideoError('Camera playback could not start.'))
    const track = cameraStream.getVideoTracks()[0]
    const ended = () => setVideoError('The local camera stream ended.')
    track?.addEventListener('ended', ended)
    return () => {
      track?.removeEventListener('ended', ended)
      cameraStream.getTracks().forEach(item => item.stop())
      player.srcObject = null
    }
  }, [cameraStream])

  useEffect(() => () => { cameraRequest.current++ }, [])

  useEffect(() => {
    if (!imported) return
    return () => {
      scanner.current?.abort()
      URL.revokeObjectURL(imported.url)
    }
  }, [imported])

  function openEvent(item: typeof detections[number]) {
    setCameraId(item.camera)
    setCursor(item.offset)
    setArchiveEvent(item.id)
    if (item.camera === cameraId && videoPlayer.current) {
      videoPlayer.current.currentTime = 0
      void videoPlayer.current.play().catch(() => setPlaying(false))
    }
  }

  function chooseCamera(id: typeof cameras[number]['id']) {
    const firstEvent = detections.find(event => event.camera === id)
    if (firstEvent) openEvent(firstEvent)
  }

  function markReviewed(id: string) {
    const next = reviewed.includes(id) ? reviewed.filter(item => item !== id) : [...reviewed, id]
    setReviewed(next)
    try { localStorage.setItem(reviewKey, JSON.stringify(next)) } catch { /* Review is available for this session. */ }
  }

  function resetRecording() {
    scanner.current?.abort()
    scanner.current = null
    setVideoError('')
    setCameraError('')
    setScanError('')
    setScan(null)
    setProgress(null)
  }

  async function scanRecording() {
    if (!imported) return
    const abort = new AbortController()
    scanner.current = abort
    setScan(null)
    setScanError('')
    setProgress(0)
    videoPlayer.current?.pause()
    try {
      const result = await scanMotion(imported.url, abort.signal, setProgress)
      if (!abort.signal.aborted) setScan(result)
    } catch (error) {
      if (!abort.signal.aborted) setScanError(error instanceof Error ? error.message : 'Unable to scan this recording.')
    } finally {
      if (scanner.current === abort) {
        scanner.current = null
        setProgress(null)
      }
    }
  }

  function importVideo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    resetRecording()
    cameraRequest.current++
    setCameraPending(false)
    setCameraStream(null)
    setPlaying(false)
    setImported({ name: file.name, url: URL.createObjectURL(file) })
  }

  function openArchive() {
    cameraRequest.current++
    setCameraPending(false)
    setCameraStream(null)
    setImported(null)
    resetRecording()
  }

  async function connectCamera() {
    const request = ++cameraRequest.current
    setCameraPending(true)
    setCameraError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      if (cameraRequest.current !== request) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      resetRecording()
      setImported(null)
      setPlaying(false)
      setCameraStream(stream)
    } catch {
      if (cameraRequest.current === request) setCameraError('Could not open a local camera. Check device access or import a recording.')
    } finally {
      if (cameraRequest.current === request) setCameraPending(false)
    }
  }

  function seekArchive(offset: number) {
    setCursor(offset)
    const near = detections.find(item => item.camera === cameraId && Math.abs(item.offset - offset) < 30)
    setArchiveEvent(near?.id ?? '')
    const player = videoPlayer.current
    if (player && Number.isFinite(player.duration) && player.duration > 0) player.currentTime = offset % player.duration
  }

  function togglePlayback() {
    const player = videoPlayer.current
    if (!player) return
    if (!player.paused) player.pause()
    else {
      if (atEnd) { setCursor(0); setArchiveEvent(''); player.currentTime = 0 }
      void player.play().catch(() => setVideoError('The sample replay could not start.'))
    }
  }

  function motionPanel() {
    const motionActive = !!live.region
    const latest = live.levels.at(-1) ?? 0
    return <section className="realtime-screening" aria-label="Real-time motion screening">
      <div className="realtime-heading">
        <strong>Real-time motion screening</strong>
        <span className={live.status === 'screening' ? 'realtime-status positive' : 'realtime-status'}>
          <i />{live.status === 'screening' ? 'Screening' : live.status === 'paused' ? 'Paused' : live.status === 'unavailable' ? 'Unavailable' : 'Waiting for frames'}
        </span>
      </div>
      <div className="motion-wave" aria-hidden="true">
        {Array.from({ length: 32 }, (_, i) => {
          const level = live.levels[i - (32 - live.levels.length)] ?? 0
          return <i key={i} className={level >= liveThreshold ? 'elevated' : undefined} style={{ height: Math.max(5, level * 100) + '%' }} />
        })}
      </div>
      <div className="realtime-summary">
        <span>{motionActive ? 'Motion in frame' : 'Peak region change'} <strong>{Math.round(latest * 100)}%</strong></span>
        <span>{live.sampled} frames sampled</span>
      </div>
      {live.events.length > 0 && <div className="realtime-events" aria-label="Detected motion intervals">
        {live.events.slice(0, 3).map(item => {
          const label = clipTime(item.start) + ' · ' + Math.round(item.peak * 100) + '% peak'
          return cameraStream ? <span key={item.id}>{label}</span> :
            <button type="button" key={item.id} title="Jump to motion in this clip" onClick={() => { if (videoPlayer.current) videoPlayer.current.currentTime = item.start }}>{label}</button>
        })}
      </div>}
    </section>
  }

  function liveBox() {
    return overlay && live.region && <div className="live-region" aria-hidden="true" style={{
      left: live.region.left + '%', top: live.region.top + '%', width: live.region.width + '%', height: live.region.height + '%',
    }}><span>Motion</span></div>
  }

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (question.trim()) setAsked(question.trim())
  }

  return <div className="cctv">
    <div className="cctv-intro">
      <div><h1>CCTV intelligence</h1><p>{cameraStream ? 'Live local camera' : imported ? 'Local recording playback' : 'Synthetic camera replay · 12 Dec 2026 · 08:00–10:00 WAT'}</p></div>
      <div className="cctv-actions">
        {(imported || cameraStream) && <Button variant="outline" onClick={openArchive}>Sample archive</Button>}
        {!cameraStream && <Button variant="outline" disabled={cameraPending} onClick={connectCamera}><VideoCameraIcon /> {cameraPending ? 'Connecting…' : 'Use local camera'}</Button>}
        <Button className="new-button" onClick={() => picker.current?.click()}><UploadSimpleIcon /> Import recording</Button>
        <input ref={picker} type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg" aria-label="Choose local recording" className="sr-only" tabIndex={-1} onChange={importVideo} />
      </div>
    </div>

    {cameraError && <p className="cctv-error entry-error" role="alert">{cameraError}</p>}
    {cameraStream ? <section className="cctv-import" aria-label="Live local camera">
      <div className="cctv-strip"><VideoCameraIcon /><strong>DEVICE CAMERA</strong><span className="cctv-strip-end">Live feed</span></div>
      <div className="cctv-video-shell">
        <video key={cameraStream.id} ref={videoPlayer} playsInline muted aria-label="Local camera video" />
        {liveBox()}
      </div>
      {videoError && <p className="entry-error" role="alert">{videoError}</p>}
      {motionPanel()}
      <Button variant="outline" onClick={openArchive}>Stop camera</Button>
    </section> : imported ? <section className="cctv-import" aria-label="Local recording">
      <div className="cctv-strip"><FilmStripIcon /><strong>{imported.name}</strong><span>Local file</span></div>
      <div className="cctv-video-shell">
        <video key={imported.url} ref={videoPlayer} controls autoPlay playsInline muted src={imported.url} onError={() => setVideoError('This recording could not be played. Try a supported MP4 or WebM file.')} />
        {liveBox()}
      </div>
      {motionPanel()}
      {videoError && <p className="entry-error" role="alert">{videoError}</p>}
      <div className="motion-analysis">
        <div className="panel-title"><h2>Motion screening</h2>
          <Button variant="outline" className="view-button" disabled={!!videoError}
            onClick={progress === null ? scanRecording : () => scanner.current?.abort()}>{progress === null ? 'Scan for motion' : 'Cancel scan'}</Button>
        </div>
        <p>Compares sampled frames on this device. Camera shake and lighting changes can trigger a result.</p>
        {progress !== null && <div className="motion-progress" role="status"><progress aria-label="Motion scan progress" value={progress} max={100} />{progress}%</div>}
        {scanError && <p role="alert" className="entry-error">{scanError}</p>}
        {scan && <>
          <p className="motion-meta">{scan.samples} samples · {scan.interval.toFixed(1)}s interval · {scan.events.length} {scan.events.length === 1 ? 'segment' : 'segments'} flagged</p>
          {scan.events.map(item => <button className="motion-segment" key={item.start} onClick={() => { if (videoPlayer.current) videoPlayer.current.currentTime = item.start }}>
            <PlayIcon /><time>{clipTime(item.start)}–{clipTime(item.end)}</time><span>{Math.round(item.peak * 100)}% peak frame change</span>
          </button>)}
          {!scan.events.length && <p className="empty">No segments crossed the motion threshold.</p>}
        </>}
      </div>
    </section> : <>
      <div className="cctv-metrics">
        <span><strong>{cameras.length.toString().padStart(2, '0')}</strong> cameras</span>
        <span><strong>02:00</strong> archive length</span>
        <span><strong>{detections.length.toString().padStart(2, '0')}</strong> sample events</span>
        <span><strong>{reviewsOpen.toString().padStart(2, '0')}</strong> unlinked to review</span>
        <span className="cctv-demo"><i /> Scripted archive annotations</span>
      </div>

      <div className="cctv-grid cctv-stage">
        <div className="cctv-primary">
          <section className="cctv-monitor" aria-label="Camera viewer">
            <div className="cctv-strip"><VideoCameraIcon /><strong>{camera.id}</strong><span>{camera.label}</span><span className="cctv-strip-end">Synthetic replay</span></div>
            <div className="cctv-frame" style={{ backgroundImage: 'url(' + sampleFrame + ')', backgroundPosition: camera.position }}>
              <video key={camera.id} ref={videoPlayer} src={import.meta.env.BASE_URL + 'cctv/' + camera.replay} autoPlay loop muted playsInline
                aria-label={camera.label + ' sample video'} onPlaying={() => { setVideoError(''); setPlaying(true) }}
                onWaiting={() => setPlaying(false)} onPause={() => setPlaying(false)}
                onError={() => { setPlaying(false); setVideoError('Sample replay unavailable.') }} />
              <span className="cctv-stamp">{cameraTime(cursor)} WAT</span>
              {overlay && active?.box && <div className="detection-box" style={{ left: active.box.x + '%', top: active.box.y + '%', width: active.box.w + '%', height: active.box.h + '%' }}>
                <span>{active.box.label} <small>Sample</small></span>
              </div>}
              {liveBox()}
            </div>
            <div className="cctv-transport">
              <Button variant="ghost" size="icon-sm" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={togglePlayback}>{playing ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}</Button>
              <time>{cameraTime(cursor)}</time><span className="cctv-speed">1× replay</span>
              <Button variant="ghost" className="cctv-overlay-toggle" aria-pressed={overlay} onClick={() => setOverlay(!overlay)}><CrosshairIcon /> Overlays</Button>
            </div>
            <div className="cctv-timeline">
              <div className="cctv-track">
                {detections.map(item => <button key={item.id} type="button" className={item.id === active?.id ? 'timeline-marker selected' : 'timeline-marker'}
                  style={{ left: (item.offset / timelineLength * 100) + '%' }} aria-label={item.title + ' at ' + cameraTime(item.offset)}
                  title={item.title + ' · ' + cameraTime(item.offset)} onClick={() => openEvent(item)} />)}
                <input aria-label="Archive time" aria-valuetext={cameraTime(cursor)} type="range" min={0} max={timelineLength} value={Math.floor(cursor)} step={1} onChange={event => seekArchive(Number(event.target.value))} />
              </div>
              <div className="cctv-axis"><span>08:00</span><span>08:30</span><span>09:00</span><span>09:30</span><span>10:00</span></div>
            </div>
            {videoError && <p className="cctv-error entry-error" role="alert">{videoError}</p>}
            {motionPanel()}
          </section>

          <section aria-label="Motion event log">
            <div className="panel-title cctv-panel-title"><h2>Event log</h2><Input aria-label="Filter CCTV events" placeholder="Filter events or reference" value={query} onChange={event => setQuery(event.target.value)} /></div>
            <div className="segmented cctv-segment"><button aria-pressed={eventFilter === 'all'} onClick={() => setEventFilter('all')}>All events</button><button aria-pressed={eventFilter === 'review'} onClick={() => setEventFilter('review')}>Unlinked</button></div>
            {visibleEvents.length ? <div className="event-list">
              {visibleEvents.map(item => <button data-current={item.id === active?.id || undefined} className="event-row" key={item.id} onClick={() => openEvent(item)}>
                <time>{cameraTime(item.offset)}</time><span><strong>{item.title}</strong><small>{item.camera} / {item.id}</small></span>
                <span className={'event-state' + (item.record || reviewed.includes(item.id) ? ' positive' : ' pending')}>
                  {reviewed.includes(item.id) ? 'Reviewed' : item.record ? item.record : 'Unlinked'}
                </span>
              </button>)}
            </div> : <p className="empty">No events match the current filter.</p>}
          </section>
        </div>
        <div className="cctv-side">
          <section aria-label="Archive cameras" className="cctv-sources">
            <div className="panel-title"><h2>Camera archive</h2><span className="panel-date">4 channels</span></div>
            {cameras.map(item => <button className="cctv-source" key={item.id} type="button" aria-pressed={cameraId === item.id} onClick={() => chooseCamera(item.id)}>
              <span className="camera-thumb" style={{ backgroundImage: 'url(' + sampleFrame + ')', backgroundPosition: item.position }} />
              <span className="source-copy"><strong>{item.label}</strong><small>{item.id} / {item.location}</small></span>
              <span className="source-indicator" />
            </button>)}
            <div className="camera-note"><FilmStripIcon /> Synthetic camera loops. Screening runs on the playback frames.</div>
          </section>

          <section className="cctv-evidence" aria-label="Evidence review">
            <div className="panel-title"><h2>Evidence review</h2>{active && <span className="panel-date">{active.id}</span>}</div>
            {active ? <>
              <h3>{active.title}</h3><p>{active.observation}</p>
              <div className="evidence-check"><WarningCircleIcon /><span>{active.check}</span></div>
              <div className="evidence-actions">
                <Button variant="outline" className="review-button" onClick={() => markReviewed(active.id)}>{reviewed.includes(active.id) ? 'Reopen review' : 'Mark reviewed'}</Button>
                {active.record && <Button variant="ghost" className="review-button" onClick={() => { if (active.record) onOpenRecord(active.record) }}>Open {active.record} <ArrowRightIcon /></Button>}
              </div>
            </> : <p className="empty">Select a timeline marker or event to review its evidence.</p>}
            <div className="cctv-query">
              <h3>Ask the sample archive</h3>
              <form onSubmit={ask}><Input aria-label="Question about sample footage" placeholder="Ask about a recorded activity" value={question} onChange={event => setQuestion(event.target.value)} /><Button type="submit" size="icon-sm" aria-label="Find sample evidence"><ArrowRightIcon /></Button></form>
              {!asked && <div className="sample-prompts">{prompts.map(prompt => <button key={prompt} onClick={() => { setQuestion(prompt); setAsked(prompt) }}>{prompt}</button>)}</div>}
              {asked && <div className="cctv-answer" aria-live="polite">
                {answer.length ? answer.map(item => <div key={item.id}><p>{item.observation}</p><button onClick={() => openEvent(item)}>{item.camera} / {cameraTime(item.offset)} <ArrowRightIcon /></button></div>) : <p>No matching evidence in the sample archive. Try asking about egg collection, the hatchery, loading, or feed storage.</p>}
              </div>}
            </div>
          </section>
        </div>
      </div>
    </>}
  </div>
}
