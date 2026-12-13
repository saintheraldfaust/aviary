export type DetectionMode = 'overview' | 'dense'
export type VisionSettings = { confidence: number; mode: DetectionMode; includeFrame: boolean }
export type BirdDetection = { x: number; y: number; width: number; height: number; score: number }
export type TaggedBird = BirdDetection & { id: number }
export type VisionFrame = {
  kind: 'frame'
  sequence: number
  bitmap: ImageBitmap
  settings: VisionSettings
}
export type VisionMessage =
  | { kind: 'initialize'; modelUrl: string }
  | VisionFrame
export type VisionResult =
  | { kind: 'ready'; provider: 'WebGPU' | 'CPU' }
  | { kind: 'error'; message: string }
  | { kind: 'detections'; sequence: number; detections: BirdDetection[]; elapsedMs: number; frame?: ImageBitmap }

type Track = { bird: TaggedBird; missed: number }

function areaOfIntersection(a: BirdDetection, b: BirdDetection) {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
}

function overlap(a: BirdDetection, b: BirdDetection) {
  const intersection = areaOfIntersection(a, b)
  const union = a.width * a.height + b.width * b.height - intersection
  return union > 0 ? intersection / union : 0
}

export function suppressOverlaps(detections: BirdDetection[], threshold: number) {
  const kept: BirdDetection[] = []
  for (const bird of detections.sort((a, b) => b.score - a.score)) {
    if (!kept.some(other => overlap(bird, other) > threshold)) kept.push(bird)
  }
  return kept
}

function similarity(a: BirdDetection, b: BirdDetection) {
  const ratio = Math.min(a.width * a.height, b.width * b.height) / Math.max(a.width * a.height, b.width * b.height)
  if (ratio < 0.45) return 0
  const dx = a.x + a.width / 2 - (b.x + b.width / 2)
  const dy = a.y + a.height / 2 - (b.y + b.height / 2)
  const reach = Math.max(a.width, a.height, b.width, b.height)
  const distance = Math.hypot(dx, dy) / reach
  if (distance > 0.65) return 0
  return Math.max(overlap(a, b), 0.4 * (1 - distance / 0.65))
}

export function createBirdTracker() {
  let nextId = 1
  let tracks: Track[] = []
  return {
    reset() { tracks = []; nextId = 1 },
    tag(detections: BirdDetection[]) {
      const pairs: { detection: number; track: number; score: number }[] = []
      detections.forEach((detection, i) => tracks.forEach((track, j) => {
        const score = similarity(detection, track.bird) * (track.missed ? 0.75 : 1)
        if (score > 0.12) pairs.push({ detection: i, track: j, score })
      }))
      const matched = new Map<number, number>()
      const claimed = new Set<number>()
      for (const pair of pairs.sort((a, b) => b.score - a.score)) {
        if (matched.has(pair.detection) || claimed.has(pair.track)) continue
        matched.set(pair.detection, tracks[pair.track].bird.id)
        claimed.add(pair.track)
      }
      const tagged = detections.map((bird, i) => ({ ...bird, id: matched.get(i) ?? nextId++ }))
      tracks = [
        ...tagged.map(bird => ({ bird, missed: 0 })),
        ...tracks.filter((track, i) => !claimed.has(i) && track.missed < 2)
          .map(track => ({ ...track, missed: track.missed + 1 })),
      ]
      return tagged
    },
  }
}
