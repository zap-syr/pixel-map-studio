import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyDensity, DENSITY_STORAGE_KEY, loadDensity, parseDensity, saveDensity } from './density'

function stubStorage(initial: Record<string, string> = {}, throws = false) {
  const data = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      if (throws) throw new Error('blocked')
      return data.get(key) ?? null
    },
    setItem: (key: string, value: string) => {
      if (throws) throw new Error('blocked')
      data.set(key, value)
    },
  })
  return data
}

afterEach(() => {
  vi.unstubAllGlobals()
})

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

describe('loadDensity / saveDensity', () => {
  it('round-trips a saved value', () => {
    stubStorage()
    saveDensity('compact')
    expect(loadDensity()).toBe('compact')
  })

  it('defaults when nothing is stored', () => {
    stubStorage()
    expect(loadDensity()).toBe('comfortable')
  })

  it('falls back for an invalid stored value', () => {
    stubStorage({ [DENSITY_STORAGE_KEY]: 'huge' })
    expect(loadDensity()).toBe('comfortable')
  })

  it('does not throw when storage throws', () => {
    stubStorage({}, true)
    expect(loadDensity()).toBe('comfortable')
    expect(() => saveDensity('compact')).not.toThrow()
  })
})

describe('applyDensity', () => {
  function stubRoot() {
    const attrs = new Map<string, string>()
    const root = {
      setAttribute: (name: string, value: string) => void attrs.set(name, value),
      removeAttribute: (name: string) => void attrs.delete(name),
    } as unknown as HTMLElement
    return { root, attrs }
  }

  it('sets data-density for compact', () => {
    const { root, attrs } = stubRoot()
    applyDensity('compact', root)
    expect(attrs.get('data-density')).toBe('compact')
  })

  it('removes the attribute for comfortable', () => {
    const { root, attrs } = stubRoot()
    applyDensity('compact', root)
    applyDensity('comfortable', root)
    expect(attrs.has('data-density')).toBe(false)
  })
})
