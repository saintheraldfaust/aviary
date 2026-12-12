export type MotionInterval = { start: number; end: number; peak: number }
export type MotionScan = { samples: number; interval: number; events: MotionInterval[] }

export type MotionRegion = { left: number; top: number; width: number; height: number }
export const liveThreshold = 0.18

export function createMotionSampler() {
  const canvas = document.createElement('canvas')
  const width = 96
  const height = 54
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Frame sampling is unavailable on this device.')
  let previous: Uint8Array | undefined

  return {
    reset() { previous = undefined },
    sample(video: HTMLVideoElement) {
      context.drawImage(video, 0, 0, width, height)
      const rgba = context.getImageData(0, 0, width, height).data
      const light = new Uint8Array(width * height)
      const tiles = new Uint16Array(8 * 6)
      let changed = 0
      for (let j = 0; j < light.length; j++) {
        const offset = j * 4
        light[j] = (rgba[offset] * 3 + rgba[offset + 1] * 6 + rgba[offset + 2]) / 10
        if (previous && Math.abs(light[j] - previous[j]) >= 24) {
          changed++
          const col = Math.floor((j % width) / 12)
          const row = Math.floor(j / (width * 9))
          tiles[row * 8 + col]++
        }
      }
      previous = light

      let minX = 8
      let minY = 6
      let maxX = -1
      let maxY = -1
      let peakTile = 0
      tiles.forEach((count, index) => {
        const ratio = count / 108
        peakTile = Math.max(peakTile, ratio)
        if (ratio < liveThreshold) return
        const x = index % 8
        const y = Math.floor(index / 8)
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      })
      const region: MotionRegion | undefined = maxX < 0 ? undefined : {
        left: minX / 8 * 100, top: minY / 6 * 100,
        width: (maxX - minX + 1) / 8 * 100, height: (maxY - minY + 1) / 6 * 100,
      }
      return { change: changed / light.length, peakTile, region }
    },
  }
}

function waitForMedia(video: HTMLVideoElement, eventName: string, signal: AbortSignal, start: () => void) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const timer = window.setTimeout(() => finish(new Error('Reading the recording timed out.')), 8000)

    function finish(error?: Error) {
      window.clearTimeout(timer)
      video.removeEventListener(eventName, ready)
      video.removeEventListener('error', failed)
      signal.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }

    function ready() { finish() }
    function failed() { finish(new Error('This file could not be decoded on this device.')) }
    function abort() { finish(new DOMException('Scan cancelled', 'AbortError')) }

    video.addEventListener(eventName, ready, { once: true })
    video.addEventListener('error', failed, { once: true })
    signal.addEventListener('abort', abort, { once: true })
    try { start() } catch { failed() }
  })
}

export async function scanMotion(url: string, signal: AbortSignal, report: (percentage: number) => void): Promise<MotionScan> {
  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  const sampler = createMotionSampler()
  try {
    await waitForMedia(video, 'loadeddata', signal, () => { video.src = url })
    if (!Number.isFinite(video.duration) || video.duration < 0.5) throw new Error('The recording is too short or has no readable duration.')
    const interval = Math.max(0.5, video.duration / 120)
    const samples = Math.ceil(video.duration / interval)
    const events: MotionInterval[] = []
    for (let i = 0; i < samples; i++) {
      signal.throwIfAborted()
      const seconds = i * interval
      if (i > 0) await waitForMedia(video, 'seeked', signal, () => { video.currentTime = seconds })
      const { change } = sampler.sample(video)
      if (change >= 0.075) {
        const last = events.at(-1)
        const end = Math.min(seconds + interval, video.duration)
        if (last && seconds <= last.end + 0.001) {
          last.end = end
          last.peak = Math.max(last.peak, change)
        } else {
          events.push({ start: Math.max(0, seconds - interval), end, peak: change })
        }
      }
      report(Math.round((i + 1) / samples * 100))
    }
    return { samples, interval, events }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}

export function clipTime(seconds: number) {
  const total = Math.floor(seconds)
  return [Math.floor(total / 3600), Math.floor(total % 3600 / 60), total % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
}
