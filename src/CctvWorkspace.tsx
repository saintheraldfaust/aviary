import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { ArrowRightIcon, CrosshairIcon, FilmStripIcon, PlayIcon, UploadSimpleIcon, VideoCameraIcon, WarningCircleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cameras, cameraTime, detections, timelineLength } from './cctv'
import { clipTime, scanMotion, type MotionScan } from './motion'
import { useLiveMotion } from './useLiveMotion'
import { MotionWaveform } from './MotionWaveform'
import { useChickenVision } from './useChickenVision'
import { ChickenTagOverlay } from './ChickenTagOverlay'
import type { VisionSettings } from './chickenVision'
import { labelOf, loadRecording, referenceClip, referencePoster, type Workspace } from './workspace'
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

export function CctvWorkspace({ workspace, onOpenRecord, onSettings, archiveOpen, onArchiveChange, sensorRail }: {
  workspace: Workspace; onOpenRecord: (reference: string) => void; onSettings: () => void
  archiveOpen: boolean; onArchiveChange: (open: boolean) => void; sensorRail?: (houseId: string) => ReactNode
}) {
  const channels = workspace.channels.filter(item => !item.archived)
  const [channelId, setChannelId] = useState(() => channels.find(item => item.source !== 'none')?.id ?? channels[0]?.id ?? '')
  const [recording, setRecording] = useState<{ id: string; url?: string; error?: string }>()
  const channel = channels.find(item => item.id === channelId) ?? channels[0]
  const recordingId = !archiveOpen && channel?.source === 'recording' ? channel.recordingId : ''
  const channelUrl = channel?.source === 'reference' ? referenceClip : channel?.source === 'url' ? channel.url :
    recordingId && recording?.id === recordingId ? recording.url : undefined
  const [cameraId, setCameraId] = useState<typeof cameras[number]['id']>('CAM-03')
  const [cursor, setCursor] = useState(detections[3].offset)
  const [archiveEvent, setArchiveEvent] = useState(detections[3].id)
  const [overlay, setOverlay] = useState(true)
  const [chickenVision, setChickenVision] = useState(false)
  const [visionSettings, setVisionSettings] = useState<VisionSettings>({ confidence: 0.3, mode: 'dense', includeFrame: false })
  const birdTags = visionSettings.includeFrame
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
  const sourceKey = archiveOpen ? 'archive' : cameraStream?.id ?? imported?.url ?? ((channel?.id ?? 'no-channel') + '/' + (channelUrl ?? 'no-source'))
  const hasPlayer = !archiveOpen && !!(cameraStream || imported || channelUrl)
  const reference = !cameraStream && !imported && channel?.source === 'reference'
  const recordingError = recordingId && recording?.id === recordingId ? recording.error : undefined
  const live = useLiveMotion(videoPlayer, sourceKey)
  const vision = useChickenVision(videoPlayer, sourceKey, chickenVision && hasPlayer && !videoError, visionSettings)
  const taggedFrame = chickenVision && birdTags ? vision.frame : undefined
  const visibleEvents = detections.filter(item =>
    (eventFilter === 'all' || (!item.record && !reviewed.includes(item.id))) &&
    [item.title, item.id, item.camera, item.record, cameraTime(item.offset)].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  )
  const answer = asked ? findEvidence(asked) : []
  const reviewsOpen = detections.filter(item => !item.record && !reviewed.includes(item.id)).length

  useEffect(() => {
    if (!recordingId) return
    let cancelled = false
    let objectUrl: string | undefined
    void loadRecording(recordingId).then(blob => {
      if (cancelled) return
      if (!blob) { setRecording({ id: recordingId, error: 'The saved recording is unavailable on this device.' }); return }
      objectUrl = URL.createObjectURL(blob)
      setRecording({ id: recordingId, url: objectUrl })
    }).catch(() => {
      if (!cancelled) setRecording({ id: recordingId, error: 'Unable to read the saved recording.' })
    })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [recordingId])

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
    setImported({ name: file.name, url: URL.createObjectURL(file) })
  }

  function returnToChannels() {
    cameraRequest.current++
    setCameraPending(false)
    setCameraStream(null)
    setImported(null)
    onArchiveChange(false)
    resetRecording()
  }

  function showSampleArchive() {
    returnToChannels()
    onArchiveChange(true)
  }

  function selectChannel(id: string) {
    returnToChannels()
    setChannelId(id)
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
  }

  function motionPanel() {
    return <section className="realtime-screening" aria-label="Real-time motion screening">
      <div className="realtime-heading">
        <strong>Real-time motion screening</strong>
        <span className={live.status === 'screening' ? 'realtime-status positive' : 'realtime-status'}>
          <i />{live.status === 'screening' ? 'Screening' : live.status === 'paused' ? 'Paused' : live.status === 'unavailable' ? 'Unavailable' : 'Waiting for frames'}
        </span>
      </div>
      <MotionWaveform key={sourceKey} samples={live.samples} sampled={live.sampled} />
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
    return overlay && !taggedFrame && live.region && <div className="live-region" aria-hidden="true" style={{
      left: live.region.left + '%', top: live.region.top + '%', width: live.region.width + '%', height: live.region.height + '%',
    }}><span>Motion</span></div>
  }

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (question.trim()) setAsked(question.trim())
  }

  return <div className="cctv">
    <div className="monitor-toolbar">
      <div><h2>{archiveOpen ? 'Sample investigation' : 'Camera feed'}</h2><p>{archiveOpen ? '12 Dec 2026 · 08:00–10:00 WAT' : 'Motion screening and local vision'}</p></div>
      <div className="cctv-actions">
        {archiveOpen ? <Button variant="outline" onClick={returnToChannels}>Channel monitor</Button> :
          <Button variant="outline" onClick={showSampleArchive}>Sample investigation</Button>}
        <Button variant="outline" onClick={onSettings}>Manage channels</Button>
      </div>
    </div>
    {!archiveOpen ? <>
      <div className="cctv-grid cctv-stage">
        <div className="cctv-primary">
          <section className="cctv-monitor" aria-label="Channel player">
            <div className="cctv-strip"><VideoCameraIcon /><strong>{cameraStream ? 'LOCAL CAMERA' : imported ? 'LOCAL RECORDING' : channel?.name ?? 'NO CHANNEL'}</strong>
              <span className="cctv-strip-end">{taggedFrame ? 'Tagged frames' : reference ? 'Reference recording' : cameraStream ? 'Device feed' : imported?.name ?? 'Configured source'}</span>
            </div>
            {hasPlayer ? <div className={`cctv-video-shell cctv-channel-video${cameraStream ? '' : ' cctv-playback'}`}>
              <video key={sourceKey} ref={videoPlayer} controls={!cameraStream} autoPlay playsInline muted
                src={cameraStream ? undefined : imported?.url ?? channelUrl} loop={reference}
                crossOrigin={!imported && !cameraStream && channel?.source === 'url' ? 'anonymous' : undefined}
                poster={reference ? referencePoster : undefined} aria-label="Channel video"
                onError={() => setVideoError(channel?.source === 'url' && !imported ? 'This URL could not be loaded. Use a browser-playable video source that allows cross-origin access.' : 'This recording could not be played. Try a supported MP4 or WebM file.')} />
              {liveBox()}
              {taggedFrame && <ChickenTagOverlay frame={taggedFrame} birds={vision.birds} />}
            </div> : <div className="cctv-no-source">
              <VideoCameraIcon /><strong>{recordingId && !recordingError ? 'Loading recording' : 'No video playing'}</strong>
              <span>{channel?.source === 'device' ? 'Start your local camera to view this channel.' : 'Assign a source in workspace settings or import a recording.'}</span>
            </div>}
            {reference && <p className="camera-note cctv-attribution">Reference footage by Ishiai · <a href="https://commons.wikimedia.org/wiki/File:Granja.webm" target="_blank" rel="noreferrer">Wikimedia Commons</a> · CC BY-SA 4.0. Handheld camera movement can trigger screening.</p>}
            {(videoError || recordingError) && <p className="cctv-error entry-error" role="alert">{videoError || recordingError}</p>}
            {hasPlayer && motionPanel()}
          </section>
          {imported && <div className="motion-analysis">
            <div className="panel-title"><h2>Whole-file scan</h2>
              <Button variant="outline" className="view-button" disabled={!!videoError}
                onClick={progress === null ? scanRecording : () => scanner.current?.abort()}>{progress === null ? 'Scan for motion' : 'Cancel scan'}</Button>
            </div>
            {progress !== null && <div className="motion-progress" role="status"><progress aria-label="Motion scan progress" value={progress} max={100} />{progress}%</div>}
            {scanError && <p role="alert" className="entry-error">{scanError}</p>}
            {scan && <>
              <p className="motion-meta">{scan.samples} samples · {scan.interval.toFixed(1)}s interval · {scan.events.length} {scan.events.length === 1 ? 'segment' : 'segments'} flagged</p>
              {scan.events.map(item => <button className="motion-segment" key={item.start} onClick={() => { if (videoPlayer.current) videoPlayer.current.currentTime = item.start }}>
                <PlayIcon /><time>{clipTime(item.start)}–{clipTime(item.end)}</time><span>{Math.round(item.peak * 100)}% peak frame change</span>
              </button>)}
              {!scan.events.length && <p className="empty">No segments crossed the motion threshold.</p>}
            </>}
          </div>}
        </div>
        <div className="cctv-side monitor-side">
          {sensorRail?.(cameraStream || imported ? '' : channel?.houseId ?? '')}
          <section aria-label="Configured channels">
            <div className="panel-title"><h2>Channels</h2><span className="panel-date">{channels.length} active</span></div>
            {channels.length ? channels.map(item => <button className="channel-row" key={item.id} aria-pressed={channel?.id === item.id && !cameraStream && !imported} onClick={() => selectChannel(item.id)}>
              <VideoCameraIcon /><span><strong>{item.name}</strong><small>{labelOf(workspace.houses, item.houseId) || ({ reference: 'Bundled recording', recording: 'Saved recording', url: 'Video URL', device: 'Local camera', none: 'Unassigned' })[item.source]}</small></span>
            </button>) : <p className="empty">Add a camera channel in workspace settings.</p>}
            <div className="channel-actions">
              {cameraStream ? <Button variant="outline" onClick={returnToChannels}>Stop camera</Button> :
                <Button variant="outline" disabled={cameraPending} onClick={connectCamera}><VideoCameraIcon />{cameraPending ? 'Connecting…' : 'Use local camera'}</Button>}
              <Button variant="outline" onClick={() => picker.current?.click()}><UploadSimpleIcon /> Import recording</Button>
              {imported && <Button variant="ghost" onClick={returnToChannels}>Close recording</Button>}
              {hasPlayer && <Button variant="ghost" aria-pressed={overlay} onClick={() => setOverlay(!overlay)}><CrosshairIcon /> Motion overlay</Button>}
            </div>
            {cameraError && <p className="cctv-error entry-error" role="alert">{cameraError}</p>}
            {hasPlayer && <section className="chicken-vision-panel" aria-label="Chicken detection">
              <div className="panel-title chicken-vision-title"><h2>Chicken detection</h2><span className="panel-date">{chickenVision && vision.provider ? `Local / ${vision.provider}` : 'Local experiment'}</span></div>
              <div className="chicken-readout">
                <span><strong data-testid="chicken-count">{chickenVision && vision.status === 'detecting' ? vision.birds.length : '—'}</strong> in the sampled frame</span>
                {chickenVision && vision.elapsedMs !== undefined && vision.frameTime !== undefined && <small>{clipTime(vision.frameTime)} · {vision.elapsedMs} ms / scan</small>}
              </div>
              <div className="chicken-controls">
                <Button variant={chickenVision ? 'outline' : 'default'} disabled={!!videoError} onClick={() => setChickenVision(!chickenVision)}>
                  {chickenVision ? 'Stop detection' : 'Start chicken detection'}
                </Button>
                <label className="chicken-tag-toggle"><input type="checkbox" checked={birdTags} disabled={!chickenVision} onChange={event => setVisionSettings({ ...visionSettings, includeFrame: event.target.checked })} /> Tag all detections</label>
              </div>
              <div className="chicken-settings">
                <label htmlFor="chicken-mode">Scan mode</label>
                <select id="chicken-mode" value={visionSettings.mode} onChange={event => setVisionSettings({ ...visionSettings, mode: event.target.value === 'dense' ? 'dense' : 'overview' })}>
                  <option value="overview">Full-frame</option><option value="dense">Dense flock (4 tiles)</option>
                </select>
                <label htmlFor="chicken-confidence">Confidence</label>
                <select id="chicken-confidence" value={visionSettings.confidence} onChange={event => setVisionSettings({ ...visionSettings, confidence: Number(event.target.value) })}>
                  {[0.2, 0.3, 0.4, 0.5, 0.6].map(value => <option value={value} key={value}>{value * 100}% minimum</option>)}
                </select>
              </div>
              {chickenVision && vision.status === 'loading' && <p className="chicken-note" role="status">Loading local chicken model…</p>}
              {chickenVision && vision.status === 'waiting' && <p className="chicken-note" role="status">Waiting for a frame…</p>}
              {chickenVision && vision.error && <p className="entry-error" role="alert">{vision.error}</p>}
              <p className="chicken-note">Tags update with each analyzed frame. Distant or obscured birds can be missed, and tag IDs can change.</p>
            </section>}
            <input ref={picker} type="file" accept="video/*,.mkv" aria-label="Choose local recording" className="sr-only" tabIndex={-1} onChange={importVideo} />
          </section>
        </div>
      </div>
    </> : <>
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
            <div className="cctv-strip"><VideoCameraIcon /><strong>{camera.id}</strong><span>{camera.label}</span><span className="cctv-strip-end">Sample evidence still</span></div>
            <div className="cctv-frame" style={{ backgroundImage: 'url(' + sampleFrame + ')', backgroundPosition: camera.position }}>
              <span className="cctv-stamp">{cameraTime(cursor)} WAT</span>
              {overlay && active?.box && <div className="detection-box" style={{ left: active.box.x + '%', top: active.box.y + '%', width: active.box.w + '%', height: active.box.h + '%' }}>
                <span>{active.box.label} <small>Sample</small></span>
              </div>}
            </div>
            <div className="cctv-transport">
              <time>{cameraTime(cursor)}</time><span className="cctv-speed">Archive cursor</span>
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
            <div className="panel-title"><h2>Camera archive</h2><span className="panel-date">{cameras.length} archival views</span></div>
            {cameras.map(item => <button className="cctv-source" key={item.id} type="button" aria-pressed={cameraId === item.id} onClick={() => chooseCamera(item.id)}>
              <span className="camera-thumb" style={{ backgroundImage: 'url(' + sampleFrame + ')', backgroundPosition: item.position }} />
              <span className="source-copy"><strong>{item.label}</strong><small>{item.id} / {item.location}</small></span>
              <span className="source-indicator" />
            </button>)}
            <div className="camera-note"><FilmStripIcon /> These generated stills illustrate the sample investigation.</div>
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
