import { useState, type PointerEvent } from 'react'
import { clipTime, liveThreshold } from './motion'
import { motionWindow, type MotionSample } from './useLiveMotion'

function percent(value: number) {
  return Math.round(value * 100) + '%'
}

function sampleTime(time: number) {
  return clipTime(time) + '.' + String(Math.floor(time * 1000) % 1000).padStart(3, '0')
}

export function MotionWaveform({ samples, sampled }: { samples: MotionSample[]; sampled: number }) {
  const [hovered, setHovered] = useState<number>()
  const [selected, setSelected] = useState<number>()
  const inspected = samples.find(sample => sample.number === (hovered ?? selected))
  const current = inspected ?? samples.at(-1)
  const padding = motionWindow - samples.length

  function inspectPointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const index = Math.min(motionWindow - 1, Math.floor((event.clientX - left) / width * motionWindow))
    setHovered(samples[index - padding]?.number)
  }

  return <>
    <div className="motion-waveform" onPointerMove={inspectPointer} onPointerLeave={() => setHovered(undefined)}>
      <div className="motion-wave" aria-hidden="true">
        {Array.from({ length: motionWindow }, (_, index) => {
          const sample = samples[index - padding]
          const peak = sample?.peak ?? 0
          return <i key={index} className={peak >= liveThreshold ? 'elevated' : undefined}
            data-inspected={sample !== undefined && sample === inspected ? true : undefined}
            style={{ height: Math.max(5, peak * 100) + '%' }} />
        })}
      </div>
      {current && samples.length > 1 && <input className="motion-wave-scrubber" type="range" aria-label="Inspect recent motion samples"
        aria-valuetext={sampleTime(current.time) + ' video time, ' + percent(current.peak) + ' peak region change, ' + percent(current.change) + ' frame change'}
        min={0} max={samples.length - 1} value={samples.indexOf(current)}
        style={{ width: (samples.length / motionWindow * 100) + '%' }}
        onChange={event => {
          setHovered(undefined)
          setSelected(samples[Number(event.target.value)]?.number)
        }}
        onBlur={() => setSelected(undefined)} />}
    </div>
    <div className="realtime-summary">
      <span className="motion-sample-copy">
        {inspected && <time dateTime={'PT' + inspected.time.toFixed(3) + 'S'}>{sampleTime(inspected.time)}</time>}
        <span>Peak region <strong>{current ? percent(current.peak) : '—'}</strong></span>
        <span>Frame change <strong>{current ? percent(current.change) : '—'}</strong></span>
      </span>
      <span>{sampled} frames sampled</span>
    </div>
  </>
}
