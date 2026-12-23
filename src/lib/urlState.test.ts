import { describe, expect, it } from 'vitest'
import { ANCHOR_PARAM } from '../config'
import { DEFAULT_SETTINGS, HARMONY_MODES, MOOD_MODES } from './harmonies'
import {
  buildPaletteUrl,
  parseAnchorParam,
  parsePaletteParams,
  parseSettingsParams,
  serializePalette,
  syncPaletteToUrl,
} from './urlState'

const SIX = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']
const SIXTEEN = Array.from({ length: 16 }, (_, index) => `#${index.toString(16).padStart(2, '0')}A5F0`.toUpperCase())

describe('serializePalette', () => {
  it('strips hashes and joins colors with hyphens', () => {
    expect(serializePalette(['#FF5733', '#33FF57', '#3357FF'])).toBe('FF5733-33FF57-3357FF')
    expect(serializePalette(['#abcdef'])).toBe('ABCDEF')
  })
})

describe('parsePaletteParams', () => {
  it('parses valid palettes of any supported size', () => {
    expect(parsePaletteParams('?palette=FF0000-00FF00')).toEqual(['#FF0000', '#00FF00'])
    expect(parsePaletteParams('?palette=FF0000-00FF00-0000FF-FFFF00-FF00FF')).toEqual(SIX)
    expect(parsePaletteParams(`?palette=${SIXTEEN.map((hex) => hex.slice(1)).join('-')}`)).toEqual(SIXTEEN)
  })

  it('normalizes lowercase tokens and ignores unrelated params', () => {
    expect(parsePaletteParams('?foo=bar&palette=ff5733-33ff57')).toEqual(['#FF5733', '#33FF57'])
  })

  it('returns null when the parameter is missing', () => {
    expect(parsePaletteParams('')).toBeNull()
    expect(parsePaletteParams('?foo=bar')).toBeNull()
    expect(parsePaletteParams('?palette=')).toBeNull()
  })

  it('rejects palettes outside the allowed color count', () => {
    expect(parsePaletteParams('?palette=FF0000')).toBeNull()
    expect(parsePaletteParams(`?palette=${Array.from({ length: 17 }, () => 'FF0000').join('-')}`)).toBeNull()
  })

  it('rejects malformed tokens', () => {
    expect(parsePaletteParams('?palette=FF0000-ZZZZZZ')).toBeNull()
    expect(parsePaletteParams('?palette=FF0000-00FF')).toBeNull()
    expect(parsePaletteParams('?palette=%23FF0000-%2300FF00')).toBeNull()
    expect(parsePaletteParams('?palette=FF0000--00FF00')).toBeNull()
    expect(parsePaletteParams('?palette=FF0000,00FF00')).toBeNull()
  })
})

describe('parseSettingsParams', () => {
  it('defaults to Auto/Auto when no settings are present', () => {
    expect(parseSettingsParams('')).toEqual(DEFAULT_SETTINGS)
    expect(parseSettingsParams('?palette=FF0000-00FF00')).toEqual(DEFAULT_SETTINGS)
  })

  it('parses every valid harmony and mood value', () => {
    for (const harmony of HARMONY_MODES) {
      expect(parseSettingsParams(`?harmony=${harmony}`).harmony).toBe(harmony)
    }
    for (const mood of MOOD_MODES) {
      expect(parseSettingsParams(`?mood=${mood}`).mood).toBe(mood)
    }
    expect(parseSettingsParams('?harmony=triadic&mood=vivid')).toEqual({
      harmony: 'triadic',
      mood: 'vivid',
    })
  })

  it('falls back to Auto for invalid values', () => {
    expect(parseSettingsParams('?harmony=triad&mood=pastel')).toEqual(DEFAULT_SETTINGS)
    expect(parseSettingsParams('?harmony=triadic&mood=pastel')).toEqual({
      harmony: 'triadic',
      mood: 'auto',
    })
    expect(parseSettingsParams('?harmony=AUTO&mood=VIVID')).toEqual(DEFAULT_SETTINGS)
  })
})

describe('parseAnchorParam', () => {
  it('parses a valid 1-based anchor position into a 0-based row index', () => {
    expect(parseAnchorParam('?anchor=1', 3)).toBe(0)
    expect(parseAnchorParam('?palette=FF0000-00FF00-0000FF&anchor=3', 3)).toBe(2)
  })

  it('falls back to Automatic for missing, malformed, or out-of-range anchors', () => {
    expect(parseAnchorParam('', 3)).toBeNull()
    expect(parseAnchorParam('?anchor=0', 3)).toBeNull()
    expect(parseAnchorParam('?anchor=4', 3)).toBeNull()
    expect(parseAnchorParam('?anchor=3', 2)).toBeNull()
    expect(parseAnchorParam('?anchor=-1', 3)).toBeNull()
    expect(parseAnchorParam('?anchor=1.5', 3)).toBeNull()
    expect(parseAnchorParam('?anchor=02', 3)).toBeNull()
    expect(parseAnchorParam('?anchor=two', 3)).toBeNull()
  })
})

