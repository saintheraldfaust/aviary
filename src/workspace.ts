import { seedBatches, type Batch } from './farm'

type Named = { id: string; name: string; archived?: boolean }
export type House = Named
export type BirdType = Named
export type Breed = Named & { speciesId: string }
export type Flock = Named & {
  houseId: string; speciesId: string; breedId: string
  birds: number; age: number; target: number; output: number; feed: number; reorderPoint: number
}
export type CameraChannel = Named & {
  houseId: string; source: 'none' | 'reference' | 'url' | 'recording' | 'device'
  url: string; recordingId: string; recordingName: string
}
export type SensorInput = Named & { houseId: string; measurement: string; unit: string }
export type Incubator = Named & { capacity: number }
export type Workspace = {
  houses: House[]
  species: BirdType[]
  breeds: Breed[]
  flocks: Flock[]
  channels: CameraChannel[]
  sensors: SensorInput[]
  incubators: Incubator[]
}

export const workspaceKey = 'aviary-workspace-v1'
export const defaultIncubator = 'incubator-01'
export const referenceClip = import.meta.env.BASE_URL + 'cctv/farm-reference.webm'
export const referencePoster = import.meta.env.BASE_URL + 'cctv/farm-reference.jpg'

function breedKey(species: string, breed: string) {
  return species + '/' + breed
}

const defaults: Workspace = {
  houses: [...new Set(seedBatches.map(batch => batch.house))].map(name => ({ id: name, name })),
  species: [...new Set(seedBatches.map(batch => batch.species))].map(name => ({ id: name, name })),
  breeds: Array.from(new Map(seedBatches.map(batch => {
    const id = breedKey(batch.species, batch.breed)
    return [id, { id, name: batch.breed, speciesId: batch.species }]
  })).values()),
  flocks: seedBatches.map(({ id, house, species, breed, birds, age, target, output, feed, reorderPoint }) => ({
    id, name: id, houseId: house, speciesId: species, breedId: breedKey(species, breed), birds, age, target, output, feed, reorderPoint,
  })),
  channels: [{ id: 'reference-camera', name: 'Farm reference', houseId: '', source: 'reference', url: '', recordingId: '', recordingName: '' }],
  sensors: [],
  incubators: [{ id: defaultIncubator, name: 'Incubator 01', capacity: 1800 }],
}

export function readWorkspace(): Workspace {
  try {
    const saved = JSON.parse(localStorage.getItem(workspaceKey) ?? 'null') as Partial<Workspace> | null
    if (saved && Object.keys(defaults).every(key => Array.isArray(saved[key as keyof Workspace]))) return saved as Workspace
  } catch { /* Open the standard demo when no saved workspace is available. */ }
  return defaults
}

export function labelOf(records: Named[], id: string) {
  return records.find(item => item.id === id)?.name ?? id
}

export function projectBatches(data: Workspace): Batch[] {
  return data.flocks.map(flock => ({
    ...flock,
    house: labelOf(data.houses, flock.houseId),
    species: labelOf(data.species, flock.speciesId),
    breed: labelOf(data.breeds, flock.breedId),
    status: flock.feed < flock.reorderPoint || flock.output < flock.target * 0.9 ? 'Watch' : 'On target',
  }))
}

function openRecordingStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('aviary-recordings', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('recordings')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function recordingTransaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openRecordingStore()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('recordings', mode)
      const request = run(transaction.objectStore('recordings'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally { db.close() }
}

export function saveRecording(id: string, file: File) {
  return recordingTransaction('readwrite', store => store.put(file, id))
}

export function loadRecording(id: string): Promise<Blob | undefined> {
  return recordingTransaction('readonly', store => store.get(id))
}

export function removeRecording(id: string) {
  return recordingTransaction('readwrite', store => store.delete(id))
}
