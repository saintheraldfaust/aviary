import { useEffect, useState, type RefObject } from 'react'
import { createMotionSampler, type MotionRegion } from './motion'

type LiveEvent = { id: number; start: number; end: number; peak: number }
type MotionStatus = 'waiting' | 'screening' | 'paused' | 'unavailable'
export type MotionSample = { number: number; time: number; change: number; peak: number }
type LiveMotion = { status: MotionStatus; sampled: number; region?: MotionRegion; samples: MotionSample[]; events: LiveEvent[] }

export const motionWindow = 32
const initial: LiveMotion = { status: 'waiting', sampled: 0, samples: [], events: [] }
const cadence = 250

export function useLiveMotion(player: RefObject<HTMLVideoElement | null>, source: string) {
  const [readout, setReadout] = useState<{ source: string; motion: LiveMotion }>({ source, motion: initial })

  useEffect(() => {
    const video = player.current
    if (!video) return
    let motion = initial
    let timer: number | undefined
    let lastTime: number | undefined
    let lastTick: number | undefined
    let candidate: LiveEvent | undefined
    let openEvent: LiveEvent | undefined
    let sequence = 0

    function update(next: LiveMotion) {
      motion = next
      setReadout({ source, motion })
    }

    function stop(status: MotionStatus) {
      window.clearInterval(timer)
      timer = undefined
      candidate = undefined
      openEvent = undefined
      lastTime = undefined
      lastTick = undefined
      update({ ...motion, region: undefined, status })
    }

    let sampler: ReturnType<typeof createMotionSampler>
    try { sampler = createMotionSampler() } catch {
      update({ ...initial, status: 'unavailable' })
      return
    }

    function sample() {
      if (!video || video.paused || video.seeking || video.readyState < 2) return
      const seconds = video.currentTime
      if (seconds === lastTime) return
      const now = performance.now()
      const gap = lastTime !== undefined && (seconds < lastTime || seconds - lastTime > 1 || now - (lastTick ?? now) > 1250)
      if (gap) {
        sampler.reset()
        candidate = undefined
        openEvent = undefined
      }
      try {
        const { change, peakTile, region } = sampler.sample(video)
        let events = motion.events
        if (region) {
          if (openEvent) {
            openEvent = { ...openEvent, end: seconds, peak: Math.max(openEvent.peak, peakTile) }
            events = [openEvent, ...events.slice(1)]
          } else if (candidate) {
            openEvent = { ...candidate, end: seconds, peak: Math.max(candidate.peak, peakTile) }
            events = [openEvent, ...events].slice(0, 30)
            candidate = undefined
          } else {
            candidate = { id: ++sequence, start: gap ? seconds : lastTime ?? seconds, end: seconds, peak: peakTile }
          }
        } else {
          candidate = undefined
          openEvent = undefined
        }
        lastTime = seconds
        lastTick = now
        const sampled = motion.sampled + 1
        const current = { number: sampled, time: seconds, change, peak: peakTile }
        const samples = gap ? [current] : [...motion.samples.slice(-(motionWindow - 1)), current]
        update({ status: 'screening', sampled, samples, events, region: openEvent ? region : undefined })
      } catch { stop('unavailable') }
    }

    function start() {
      if (timer !== undefined) return
      sampler.reset()
      sample()
      if (motion.status !== 'unavailable') timer = window.setInterval(sample, cadence)
    }

    const pause = () => stop('paused')
    const seek = () => {
      sampler.reset()
      candidate = undefined
      openEvent = undefined
      lastTime = undefined
      lastTick = undefined
      update({ ...motion, region: undefined, samples: [] })
    }
    const error = () => stop('unavailable')
    video.addEventListener('playing', start)
    video.addEventListener('pause', pause)
    video.addEventListener('ended', pause)
    video.addEventListener('seeking', seek)
    video.addEventListener('error', error)
    if (!video.paused && video.readyState >= 2) start()
    return () => {
      window.clearInterval(timer)
      video.removeEventListener('playing', start)
      video.removeEventListener('pause', pause)
      video.removeEventListener('ended', pause)
      video.removeEventListener('seeking', seek)
      video.removeEventListener('error', error)
    }
  }, [player, source])

  return readout.source === source ? readout.motion : initial
}