describe('buildPaletteUrl', () => {
  it('sets the palette and omits Auto settings by default', () => {
    const parsed = new URL(buildPaletteUrl('https://example.com/', ['#FF5733', '#33FF57']))
    expect(parsed.searchParams.get('palette')).toBe('FF5733-33FF57')
    expect(parsed.searchParams.has('harmony')).toBe(false)
    expect(parsed.searchParams.has('mood')).toBe(false)
    expect(parsed.searchParams.has('anchor')).toBe(false)
  })

  it('includes non-Auto harmony and mood', () => {
    const parsed = new URL(
      buildPaletteUrl('https://example.com/', ['#FF5733', '#33FF57'], {
        harmony: 'split-complementary',
        mood: 'moody',
      }),
    )
    expect(parsed.searchParams.get('harmony')).toBe('split-complementary')
    expect(parsed.searchParams.get('mood')).toBe('moody')
  })

  it('removes stale settings params when modes return to Auto', () => {
    const parsed = new URL(
      buildPaletteUrl(
        'https://example.com/?palette=000000-111111&harmony=triadic&mood=vivid',
        ['#FF5733', '#33FF57'],
        { harmony: 'auto', mood: 'vivid' },
      ),
    )
    expect(parsed.searchParams.has('harmony')).toBe(false)
    expect(parsed.searchParams.get('mood')).toBe('vivid')
    expect(parsed.searchParams.get('palette')).toBe('FF5733-33FF57')
  })

  it('keeps unrelated params and hash intact', () => {
    const url = buildPaletteUrl('https://example.com/?ref=abc#top', ['#FF5733', '#33FF57'], {
      harmony: 'triadic',
      mood: 'vivid',
    })
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://example.com/')
    expect(parsed.searchParams.get('ref')).toBe('abc')
    expect(parsed.hash).toBe('#top')
  })

  it('replaces an existing palette parameter', () => {
    const url = buildPaletteUrl('https://example.com/?palette=000000-111111', SIX)
    expect(new URL(url).searchParams.getAll('palette')).toEqual([SIX.map((hex) => hex.slice(1)).join('-')])
  })

  it('includes a valid explicit anchor as a 1-based position and removes stale values', () => {
    const included = new URL(
      buildPaletteUrl('https://example.com/', SIX.slice(0, 3), DEFAULT_SETTINGS, 2),
    )
    expect(included.searchParams.get('anchor')).toBe('3')

    const removed = new URL(
      buildPaletteUrl(
        'https://example.com/?palette=000000-111111&anchor=2',
        SIX.slice(0, 3),
        DEFAULT_SETTINGS,
        null,
      ),
    )
    expect(removed.searchParams.has('anchor')).toBe(false)

    const outOfRange = new URL(
      buildPaletteUrl('https://example.com/?anchor=2', SIX.slice(0, 3), DEFAULT_SETTINGS, 5),
    )
    expect(outOfRange.searchParams.has('anchor')).toBe(false)
  })
})

describe('syncPaletteToUrl', () => {
  it('updates the address bar without adding history entries', () => {
    const history = {
      state: null as unknown,
      replaceState: (_state: unknown, _unused: string, url: string) => {
        location.href = url
      },
    }
    const location = { href: 'https://example.com/?ref=1' }
    syncPaletteToUrl(['#FF0000', '#00FF00'], { harmony: 'triadic', mood: 'vivid' }, 0, location, history)
    const parsed = new URL(location.href)
    expect(parsed.searchParams.get('ref')).toBe('1')
    expect(parsed.searchParams.get('palette')).toBe('FF0000-00FF00')
    expect(parsed.searchParams.get('harmony')).toBe('triadic')
    expect(parsed.searchParams.get('mood')).toBe('vivid')
    expect(parsed.searchParams.get('anchor')).toBe('1')
  })

  it('omits the anchor param for Automatic', () => {
    const history = {
      state: null as unknown,
      replaceState: (_state: unknown, _unused: string, url: string) => {
        location.href = url
      },
    }
    const location = { href: 'https://example.com/?anchor=2' }
    syncPaletteToUrl(['#FF0000', '#00FF00'], DEFAULT_SETTINGS, null, location, history)
    const parsed = new URL(location.href)
    expect(parsed.searchParams.get('palette')).toBe('FF0000-00FF00')
    expect(parsed.searchParams.has(ANCHOR_PARAM)).toBe(false)
  })

  it('swallows URL errors', () => {
    const history = {
      state: null,
      replaceState: () => {
        throw new Error('blocked')
      },
    }
    expect(() =>
      syncPaletteToUrl(['#FF0000', '#00FF00'], DEFAULT_SETTINGS, null, { href: 'not a url' }, history),
    ).not.toThrow()
  })
})
