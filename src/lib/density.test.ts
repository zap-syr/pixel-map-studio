import { describe, expect, it } from 'vitest'
import { parseDensity } from './density'

describe('parseDensity', () => {
  it('accepts compact', () => {
    expect(parseDensity('compact')).toBe('compact')
  })

  it('accepts comfortable', () => {
    expect(parseDensity('comfortable')).toBe('comfortable')
  })

  it('falls back to comfortable for invalid values', () => {
    expect(parseDensity(null)).toBe('comfortable')
    expect(parseDensity('')).toBe('comfortable')
    expect(parseDensity('tiny')).toBe('comfortable')
    expect(parseDensity(42)).toBe('comfortable')
  })
})
