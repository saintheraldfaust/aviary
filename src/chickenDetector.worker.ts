/// <reference lib="webworker" />
import { env, InferenceSession, Tensor } from 'onnxruntime-web/webgpu'
import wasmModule from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import wasmBinary from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import { suppressOverlaps, type BirdDetection, type VisionFrame, type VisionMessage, type VisionResult } from './chickenVision'

const modelSize = 640
const pixels = modelSize * modelSize
const worker = self as unknown as DedicatedWorkerGlobalScope

env.wasm.numThreads = 1
env.wasm.proxy = false
env.wasm.wasmPaths = { mjs: new URL(wasmModule, self.location.href).href, wasm: new URL(wasmBinary, self.location.href).href }

const context = new OffscreenCanvas(modelSize, modelSize).getContext('2d', { willReadFrequently: true })
let session: InferenceSession | undefined

type Tile = { x: number; y: number; width: number; height: number; bounds?: [number, number, number, number] }

function announce(result: VisionResult) {
  worker.postMessage(result)
}

async function initialize(modelUrl: string) {
  try {
    const response = await fetch(modelUrl)
    if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) throw new Error()
    const model = await response.arrayBuffer()
    const options = { graphOptimizationLevel: 'all' } as const
    if ('gpu' in navigator) {
      try {
        session = await InferenceSession.create(model, { ...options, executionProviders: ['webgpu'] })
        // Compile and validate the GPU kernels before accepting video frames.
        const probe = new Tensor('float32', new Float32Array(pixels * 3), [1, 3, modelSize, modelSize])
        const output = await session.run({ [session.inputNames[0]]: probe }).finally(() => probe.dispose())
        for (const tensor of Object.values(output)) tensor.dispose()
        announce({ kind: 'ready', provider: 'WebGPU' })
        return
      } catch {
        await session?.release()
      }
    }
    session = await InferenceSession.create(model, { ...options, executionProviders: ['wasm'] })
    announce({ kind: 'ready', provider: 'CPU' })
  } catch {
    announce({ kind: 'error', message: 'The local chicken model could not be loaded. See Chicken detection in the README.' })
  }
}

function tilesFor(width: number, height: number, mode: VisionFrame['settings']['mode']): Tile[] {
  if (mode === 'overview') return [{ x: 0, y: 0, width, height }]
  const columns = 2
  const rows = 2
  const cellWidth = width / columns
  const cellHeight = height / rows
  const tileWidth = Math.ceil(cellWidth * 1.25)
  const tileHeight = Math.ceil(cellHeight * 1.25)
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column): Tile => {
      const left = column * cellWidth
      const top = row * cellHeight
      return {
        x: Math.max(0, Math.min(width - tileWidth, Math.round(left - (tileWidth - cellWidth) / 2))),
        y: Math.max(0, Math.min(height - tileHeight, Math.round(top - (tileHeight - cellHeight) / 2))),
        width: tileWidth,
        height: tileHeight,
        bounds: [left, top, left + cellWidth, top + cellHeight],
      }
    }),
  ).flat()
}

async function detectTile(bitmap: ImageBitmap, tile: Tile, confidence: number) {
  if (!context || !session) throw new Error('Vision session unavailable')
  const scale = Math.min(modelSize / tile.width, modelSize / tile.height)
  const w = Math.round(tile.width * scale)
  const h = Math.round(tile.height * scale)
  const left = Math.floor((modelSize - w) / 2)
  const top = Math.floor((modelSize - h) / 2)
  context.fillStyle = '#727272'
  context.fillRect(0, 0, modelSize, modelSize)
  context.drawImage(bitmap, tile.x, tile.y, tile.width, tile.height, left, top, w, h)
  const { data } = context.getImageData(0, 0, modelSize, modelSize)
  const image = new Float32Array(pixels * 3)
  for (let i = 0; i < pixels; i++) {
    image[i] = data[i * 4] / 255
    image[pixels + i] = data[i * 4 + 1] / 255
    image[pixels * 2 + i] = data[i * 4 + 2] / 255
  }
  const [input] = session.inputNames
  const tensor = new Tensor('float32', image, [1, 3, modelSize, modelSize])
  const outputs = await session.run({ [input]: tensor }).finally(() => tensor.dispose())
  const output = outputs[session.outputNames[0]]
  try {
    const [, attrs, anchors] = output.dims
    const values = output.data
    if (!(values instanceof Float32Array) || attrs !== 5 || !anchors) throw new Error('Unexpected model output')
    const accepted: BirdDetection[] = []
    for (let i = 0; i < anchors; i++) {
      const score = values[i + 4 * anchors]
      if (score < confidence) continue
      const x = tile.x + (values[i] - left) / scale
      const y = tile.y + (values[i + anchors] - top) / scale
      if (x < tile.x || x >= tile.x + tile.width || y < tile.y || y >= tile.y + tile.height) continue
      if (tile.bounds) {
        const [x0, y0, x1, y1] = tile.bounds
        if (x < x0 || x >= x1 || y < y0 || y >= y1) continue
      }
      const halfWidth = values[i + 2 * anchors] / (2 * scale)
      const halfHeight = values[i + 3 * anchors] / (2 * scale)
      const x0 = Math.max(tile.x, x - halfWidth)
      const y0 = Math.max(tile.y, y - halfHeight)
      const x1 = Math.min(tile.x + tile.width, x + halfWidth)
      const y1 = Math.min(tile.y + tile.height, y + halfHeight)
      if (x1 > x0 && y1 > y0) accepted.push({
        x: x0 / bitmap.width, y: y0 / bitmap.height,
        width: (x1 - x0) / bitmap.width, height: (y1 - y0) / bitmap.height,
        score,
      })
    }
    return suppressOverlaps(accepted, 0.5)
  } finally {
    for (const item of Object.values(outputs)) item.dispose()
  }
}

async function detect({ bitmap, settings, sequence }: VisionFrame) {
  const start = performance.now()
  let transferred = false
  try {
    const candidates: BirdDetection[] = []
    for (const tile of tilesFor(bitmap.width, bitmap.height, settings.mode)) {
      candidates.push(...await detectTile(bitmap, tile, settings.confidence))
    }
    const result: VisionResult = {
      kind: 'detections', sequence, detections: suppressOverlaps(candidates, 0.5),
      elapsedMs: Math.round(performance.now() - start),
      frame: settings.includeFrame ? bitmap : undefined,
    }
    worker.postMessage(result, settings.includeFrame ? [bitmap] : [])
    transferred = settings.includeFrame
  } catch {
    announce({ kind: 'error', message: 'Chicken detection failed on this frame. Restart the detector to try again.' })
  } finally { if (!transferred) bitmap.close() }
}

worker.addEventListener('message', (event: MessageEvent<VisionMessage>) => {
  const message = event.data
  if (message.kind === 'initialize') void initialize(message.modelUrl)
  else void detect(message)
})
