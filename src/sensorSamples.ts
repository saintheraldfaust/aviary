import type { SensorInput } from './workspace'

export type Reading = { id: string; sensorId: string; locationId: string; measurement: string; unit: string; value: number; time: string }

export const sampleEnd = Date.parse('2026-12-12T09:15:00+01:00')
const sampleSpecifications = [
  { name: 'Air temperature', measurement: 'Temperature', unit: '°C', base: 27.4, amplitude: 1.25, houseId: 'House A', precision: 1 },
  { name: 'Relative humidity', measurement: 'Humidity', unit: '% RH', base: 67, amplitude: 4.8, houseId: 'House A', precision: 1 },
  { name: 'Air quality', measurement: 'CO₂', unit: 'ppm', base: 734, amplitude: 98, houseId: 'House A', precision: 0 },
  { name: 'Water meter', measurement: 'Water flow', unit: 'L/min', base: 10.8, amplitude: 3.2, houseId: 'House B', precision: 1 },
]

export const sampleSensors: SensorInput[] = sampleSpecifications.map(({ name, measurement, unit, houseId }, index) =>
  ({ id: 'sample-input-' + (index + 1), name, measurement, unit, houseId }))

export const sampleReadings: Reading[] = sampleSensors.flatMap((sensor, index) => {
  const { base, amplitude, precision } = sampleSpecifications[index]
  return Array.from({ length: 97 }, (_, point) => {
    const time = sampleEnd - (96 - point) * 15 * 60_000
    const phase = (point + 6 * index) * 0.15
    const variation = Math.sin(phase) * 0.63 + Math.cos(phase * 2.1) * 0.24 + Math.sin(phase * 5.6) * 0.13
    const transient = Math.max(0, 1 - Math.abs(point - 86 + index) / 5) * (index === 1 ? -0.75 : 0.85)
    return {
      id: sensor.id + '-' + point, sensorId: sensor.id, locationId: sensor.houseId, measurement: sensor.measurement,
      unit: sensor.unit, value: Number((base + amplitude * (variation + transient)).toFixed(precision)),
      time: new Date(time).toISOString(),
    }
  })
}).sort((a, b) => b.time.localeCompare(a.time))
