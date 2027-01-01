import { describe, expect, it } from 'vitest'
import { distanceMeters } from '../src/lib/geoDistance'
import {
  getMapArea,
  keepInMapArea,
  MAX_MAP_AREA_METERS,
  measureShopsFrom,
} from '../src/lib/mapArea'

const around = (lat, lng, latRange, lngRange) =>
  getMapArea({
    north: lat + latRange,
    south: lat - latRange,
    east: lng + lngRange,
    west: lng - lngRange,
  })

describe('the part of the map to search', () => {
  it('is around the middle and reaches the corners', () => {
    const area = around(37.8, -122.3, 0.02, 0.03)
    expect(area.lat).toBeCloseTo(37.8)
    expect(area.lng).toBeCloseTo(-122.3)
    const corner = distanceMeters(37.8, -122.3, 37.82, -122.27)
    expect(Math.abs(area.radiusMeters - corner)).toBeLessThan(10)
    expect(area.zoomSteps).toBe(0)
  })

  it('never goes past 5 miles, and says how far to zoom in', () => {
    // 5 miles is about 0.072 degrees north to south
    expect(around(0, 0, 0.05, 0.071).zoomSteps).toBe(0)
    expect(around(0, 0, 0.05, 0.074).zoomSteps).toBe(1)
    expect(around(0, 0, 0.05, 0.28).zoomSteps).toBe(2)
    expect(around(0, 0, 0.071, 0.071).radiusMeters).toBe(MAX_MAP_AREA_METERS)
  })

  it('knows the real place after scrolling around the world', () => {
    expect(around(37.8, -122.3 + 360, 0.02, 0.03).lng).toBeCloseTo(-122.3)
    expect(around(37.8, -122.3 - 720, 0.02, 0.03).lng).toBeCloseTo(-122.3)
  })
})

describe('the shops in it', () => {
  it('keeps only the ones inside the edges', () => {
    const area = around(10, 20, 0.02, 0.03)
    const inside = { lat: 10.019, lng: 20.029 }
    expect(
      keepInMapArea([inside, { lat: 10.021, lng: 20 }, { lat: 10, lng: 19.969 }], area)
    ).toEqual([inside])
  })

  it('works where the date changes, in the middle of the Pacific', () => {
    const shop = { lat: -17, lng: -179.99 }
    expect(keepInMapArea([shop], around(-17, 179.99, 0.02, 0.03))).toEqual([shop])
  })

  it('measures from the person, nearest first', () => {
    const shops = [
      { name: 'Far', lat: 10.02, lng: 20, distanceMeters: 1 },
      { name: 'Close', lat: 10.01, lng: 20, distanceMeters: 2 },
    ]
    const measured = measureShopsFrom(shops, { lat: 10, lng: 20 })
    expect(measured.map((shop) => shop.name)).toEqual(['Close', 'Far'])
    expect(measured[0].distanceMeters).toBeCloseTo(1112, 0)
  })
})
