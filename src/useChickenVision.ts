import { useEffect, useRef, useState, type RefObject } from 'react'
import { createBirdTracker, type TaggedBird, type VisionMessage, type VisionResult, type VisionSettings } from './chickenVision'

type Readout = {
  status: 'loading' | 'waiting' | 'detecting' | 'error'
  birds: TaggedBird[]
  elapsedMs?: number
  frameTime?: number
  frame?: ImageBitmap
  provider?: 'CPU' | 'WebGPU'
  error?: string
}

const loading: Readout = { status: 'loading', birds: [] }
const modelPath = import.meta.env.BASE_URL + 'vision/chicken-detector.onnx'

export function useChickenVision(player: RefObject<HTMLVideoElement | null>, source: string, enabled: boolean, settings: VisionSettings) {
  const [readout, setReadout] = useState<{ source: string; data: Readout }>({ source, data: loading })
  const currentSettings = useRef(settings)
  useEffect(() => { currentSettings.current = settings }, [settings])

  useEffect(() => {
    const video = player.current
    if (!enabled || !video) return

    const tracker = createBirdTracker()
    const worker = new Worker(new URL('./chickenDetector.worker.ts', import.meta.url), { type: 'module' })
    let disposed = false
    let ready = false
    let provider: Readout['provider']
    let capturing = false
    let request: { sequence: number; generation: number; time: number; settings: VisionSettings } | undefined
    let lastTime: number | undefined
    let lastSettings: VisionSettings | undefined
    let generation = 0
    let sequence = 0
    let timer: number | undefined
    let currentFrame: ImageBitmap | undefined

    function update(data: Readout) {
      if (currentFrame !== data.frame) currentFrame?.close()
      currentFrame = data.frame
      if (!disposed) setReadout({ source, data })
    }

    function fail(message: string) {
      ready = false
      window.clearInterval(timer)
      worker.terminate()
      update({ status: 'error', birds: [], error: message })
    }

    async function sample() {
      if (!video || !ready || capturing || request || video.seeking || video.readyState < 2) return
      const time = video.currentTime
      const config = currentSettings.current
      if (time === lastTime && config === lastSettings) return
      const captureGeneration = generation
      capturing = true
      try {
        const bitmap = await createImageBitmap(video)
        if (disposed || !ready || captureGeneration !== generation) {
          bitmap.close()
          return
        }
        request = { sequence: ++sequence, generation, time, settings: config }
        lastTime = time
        lastSettings = config
        const message: VisionMessage = { kind: 'frame', sequence, bitmap, settings: config }
        worker.postMessage(message, [bitmap])
      } catch {
        fail('This video source does not expose frames for local detection.')
      } finally { capturing = false }
    }

    function reset() {
      generation++
      tracker.reset()
      lastTime = undefined
      if (ready) update({ status: 'waiting', birds: [], provider })
    }

    worker.onmessage = (event: MessageEvent<VisionResult>) => {
      const result = event.data
      if (result.kind === 'ready') {
        ready = true
        provider = result.provider
        update({ status: 'waiting', birds: [], provider })
        timer = window.setInterval(() => void sample(), 125)
        void sample()
      } else if (result.kind === 'detections') {
        const completed = request
        request = undefined
        if (completed?.sequence !== result.sequence || completed.generation !== generation || completed.settings !== currentSettings.current) {
          result.frame?.close()
          return
        }
        update({ status: 'detecting', birds: tracker.tag(result.detections), elapsedMs: result.elapsedMs, frameTime: completed.time, frame: result.frame, provider })
      } else fail(result.message)
    }
    worker.onerror = () => fail('The local vision worker could not start.')
    video.addEventListener('seeking', reset)
    update(loading)
    const initialize: VisionMessage = { kind: 'initialize', modelUrl: new URL(modelPath, document.baseURI).href }
    worker.postMessage(initialize)

    return () => {
      disposed = true
      window.clearInterval(timer)
      video.removeEventListener('seeking', reset)
      worker.terminate()
      currentFrame?.close()
    }
  }, [player, source, enabled])

  return enabled && readout.source === source ? readout.data : loading
}
