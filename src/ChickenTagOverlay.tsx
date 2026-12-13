import { useLayoutEffect, useRef } from 'react'
import type { TaggedBird } from './chickenVision'

export function ChickenTagOverlay({ frame, birds }: { frame: ImageBitmap; birds: TaggedBird[] }) {
  const overlay = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = overlay.current
    if (!canvas) return

    function draw() {
      if (!canvas || !frame.width || !frame.height) return
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const dpi = window.devicePixelRatio || 1
      canvas.width = Math.round(width * dpi)
      canvas.height = Math.round(height * dpi)
      const context = canvas.getContext('2d')
      if (!context) return
      context.scale(dpi, dpi)
      const scale = Math.min(width / frame.width, height / frame.height)
      const imageWidth = frame.width * scale
      const imageHeight = frame.height * scale
      const left = (width - imageWidth) / 2
      const top = (height - imageHeight) / 2
      context.fillStyle = '#000'
      context.fillRect(0, 0, width, height)
      context.drawImage(frame, left, top, imageWidth, imageHeight)
      context.lineWidth = 1
      context.strokeStyle = '#75edc3'
      context.font = '600 9px ui-monospace, monospace'
      context.textBaseline = 'top'
      for (const bird of birds) {
        const x = left + bird.x * imageWidth
        const y = top + bird.y * imageHeight
        const w = bird.width * imageWidth
        const h = bird.height * imageHeight
        context.strokeRect(x, y, w, h)
        const label = String(bird.id)
        const labelWidth = context.measureText(label).width + 5
        const labelY = y >= top + 11 ? y - 11 : y
        context.fillStyle = '#143b32'
        context.fillRect(x, labelY, labelWidth, 11)
        context.fillStyle = '#b8ffe5'
        context.fillText(label, x + 2, labelY + 1)
      }
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [birds, frame])

  return <canvas ref={overlay} className="chicken-tags" aria-hidden="true" />
}
