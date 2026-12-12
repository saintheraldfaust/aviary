export const cameras = [
  { id: 'CAM-01', label: 'Layer house', replay: 'layer-house.webm', location: 'House A', position: '0% 0%' },
  { id: 'CAM-02', label: 'Hatchery', replay: 'hatchery.webm', location: 'Incubator room', position: '100% 0%' },
  { id: 'CAM-03', label: 'Dispatch bay', replay: 'dispatch-bay.webm', location: 'Loading dock', position: '0% 100%' },
  { id: 'CAM-04', label: 'Feed store', replay: 'feed-store.webm', location: 'Supply warehouse', position: '100% 100%' },
] as const

type Camera = typeof cameras[number]
type Detection = {
  id: string
  camera: Camera['id']
  offset: number
  title: string
  observation: string
  record?: string
  check: string
  box?: { x: number; y: number; w: number; h: number; label: string }
}

export const detections: Detection[] = [
  { id: 'EV-601', camera: 'CAM-01', offset: 1104, title: 'Egg collection in House A', observation: 'A worker carries stacked egg trays along the nesting aisle. The frame does not provide a reliable egg count.', record: 'EGG-3062', check: 'A House A collection is in the log. Review its timestamp before reconciling quantities.', box: { x: 61, y: 14, w: 16, h: 45, label: 'Egg trays' } },
  { id: 'EV-602', camera: 'CAM-04', offset: 1972, title: 'Feed store door open', observation: 'The loading entrance is open and several pallets are visible. No feed movement is shown in this sample frame.', check: 'The open door alone does not establish a stock movement.' },
  { id: 'EV-603', camera: 'CAM-02', offset: 2528, title: 'Tray movement in hatchery', observation: 'An egg tray trolley is visible beside the incubators. The machine assignment and species require a log check.', record: 'HAT-018', check: 'A hatchery batch is listed for this room. Confirm the tray assignment with the operator.', box: { x: 39, y: 40, w: 30, h: 49, label: 'Tray trolley' } },
  { id: 'EV-604', camera: 'CAM-03', offset: 3740, title: 'Crates at loading bay', observation: 'A worker moves a trolley of stacked egg crates near a van. The frame does not establish the crate count or final destination.', check: 'No dispatch entry is linked to this sample event. Check the loading register and the full recording.', box: { x: 45, y: 56, w: 19, h: 32, label: 'Egg crates' } },
  { id: 'EV-605', camera: 'CAM-03', offset: 4218, title: 'Vehicle at dispatch bay', observation: 'A white van is visible at the loading bay. The sample frame cannot confirm when it departed.', record: 'SAL-0781', check: 'A dispatch record is available for review. Confirm the corresponding vehicle with the loading register.', box: { x: 28, y: 24, w: 50, h: 53, label: 'Vehicle' } },
]

export const timelineLength = 7200

export function cameraTime(offset: number) {
  const total = Math.floor(offset + 8 * 3600)
  return [Math.floor(total / 3600), Math.floor(total % 3600 / 60), total % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
}
