import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, PALETTE_LIMITS } from '../config'
import { DEFAULT_SETTINGS, type PaletteSettings } from './harmonies'
import {
  arrangeExtraction,
  createInitialState,
  createInitialSwatches,
  moveAnchorIndex,
  newSwatch,
  paletteReducer,
  settingsEqual,
} from './paletteState'
import type { PaletteState, Swatch } from './paletteState'

function stateFrom(swatches: Swatch[], settings: PaletteSettings = { ...DEFAULT_SETTINGS }): PaletteState {
  return { swatches, settings, anchorIndex: null, history: [], future: [] }
}

function anchoredState(
  swatches: Swatch[],
  anchorIndex: number | null,
  settings: PaletteSettings = { ...DEFAULT_SETTINGS },
): PaletteState {
  return { ...stateFrom(swatches, settings), anchorIndex }
}

function fixedSwatches(hexes: string[], locked: boolean[] = []): Swatch[] {
  return hexes.map((hex, index) => newSwatch(hex, locked[index] ?? false))
}

const PALETTE = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF']
const TRIADIC: PaletteSettings = { harmony: 'triadic', mood: 'balanced' }
const CANDIDATES = ['#AAAAAA', '#BBBBBB', '#CCCCCC', '#DDDDDD', '#EEEEEE']

describe('createInitialSwatches', () => {
  it('uses a URL palette and opens it unlocked when it differs from storage', () => {
    const saved = {
      colors: ['#111111', '#222222'],
      locked: [true, true],
      harmony: 'triadic' as const,
      mood: 'vivid' as const,
      anchorIndex: null,
    }
    const swatches = createInitialSwatches({ urlColors: ['#FF0000', '#00FF00', '#0000FF'], saved })
    expect(swatches.map((swatch) => swatch.hex)).toEqual(['#FF0000', '#00FF00', '#0000FF'])
    expect(swatches.every((swatch) => !swatch.locked)).toBe(true)
  })

  it('keeps saved locks when the URL palette matches saved colors', () => {
    const saved = {
      colors: ['#FF0000', '#00FF00'],
      locked: [true, false],
      harmony: 'auto' as const,
      mood: 'auto' as const,
      anchorIndex: null,
    }
    const swatches = createInitialSwatches({ urlColors: ['#FF0000', '#00FF00'], saved })
    expect(swatches.map((swatch) => swatch.locked)).toEqual([true, false])
  })

  it('falls back to the saved palette when there is no URL palette', () => {
    const saved = {
      colors: ['#ABCDEF', '#123456'],
      locked: [false, true],
      harmony: 'auto' as const,
      mood: 'auto' as const,
      anchorIndex: null,
    }
    const swatches = createInitialSwatches({ urlColors: null, saved })
    expect(swatches.map((swatch) => swatch.hex)).toEqual(['#ABCDEF', '#123456'])
    expect(swatches.map((swatch) => swatch.locked)).toEqual([false, true])
  })

  it('generates the default number of unique colors when nothing is available', () => {
    const swatches = createInitialSwatches({ urlColors: null, saved: null, random: () => 0.4 })
    expect(swatches).toHaveLength(PALETTE_LIMITS.default)
    for (const swatch of swatches) {
      expect(swatch.hex).toMatch(/^#[0-9A-F]{6}$/)
      expect(swatch.locked).toBe(false)
    }
    expect(new Set(swatches.map((swatch) => swatch.hex)).size).toBe(PALETTE_LIMITS.default)
  })
})

describe('createInitialState settings precedence', () => {
  const saved = {
    colors: ['#ABCDEF', '#123456'],
    locked: [false, true],
    harmony: 'monochromatic' as const,
    mood: 'moody' as const,
    anchorIndex: null,
  }

  it('uses URL settings when a URL palette is present', () => {
    const state = createInitialState({
      urlColors: ['#FF0000', '#00FF00'],
      urlSettings: TRIADIC,
      saved: null,
    })
    expect(state.settings).toEqual(TRIADIC)
    expect(state.history).toEqual([])
  })

  it('defaults to Auto/Auto for a URL palette without settings, even if storage differs', () => {
    const state = createInitialState({
      urlColors: ['#FF0000', '#00FF00'],
      saved: { ...saved, colors: ['#FF0000', '#00FF00'], locked: [false, false] },
    })
    expect(state.settings).toEqual(DEFAULT_SETTINGS)
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#FF0000', '#00FF00'])
  })

  it('uses saved settings and locks when there is no URL palette', () => {
    const state = createInitialState({ urlColors: null, saved })
    expect(state.settings).toEqual({ harmony: 'monochromatic', mood: 'moody' })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#ABCDEF', '#123456'])
    expect(state.swatches.map((swatch) => swatch.locked)).toEqual([false, true])
  })

  it('uses Auto/Auto and a generated palette when nothing is saved', () => {
    const state = createInitialState({ urlColors: null, saved: null, random: () => 0.2 })
    expect(state.settings).toEqual(DEFAULT_SETTINGS)
    expect(state.swatches).toHaveLength(PALETTE_LIMITS.default)
    expect(state.history).toEqual([])
  })

  it('uses generation preferences for a fresh palette when no URL/saved palette exists', () => {
    const preferences = { colorCount: 8, harmony: 'triadic' as const, mood: 'vivid' as const }
    const state = createInitialState({
      urlColors: null,
      saved: null,
      preferences,
      random: () => 0.25,
    })
    expect(state.settings).toEqual({ harmony: 'triadic', mood: 'vivid' })
    expect(state.swatches).toHaveLength(8)
    expect(new Set(state.swatches.map((swatch) => swatch.hex)).size).toBe(8)
    expect(state.swatches.every((swatch) => !swatch.locked)).toBe(true)
  })

  it('prefers URL and saved palettes over generation preferences', () => {
    const preferences = { colorCount: 9, harmony: 'tetradic' as const, mood: 'soft' as const }
    const urlState = createInitialState({
      urlColors: ['#FF0000', '#00FF00', '#0000FF'],
      urlSettings: TRIADIC,
      saved: null,
      preferences,
    })
    expect(urlState.settings).toEqual(TRIADIC)
    expect(urlState.swatches.map((swatch) => swatch.hex)).toEqual([
      '#FF0000',
      '#00FF00',
      '#0000FF',
    ])

    const urlAuto = createInitialState({
      urlColors: ['#FF0000', '#00FF00'],
      saved: null,
      preferences,
    })
    expect(urlAuto.settings).toEqual(DEFAULT_SETTINGS)
    expect(urlAuto.swatches).toHaveLength(2)

    const savedState = createInitialState({ urlColors: null, saved, preferences })
    expect(savedState.settings).toEqual({ harmony: 'monochromatic', mood: 'moody' })
    expect(savedState.swatches).toHaveLength(saved.colors.length)
  })

  it('uses a valid URL anchor over a saved one and ignores invalid anchors', () => {
    const savedWithAnchor = {
      ...saved,
      colors: ['#FF0000', '#00FF00', '#0000FF'],
      locked: [true, false, true],
      anchorIndex: 2,
    }
    const fromUrl = createInitialState({
      urlColors: ['#FF0000', '#00FF00', '#0000FF'],
      urlAnchorIndex: 1,
      saved: savedWithAnchor,
    })
    expect(fromUrl.anchorIndex).toBe(1)

    const withoutUrlAnchor = createInitialState({
      urlColors: ['#FF0000', '#00FF00', '#0000FF'],
      saved: savedWithAnchor,
    })
    expect(withoutUrlAnchor.anchorIndex).toBeNull()

    for (const invalid of [3, -1, 1.5]) {
      expect(
        createInitialState({
          urlColors: ['#FF0000', '#00FF00'],
          urlAnchorIndex: invalid,
          saved: null,
        }).anchorIndex,
      ).toBeNull()
    }
  })

  it('loads a saved anchor without a URL palette and drops invalid stored positions', () => {
    const savedWithAnchor = { ...saved, anchorIndex: 1 }
    expect(createInitialState({ urlColors: null, saved: savedWithAnchor }).anchorIndex).toBe(1)
    expect(
      createInitialState({
        urlColors: null,
        saved: { ...savedWithAnchor, anchorIndex: 9 },
      }).anchorIndex,
    ).toBeNull()
    expect(
      createInitialState({
        urlColors: null,
        saved: { ...saved, anchorIndex: null },
      }).anchorIndex,
    ).toBeNull()
    expect(createInitialState({ urlColors: null, saved: null }).anchorIndex).toBeNull()
  })
})

describe('paletteReducer', () => {
  it('generates only unlocked colors and records history with settings', () => {
    const state = stateFrom(fixedSwatches(PALETTE, [true, false, false, false, false]), TRIADIC)
    const next = paletteReducer(state, { type: 'generate', candidates: CANDIDATES })
    expect(next.swatches.map((swatch) => swatch.hex)).toEqual([
      '#FF0000',
      '#BBBBBB',
      '#CCCCCC',
      '#DDDDDD',
      '#EEEEEE',
    ])
    expect(next.settings).toEqual(TRIADIC)
    expect(next.history).toHaveLength(1)
    expect(next.history[0].swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(next.history[0].settings).toEqual(TRIADIC)
  })

  it('does nothing when every color is locked', () => {
    const state = stateFrom(fixedSwatches(['#FF0000', '#00FF00'], [true, true]))
    const next = paletteReducer(state, { type: 'generate', candidates: ['#111111', '#222222'] })
    expect(next).toBe(state)
  })

  it('does nothing when generated candidates match the current colors', () => {
    const state = stateFrom(fixedSwatches(['#FF0000', '#00FF00']))
    const next = paletteReducer(state, { type: 'generate', candidates: ['#FF0000', '#00FF00'] })
    expect(next).toBe(state)
  })

  it('applies settings and regenerated candidates together with one undo snapshot', () => {
    const state = stateFrom(fixedSwatches(PALETTE, [true, false, false, false, false]))
    const next = paletteReducer(state, {
      type: 'applySettings',
      settings: TRIADIC,
      candidates: CANDIDATES,
    })

    expect(next.settings).toEqual(TRIADIC)
    expect(next.swatches[0].hex).toBe('#FF0000')
    expect(next.swatches.slice(1).map((swatch) => swatch.hex)).toEqual(CANDIDATES.slice(1))
    expect(next.history).toHaveLength(1)
    expect(next.history[0].settings).toEqual(DEFAULT_SETTINGS)
    expect(next.history[0].swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
  })

  it('ignores a settings action that does not change anything', () => {
    const state = stateFrom(fixedSwatches(PALETTE), TRIADIC)
    expect(
      paletteReducer(state, { type: 'applySettings', settings: { ...TRIADIC }, candidates: CANDIDATES }),
    ).toBe(state)
  })

  it('updates settings only (no history) when candidates are null or every color is locked', () => {
    const unlockedState = stateFrom(fixedSwatches(PALETTE))
    const settingsOnly = paletteReducer(unlockedState, {
      type: 'applySettings',
      settings: TRIADIC,
      candidates: null,
    })
    expect(settingsOnly.settings).toEqual(TRIADIC)
    expect(settingsOnly.swatches).toBe(unlockedState.swatches)
    expect(settingsOnly.history).toHaveLength(0)

    const lockedState = stateFrom(fixedSwatches(['#FF0000', '#00FF00'], [true, true]))
    const lockedOnly = paletteReducer(lockedState, {
      type: 'applySettings',
      settings: TRIADIC,
      candidates: ['#111111', '#222222'],
    })
    expect(lockedOnly.settings).toEqual(TRIADIC)
    expect(lockedOnly.swatches).toBe(lockedState.swatches)
    expect(lockedOnly.history).toHaveLength(0)
  })

  it('restores both the previous settings and colors on undo', () => {
    let state = stateFrom(fixedSwatches(PALETTE), {
      harmony: 'triadic',
      mood: 'vivid',
    })
    state = paletteReducer(state, {
      type: 'applySettings',
      settings: { harmony: 'analogous', mood: 'vivid' },
      candidates: CANDIDATES,
    })
    expect(state.history).toHaveLength(1)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undone.settings).toEqual({ harmony: 'triadic', mood: 'vivid' })
    expect(undone.history).toHaveLength(0)
  })

  it('sets a color once and skips no-op edits', () => {
    const state = stateFrom(fixedSwatches(['#FF0000', '#00FF00']))
    const first = state.swatches[0]
    const updated = paletteReducer(state, { type: 'setColor', id: first.id, hex: '#123456' })
    expect(updated.swatches[0].hex).toBe('#123456')
    expect(updated.history).toHaveLength(1)

    const same = paletteReducer(updated, { type: 'setColor', id: first.id, hex: '#123456' })
    expect(same).toBe(updated)
    expect(paletteReducer(updated, { type: 'setColor', id: 'missing', hex: '#000000' })).toBe(updated)
  })

  it('keeps lock changes through undo and never records lock toggles as history', () => {
    let state = stateFrom(fixedSwatches(PALETTE, [true, false, false, false, false]))
    state = paletteReducer(state, { type: 'toggleLock', id: state.swatches[1].id })
    expect(state.swatches[1].locked).toBe(true)
    expect(state.history).toHaveLength(0)

    state = paletteReducer(state, { type: 'generate', candidates: CANDIDATES })
    expect(state.swatches[1].hex).toBe('#00FF00')

    // Lock a different swatch after generating; undo should keep that lock.
    state = paletteReducer(state, { type: 'toggleLock', id: state.swatches[2].id })
    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual([true, true, true, false, false])
  })

  it('keeps locks toggled after a settings change when undoing it', () => {
    let state = stateFrom(fixedSwatches(PALETTE), { harmony: 'auto', mood: 'auto' })
    state = paletteReducer(state, {
      type: 'applySettings',
      settings: TRIADIC,
      candidates: CANDIDATES,
    })
    state = paletteReducer(state, { type: 'toggleLock', id: state.swatches[1].id })
    const undone = paletteReducer(state, { type: 'undo' })

    expect(undone.settings).toEqual(DEFAULT_SETTINGS)
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undone.swatches[1].locked).toBe(true)
  })

  it('adds colors up to the maximum and removes down to the minimum', () => {
    const minimum = stateFrom(fixedSwatches(['#111111', '#222222']))
    const cannotRemove = paletteReducer(minimum, { type: 'removeColor', id: minimum.swatches[0].id })
    expect(cannotRemove).toBe(minimum)

    const added = paletteReducer(minimum, { type: 'addColor', hex: '#333333' })
    expect(added.swatches).toHaveLength(3)
    expect(added.history).toHaveLength(1)

    const full = stateFrom(fixedSwatches(Array.from({ length: PALETTE_LIMITS.max }, () => '#ABCDEF')))
    expect(paletteReducer(full, { type: 'addColor', hex: '#123456' })).toBe(full)
  })

  it('undoes add and remove operations while keeping locks aligned to swatches', () => {
    let state = stateFrom(fixedSwatches(['#111111', '#222222', '#333333'], [false, false, true]))
    const first = state.swatches[0]
    state = paletteReducer(state, { type: 'removeColor', id: first.id })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#222222', '#333333'])

    // Lock #222222 after removing the first swatch.
    state = paletteReducer(state, { type: 'toggleLock', id: state.swatches[0].id })
    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(['#111111', '#222222', '#333333'])
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual([false, true, true])

    const added = paletteReducer(undone, { type: 'addColor', hex: '#444444' })
    const afterUndoAdd = paletteReducer(added, { type: 'undo' })
    expect(afterUndoAdd.swatches).toHaveLength(3)
  })

  it('undoes multiple steps in order and ignores undo when history is empty', () => {
    let state = stateFrom(fixedSwatches(['#111111', '#222222']))
    expect(paletteReducer(state, { type: 'undo' })).toBe(state)

    state = paletteReducer(state, { type: 'setColor', id: state.swatches[0].id, hex: '#AAAAAA' })
    state = paletteReducer(state, { type: 'setColor', id: state.swatches[1].id, hex: '#BBBBBB' })
    state = paletteReducer(state, { type: 'undo' })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#AAAAAA', '#222222'])
    state = paletteReducer(state, { type: 'undo' })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#111111', '#222222'])
    expect(state.history).toHaveLength(0)
  })

  it('redoes settings and color edits in order and stops when the redo stack is empty', () => {
    let state = stateFrom(fixedSwatches(PALETTE), { harmony: 'triadic', mood: 'vivid' })
    state = paletteReducer(state, {
      type: 'applySettings',
      settings: { harmony: 'analogous', mood: 'vivid' },
      candidates: CANDIDATES,
    })
    const firstId = state.swatches[0].id
    state = paletteReducer(state, { type: 'setColor', id: firstId, hex: '#123456' })

    expect(state.history).toHaveLength(2)
    expect(state.future).toHaveLength(0)

    const undoneEdit = paletteReducer(state, { type: 'undo' })
    expect(undoneEdit.swatches.map((swatch) => swatch.hex)).toEqual(CANDIDATES)
    expect(undoneEdit.settings).toEqual({ harmony: 'analogous', mood: 'vivid' })
    expect(undoneEdit.history).toHaveLength(1)
    expect(undoneEdit.future).toHaveLength(1)

    const undoneSettings = paletteReducer(undoneEdit, { type: 'undo' })
    expect(undoneSettings.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undoneSettings.settings).toEqual({ harmony: 'triadic', mood: 'vivid' })
    expect(undoneSettings.history).toHaveLength(0)
    expect(undoneSettings.future).toHaveLength(2)

    const redoneSettings = paletteReducer(undoneSettings, { type: 'redo' })
    expect(redoneSettings.swatches.map((swatch) => swatch.hex)).toEqual(CANDIDATES)
    expect(redoneSettings.settings).toEqual({ harmony: 'analogous', mood: 'vivid' })
    expect(redoneSettings.history).toHaveLength(1)
    expect(redoneSettings.future).toHaveLength(1)

    const redoneEdit = paletteReducer(redoneSettings, { type: 'redo' })
    expect(redoneEdit.swatches.map((swatch) => swatch.hex)).toEqual([
      '#123456',
      ...CANDIDATES.slice(1),
    ])
    expect(redoneEdit.history).toHaveLength(2)
    expect(redoneEdit.future).toHaveLength(0)
    expect(paletteReducer(redoneEdit, { type: 'redo' })).toBe(redoneEdit)
  })

  it('redoes generation, add, remove, and reorder operations', () => {
    let state = stateFrom(fixedSwatches(['#111111', '#222222']))
    state = paletteReducer(state, { type: 'generate', candidates: ['#AAAAAA', '#BBBBBB'] })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#AAAAAA', '#BBBBBB'])

    const undoneGenerate = paletteReducer(state, { type: 'undo' })
    expect(undoneGenerate.swatches.map((swatch) => swatch.hex)).toEqual(['#111111', '#222222'])
    const redoneGenerate = paletteReducer(undoneGenerate, { type: 'redo' })
    expect(redoneGenerate.swatches.map((swatch) => swatch.hex)).toEqual(['#AAAAAA', '#BBBBBB'])

    state = paletteReducer(redoneGenerate, { type: 'addColor', hex: '#333333' })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#AAAAAA', '#BBBBBB', '#333333'])
    const undoneAdd = paletteReducer(state, { type: 'undo' })
    expect(undoneAdd.swatches.map((swatch) => swatch.hex)).toEqual(['#AAAAAA', '#BBBBBB'])
    const redoneAdd = paletteReducer(undoneAdd, { type: 'redo' })
    expect(redoneAdd.swatches.map((swatch) => swatch.hex)).toEqual(['#AAAAAA', '#BBBBBB', '#333333'])

    state = paletteReducer(redoneAdd, { type: 'removeColor', id: redoneAdd.swatches[0].id })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#BBBBBB', '#333333'])
    const undoneRemove = paletteReducer(state, { type: 'undo' })
    expect(undoneRemove.swatches.map((swatch) => swatch.hex)).toEqual([
      '#AAAAAA',
      '#BBBBBB',
      '#333333',
    ])

    state = paletteReducer(undoneRemove, { type: 'reorder', fromIndex: 0, toIndex: 2 })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(['#BBBBBB', '#333333', '#AAAAAA'])
    const undoneReorder = paletteReducer(state, { type: 'undo' })
    expect(undoneReorder.swatches.map((swatch) => swatch.hex)).toEqual([
      '#AAAAAA',
      '#BBBBBB',
      '#333333',
    ])
    const redoneReorder = paletteReducer(undoneReorder, { type: 'redo' })
    expect(redoneReorder.swatches.map((swatch) => swatch.hex)).toEqual([
      '#BBBBBB',
      '#333333',
      '#AAAAAA',
    ])
  })

  it('preserves current locks through undo and redo while keeping redo available across lock toggles', () => {
    let state = stateFrom(fixedSwatches(PALETTE))
    state = paletteReducer(state, { type: 'generate', candidates: CANDIDATES })
    const generated = state.swatches.map((swatch) => swatch.hex)

    state = paletteReducer(state, { type: 'toggleLock', id: state.swatches[1].id })
    expect(state.history).toHaveLength(1)
    expect(state.future).toHaveLength(0)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual([
      false,
      true,
      false,
      false,
      false,
    ])
    expect(undone.future).toHaveLength(1)

    const lockedAfterUndo = paletteReducer(undone, { type: 'toggleLock', id: undone.swatches[0].id })
    expect(lockedAfterUndo.future).toHaveLength(1)
    const redone = paletteReducer(lockedAfterUndo, { type: 'redo' })
    expect(redone.swatches.map((swatch) => swatch.hex)).toEqual(generated)
    expect(redone.swatches.map((swatch) => swatch.locked)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
    expect(redone.history).toHaveLength(1)
    expect(redone.future).toHaveLength(0)
  })

  it('clears redo when a new palette action or settings-only change branches from undo', () => {
    let state = stateFrom(fixedSwatches(PALETTE))
    state = paletteReducer(state, { type: 'generate', candidates: CANDIDATES })
    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.future).toHaveLength(1)

    const edited = paletteReducer(undone, {
      type: 'setColor',
      id: undone.swatches[0].id,
      hex: '#010203',
    })
    expect(edited.swatches[0].hex).toBe('#010203')
    expect(edited.future).toHaveLength(0)
    expect(edited.history).toHaveLength(1)

    const settingsState = paletteReducer(state, { type: 'undo' })
    const settingsOnly = paletteReducer(settingsState, {
      type: 'applySettings',
      settings: TRIADIC,
      candidates: null,
    })
    expect(settingsOnly.settings).toEqual(TRIADIC)
    expect(settingsOnly.history).toHaveLength(0)
    expect(settingsOnly.future).toHaveLength(0)
  })

  it('caps history and redo stacks at the configured limit', () => {
    let state = stateFrom(fixedSwatches(['#111111', '#222222']))
    const id = state.swatches[0].id
    for (let index = 0; index < HISTORY_LIMIT + 10; index += 1) {
      const hex = `#${(index + 1).toString(16).padStart(6, '0').toUpperCase()}`
      state = paletteReducer(state, { type: 'setColor', id, hex })
    }
    expect(state.history).toHaveLength(HISTORY_LIMIT)

    for (let index = 0; index < HISTORY_LIMIT + 5; index += 1) {
      state = paletteReducer(state, { type: 'undo' })
    }
    expect(state.history).toHaveLength(0)
    expect(state.future).toHaveLength(HISTORY_LIMIT)

    for (let index = 0; index < HISTORY_LIMIT + 5; index += 1) {
      state = paletteReducer(state, { type: 'redo' })
    }
    expect(state.future).toHaveLength(0)
    expect(state.history).toHaveLength(HISTORY_LIMIT)
  })
})

describe('paletteReducer harmony anchor', () => {
  it('applies an anchor with regenerated colors, one undo snapshot, and redo', () => {
    let state = anchoredState(
      fixedSwatches(PALETTE, [true, true, false, false, false]),
      null,
      TRIADIC,
    )
    state = paletteReducer(state, {
      type: 'applyAnchor',
      anchorIndex: 1,
      candidates: CANDIDATES,
    })

    expect(state.anchorIndex).toBe(1)
    expect(state.settings).toEqual(TRIADIC)
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual([
      '#FF0000',
      '#00FF00',
      '#CCCCCC',
      '#DDDDDD',
      '#EEEEEE',
    ])
    expect(state.history).toHaveLength(1)
    expect(state.history[0].anchorIndex).toBeNull()
    expect(state.history[0].swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.anchorIndex).toBeNull()
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undone.future).toHaveLength(1)

    const redone = paletteReducer(undone, { type: 'redo' })
    expect(redone.anchorIndex).toBe(1)
    expect(redone.swatches.map((swatch) => swatch.hex)).toEqual(state.swatches.map((s) => s.hex))
    expect(redone.future).toHaveLength(0)
  })

  it('ignores the active anchor and normalizes invalid positions', () => {
    const state = anchoredState(fixedSwatches(PALETTE), 1)
    expect(
      paletteReducer(state, { type: 'applyAnchor', anchorIndex: 1, candidates: CANDIDATES }),
    ).toBe(state)

    const cleared = paletteReducer(state, {
      type: 'applyAnchor',
      anchorIndex: 99,
      candidates: null,
    })
    expect(cleared.anchorIndex).toBeNull()
    expect(cleared.history).toHaveLength(0)
    expect(cleared.swatches).toBe(state.swatches)
  })

  it('updates only the anchor and clears redo when candidates are null or all colors lock', () => {
    const unlockedState = stateFrom(fixedSwatches(PALETTE))
    const withoutCandidates = paletteReducer(unlockedState, {
      type: 'applyAnchor',
      anchorIndex: 2,
      candidates: null,
    })
    expect(withoutCandidates.anchorIndex).toBe(2)
    expect(withoutCandidates.swatches).toBe(unlockedState.swatches)
    expect(withoutCandidates.history).toHaveLength(0)

    const lockedState = anchoredState(
      fixedSwatches(['#FF0000', '#00FF00', '#0000FF'], [true, true, true]),
      2,
    )
    const lockedOnly = paletteReducer(lockedState, {
      type: 'applyAnchor',
      anchorIndex: 0,
      candidates: ['#111111', '#222222', '#333333'],
    })
    expect(lockedOnly.anchorIndex).toBe(0)
    expect(lockedOnly.swatches).toBe(lockedState.swatches)
    expect(lockedOnly.history).toHaveLength(0)

    let branch = paletteReducer(stateFrom(fixedSwatches(PALETTE)), {
      type: 'generate',
      candidates: CANDIDATES,
    })
    branch = paletteReducer(branch, { type: 'undo' })
    expect(branch.future).toHaveLength(1)
    const settingsOnly = paletteReducer(branch, {
      type: 'applyAnchor',
      anchorIndex: 1,
      candidates: null,
    })
    expect(settingsOnly.future).toHaveLength(0)
  })

  it('remaps anchors through reorders and undo/redo', () => {
    expect(moveAnchorIndex(null, 0, 4)).toBeNull()
    expect(moveAnchorIndex(0, 0, 4)).toBe(4)
    expect(moveAnchorIndex(4, 0, 4)).toBe(3)
    expect(moveAnchorIndex(2, 0, 4)).toBe(1)
    expect(moveAnchorIndex(2, 4, 1)).toBe(3)
    expect(moveAnchorIndex(0, 2, 4)).toBe(0)
    expect(moveAnchorIndex(1, 2, 4)).toBe(1)

    let state = anchoredState(fixedSwatches(PALETTE), 4)
    state = paletteReducer(state, { type: 'reorder', fromIndex: 0, toIndex: 4 })
    expect(state.anchorIndex).toBe(3)
    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.anchorIndex).toBe(4)
    expect(paletteReducer(undone, { type: 'redo' }).anchorIndex).toBe(3)
  })

  it('adjusts or clears the anchor when removing swatches', () => {
    let state = anchoredState(fixedSwatches(PALETTE), 2)
    state = paletteReducer(state, { type: 'removeColor', id: state.swatches[0].id })
    expect(state.anchorIndex).toBe(1)
    expect(paletteReducer(paletteReducer(state, { type: 'undo' }), { type: 'redo' }).anchorIndex).toBe(1)

    let anchoredToRemoved = anchoredState(fixedSwatches(PALETTE), 2)
    anchoredToRemoved = paletteReducer(anchoredToRemoved, {
      type: 'removeColor',
      id: anchoredToRemoved.swatches[2].id,
    })
    expect(anchoredToRemoved.anchorIndex).toBeNull()

    const afterAnchor = anchoredState(fixedSwatches(PALETTE), 1)
    const removed = paletteReducer(afterAnchor, {
      type: 'removeColor',
      id: afterAnchor.swatches[3].id,
    })
    expect(removed.anchorIndex).toBe(1)
  })

  it('keeps the anchor through settings, color edits, locks, additions, and bulk colors', () => {
    let state = anchoredState(fixedSwatches(PALETTE, [false, true, false, false, false]), 1)
    state = paletteReducer(state, {
      type: 'applySettings',
      settings: TRIADIC,
      candidates: CANDIDATES,
    })
    expect(state.anchorIndex).toBe(1)
    expect(state.history[0].anchorIndex).toBe(1)

    state = paletteReducer(state, { type: 'addColor', hex: '#123456' })
    expect(state.anchorIndex).toBe(1)

    state = paletteReducer(state, { type: 'toggleLock', id: state.swatches[1].id })
    expect(state.anchorIndex).toBe(1)

    state = paletteReducer(state, {
      type: 'setColor',
      id: state.swatches[0].id,
      hex: '#ABCDEF',
    })
    expect(state.anchorIndex).toBe(1)

    state = paletteReducer(state, {
      type: 'applyColors',
      colors: state.swatches.map((swatch, index) =>
        index === 0 ? '#010203' : swatch.hex,
      ),
    })
    expect(state.anchorIndex).toBe(1)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.anchorIndex).toBe(1)
  })

  it('clamps the anchor after extraction and resets it when restoring history', () => {
    const state = anchoredState(fixedSwatches(PALETTE), 4)
    const extracted = paletteReducer(state, {
      type: 'applyExtraction',
      extracted: ['#AA0000', '#AA1111', '#AA2222'],
      targetCount: 3,
    })
    expect(extracted.swatches).toHaveLength(3)
    expect(extracted.anchorIndex).toBeNull()
    expect(extracted.history[0].anchorIndex).toBe(4)

    const restored = paletteReducer(state, {
      type: 'restoreHistory',
      colors: ['#111111', '#222222', '#333333'],
      settings: TRIADIC,
    })
    expect(restored.anchorIndex).toBeNull()
    const undoneRestore = paletteReducer(restored, { type: 'undo' })
    expect(undoneRestore.anchorIndex).toBe(4)
    expect(undoneRestore.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
  })
})

describe('paletteReducer syncFromStorage', () => {
  it('replaces palette state, preserves IDs by position, and clears undo/redo', () => {
    let state = anchoredState(fixedSwatches(['#111111', '#222222', '#333333']), null)
    state = paletteReducer(state, {
      type: 'generate',
      candidates: ['#AAAAAA', '#BBBBBB', '#CCCCCC'],
    })
    state = paletteReducer(state, {
      type: 'generate',
      candidates: ['#DDDDDD', '#EEEEEE', '#FFFFFF'],
    })
    state = paletteReducer(state, { type: 'undo' })
    expect(state.history).toHaveLength(1)
    expect(state.future).toHaveLength(1)
    const previousIds = state.swatches.map((swatch) => swatch.id)

    const syncAction = {
      type: 'syncFromStorage' as const,
      colors: ['#112233', '#445566', '#778899', '#ABCDEF'],
      locked: [true, false, true, false],
      settings: { harmony: 'triadic' as const, mood: 'moody' as const },
      anchorIndex: 2,
    }
    const next = paletteReducer(state, syncAction)
    expect(next.swatches.map((swatch) => swatch.hex)).toEqual(syncAction.colors)
    expect(next.swatches.map((swatch) => swatch.locked)).toEqual(syncAction.locked)
    expect(next.swatches.slice(0, 3).map((swatch) => swatch.id)).toEqual(previousIds)
    expect(previousIds).not.toContain(next.swatches[3].id)
    expect(next.settings).toEqual(syncAction.settings)
    expect(next.anchorIndex).toBe(2)
    expect(next.history).toEqual([])
    expect(next.future).toEqual([])

    expect(paletteReducer(next, syncAction)).toBe(next)
  })

  it('ignores invalid external snapshots', () => {
    const state = anchoredState(fixedSwatches(['#111111', '#222222']), null)
    const base = {
      type: 'syncFromStorage' as const,
      colors: ['#112233', '#445566'],
      locked: [false, false],
      settings: { harmony: 'auto' as const, mood: 'auto' as const },
      anchorIndex: null,
    }
    const invalidActions = [
      { ...base, colors: ['#112233'] },
      { ...base, colors: ['#112233', 'nope'] },
      { ...base, locked: [false] },
      { ...base, locked: [false, 'yes'] as unknown as boolean[] },
      { ...base, settings: { harmony: 'triad' as unknown as 'auto', mood: 'auto' as const } },
      { ...base, settings: { harmony: 'auto' as const, mood: 'pastel' as unknown as 'auto' } },
    ]
    for (const action of invalidActions) {
      expect(paletteReducer(state, action)).toBe(state)
    }
  })
})

describe('arrangeExtraction', () => {
  const current = [
    { hex: '#111111', locked: false },
    { hex: '#222222', locked: true },
    { hex: '#333333', locked: false },
    { hex: '#444444', locked: true },
    { hex: '#555555', locked: false },
  ]

  it('replaces unlocked slots in place when the target matches the current size', () => {
    const slots = arrangeExtraction(current, ['#AA0000', '#AA1111', '#AA2222'], 5)
    expect(slots.map((slot) => slot.hex)).toEqual([
      '#AA0000',
      '#222222',
      '#AA1111',
      '#444444',
      '#AA2222',
    ])
    expect(slots.map((slot) => slot.source)).toEqual([
      'extracted',
      'locked',
      'extracted',
      'locked',
      'extracted',
    ])
    expect(slots.map((slot) => slot.locked)).toEqual([false, true, false, true, false])
    expect(slots.map((slot) => slot.originalIndex)).toEqual([0, 1, 2, 3, 4])
  })

  it('removes the rightmost unlocked swatches when shrinking', () => {
    const slots = arrangeExtraction(current, ['#AA0000', '#AA1111'], 4)
    expect(slots.map((slot) => slot.hex)).toEqual(['#AA0000', '#222222', '#AA1111', '#444444'])
    expect(slots.map((slot) => slot.originalIndex)).toEqual([0, 1, 2, 3])

    const smaller = arrangeExtraction(current, ['#AA0000'], 3)
    expect(smaller.map((slot) => slot.hex)).toEqual(['#AA0000', '#222222', '#444444'])
    expect(smaller.map((slot) => slot.originalIndex)).toEqual([0, 1, 3])
  })

  it('appends extra extracted colors when growing', () => {
    const slots = arrangeExtraction(
      current,
      ['#E00000', '#E10000', '#E20000', '#E30000'],
      6,
    )
    expect(slots.map((slot) => slot.hex)).toEqual([
      '#E00000',
      '#222222',
      '#E10000',
      '#444444',
      '#E20000',
      '#E30000',
    ])
    expect(slots.map((slot) => slot.originalIndex)).toEqual([0, 1, 2, 3, 4, null])
    expect(slots[5]).toMatchObject({ source: 'extracted', locked: false })
  })

  it('replaces the full palette when nothing is locked', () => {
    const unlocked = fixedSwatches(['#111111', '#222222', '#333333'])

    const shrunk = arrangeExtraction(unlocked, ['#D00000', '#D10000'], 2)
    expect(shrunk.map((slot) => slot.hex)).toEqual(['#D00000', '#D10000'])
    expect(shrunk.map((slot) => slot.originalIndex)).toEqual([0, 1])

    const grown = arrangeExtraction(
      unlocked,
      ['#D00000', '#D10000', '#D20000', '#D30000'],
      4,
    )
    expect(grown.map((slot) => slot.hex)).toEqual(['#D00000', '#D10000', '#D20000', '#D30000'])
    expect(grown.map((slot) => slot.originalIndex)).toEqual([0, 1, 2, null])
  })

  it('returns an empty array for impossible requests', () => {
    const extracted = ['#A00000', '#A10000', '#A20000']
    expect(arrangeExtraction(current, extracted, 1)).toEqual([])
    expect(arrangeExtraction(current, extracted, 17)).toEqual([])
    expect(arrangeExtraction(current, ['#A00000', '#A10000'], 2)).toEqual([])
    expect(arrangeExtraction(current, ['#A00000'], 4)).toEqual([])
    expect(arrangeExtraction(current, [], 5)).toEqual([])
    expect(arrangeExtraction(current, extracted, 4.5)).toEqual([])
  })
})

describe('paletteReducer applyExtraction', () => {
  const ORIGINAL = ['#111111', '#222222', '#333333', '#444444', '#555555']
  const LOCKS = [false, true, false, true, false]

  it('applies colors in place, keeps locks/settings/IDs, and records one undo snapshot', () => {
    let state = stateFrom(fixedSwatches(ORIGINAL, LOCKS), TRIADIC)
    const originalIds = state.swatches.map((swatch) => swatch.id)

    state = paletteReducer(state, {
      type: 'applyExtraction',
      extracted: ['#aa0000', '#aa1111', '#aa2222'],
      targetCount: 5,
    })

    expect(state.swatches.map((swatch) => swatch.hex)).toEqual([
      '#AA0000',
      '#222222',
      '#AA1111',
      '#444444',
      '#AA2222',
    ])
    expect(state.swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(state.swatches.map((swatch) => swatch.id)).toEqual(originalIds)
    expect(state.settings).toEqual(TRIADIC)
    expect(state.history).toHaveLength(1)
    expect(state.history[0].swatches.map((swatch) => swatch.hex)).toEqual(ORIGINAL)
    expect(state.history[0].settings).toEqual(TRIADIC)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(ORIGINAL)
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(undone.settings).toEqual(TRIADIC)
  })

  it('preserves locked swatch objects when shrinking and creates new IDs when growing', () => {
    let state = stateFrom(fixedSwatches(ORIGINAL, LOCKS), TRIADIC)
    const originalIds = state.swatches.map((swatch) => swatch.id)
    const lockedSwatches = [state.swatches[1], state.swatches[3]]

    state = paletteReducer(state, {
      type: 'applyExtraction',
      extracted: ['#AA0000', '#AA1111'],
      targetCount: 4,
    })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual([
      '#AA0000',
      '#222222',
      '#AA1111',
      '#444444',
    ])
    expect(state.swatches[1]).toBe(lockedSwatches[0])
    expect(state.swatches[3]).toBe(lockedSwatches[1])
    expect(state.swatches.map((swatch) => swatch.id)).toEqual(originalIds.slice(0, 4))

    let grown = stateFrom(fixedSwatches(ORIGINAL, LOCKS))
    const grownIds = grown.swatches.map((swatch) => swatch.id)
    grown = paletteReducer(grown, {
      type: 'applyExtraction',
      extracted: ['#E00000', '#E10000', '#E20000', '#E30000'],
      targetCount: 6,
    })
    expect(grown.swatches.map((swatch) => swatch.hex)).toEqual([
      '#E00000',
      '#222222',
      '#E10000',
      '#444444',
      '#E20000',
      '#E30000',
    ])
    expect(grown.swatches.slice(0, 5).map((swatch) => swatch.id)).toEqual(grownIds)
    expect(grownIds).not.toContain(grown.swatches[5].id)
  })

  it('ignores invalid actions, all-locked palettes, and identical results', () => {
    const lockedAll = stateFrom(fixedSwatches(['#111111', '#222222'], [true, true]))
    expect(
      paletteReducer(lockedAll, {
        type: 'applyExtraction',
        extracted: ['#AA0000'],
        targetCount: 3,
      }),
    ).toBe(lockedAll)

    const state = stateFrom(fixedSwatches(ORIGINAL, LOCKS))
    expect(
      paletteReducer(state, { type: 'applyExtraction', extracted: ['#AA0000', '#AA1111'], targetCount: 2 }),
    ).toBe(state)
    expect(
      paletteReducer(state, { type: 'applyExtraction', extracted: ['#AA0000'], targetCount: 4 }),
    ).toBe(state)
    expect(
      paletteReducer(state, {
        type: 'applyExtraction',
        extracted: ['#AA0000', 'not-a-color'],
        targetCount: 4,
      }),
    ).toBe(state)

    const unlocked = stateFrom(fixedSwatches(['#111111', '#222222', '#333333']))
    expect(
      paletteReducer(unlocked, {
        type: 'applyExtraction',
        extracted: ['#111111', '#222222', '#333333'],
        targetCount: 3,
      }),
    ).toBe(unlocked)
  })
})

describe('paletteReducer reorder', () => {
  it('moves swatches while preserving IDs, hex, locks, and settings with one undo snapshot', () => {
    let state = stateFrom(fixedSwatches(PALETTE, [false, true, false, true, false]), TRIADIC)
    const ids = state.swatches.map((swatch) => swatch.id)
    const locked = [state.swatches[1], state.swatches[3]]

    state = paletteReducer(state, { type: 'reorder', fromIndex: 0, toIndex: 3 })
    expect(state.swatches.map((swatch) => swatch.hex)).toEqual([
      '#00FF00',
      '#0000FF',
      '#FFFF00',
      '#FF0000',
      '#FF00FF',
    ])
    expect(state.swatches.map((swatch) => swatch.id)).toEqual([
      ids[1],
      ids[2],
      ids[3],
      ids[0],
      ids[4],
    ])
    expect(state.swatches[0]).toBe(locked[0])
    expect(state.swatches[2]).toBe(locked[1])
    expect(state.swatches.map((swatch) => swatch.locked)).toEqual([true, false, true, false, false])
    expect(state.settings).toEqual(TRIADIC)
    expect(state.history).toHaveLength(1)
    expect(state.history[0].swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(PALETTE)
    expect(undone.swatches.map((swatch) => swatch.id)).toEqual(ids)
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual([
      false,
      true,
      false,
      true,
      false,
    ])
  })

  it('moves backwards and ignores invalid or no-op reorders', () => {
    const state = stateFrom(fixedSwatches(PALETTE))
    const moved = paletteReducer(state, { type: 'reorder', fromIndex: 4, toIndex: 1 })
    expect(moved.swatches.map((swatch) => swatch.hex)).toEqual([
      '#FF0000',
      '#FF00FF',
      '#00FF00',
      '#0000FF',
      '#FFFF00',
    ])
    expect(moved.history).toHaveLength(1)

    expect(paletteReducer(state, { type: 'reorder', fromIndex: 1, toIndex: 1 })).toBe(state)
    expect(paletteReducer(state, { type: 'reorder', fromIndex: -1, toIndex: 1 })).toBe(state)
    expect(paletteReducer(state, { type: 'reorder', fromIndex: 0, toIndex: 5 })).toBe(state)
    expect(paletteReducer(state, { type: 'reorder', fromIndex: 0.5, toIndex: 1 })).toBe(state)
  })
})

describe('paletteReducer applyColors', () => {
  const ORIGINAL = ['#111111', '#222222', '#333333', '#444444', '#555555']
  const LOCKS = [false, true, false, true, false]

  it('applies bulk colors to unlocked swatches with one undo snapshot and redo', () => {
    let state = stateFrom(fixedSwatches(ORIGINAL, LOCKS), TRIADIC)
    const originalIds = state.swatches.map((swatch) => swatch.id)
    const lockedObjects = [state.swatches[1], state.swatches[3]]

    state = paletteReducer(state, {
      type: 'applyColors',
      colors: ['#aa0000', '#ff2222', '#aa1111', '#ff4444', '#aa2222'],
    })

    expect(state.swatches.map((swatch) => swatch.hex)).toEqual([
      '#AA0000',
      '#222222',
      '#AA1111',
      '#444444',
      '#AA2222',
    ])
    expect(state.swatches[1]).toBe(lockedObjects[0])
    expect(state.swatches[3]).toBe(lockedObjects[1])
    expect(state.swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(state.swatches.map((swatch) => swatch.id)).toEqual(originalIds)
    expect(state.settings).toEqual(TRIADIC)
    expect(state.history).toHaveLength(1)
    expect(state.history[0].swatches.map((swatch) => swatch.hex)).toEqual(ORIGINAL)

    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(ORIGINAL)
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(undone.future).toHaveLength(1)

    const redone = paletteReducer(undone, { type: 'redo' })
    expect(redone.swatches.map((swatch) => swatch.hex)).toEqual([
      '#AA0000',
      '#222222',
      '#AA1111',
      '#444444',
      '#AA2222',
    ])
    expect(redone.swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(redone.history).toHaveLength(1)
    expect(redone.future).toHaveLength(0)
  })

  it('ignores malformed, all-locked, or identical actions without adding history', () => {
    const state = stateFrom(fixedSwatches(ORIGINAL, LOCKS))
    expect(paletteReducer(state, { type: 'applyColors', colors: ['#AA0000'] })).toBe(state)
    expect(
      paletteReducer(state, {
        type: 'applyColors',
        colors: ['#AA0000', '#AA1111', '#AA2222', '#AA3333', 'nope'],
      }),
    ).toBe(state)
    expect(
      paletteReducer(state, {
        type: 'applyColors',
        colors: [...ORIGINAL],
      }),
    ).toBe(state)

    const lockedAll = stateFrom(fixedSwatches(['#111111', '#222222'], [true, true]))
    expect(
      paletteReducer(lockedAll, { type: 'applyColors', colors: ['#AAAAAA', '#BBBBBB'] }),
    ).toBe(lockedAll)
  })
})

describe('paletteReducer restoreHistory', () => {
  const ORIGINAL = ['#111111', '#222222', '#333333', '#444444']
  const LOCKS = [false, true, false, true]
  const RESTORED = ['#AA0000', '#BB0000', '#CC0000']
  const RESTORED_SETTINGS: PaletteSettings = { harmony: 'triadic', mood: 'vivid' }

  it('restores colors/settings, resets locks, and pushes the previous state for undo', () => {
    let state = stateFrom(fixedSwatches(ORIGINAL, LOCKS), TRIADIC)
    const originalIds = state.swatches.map((swatch) => swatch.id)

    state = paletteReducer(state, {
      type: 'restoreHistory',
      colors: ['#aa0000', '#bb0000', '#cc0000'],
      settings: RESTORED_SETTINGS,
    })

    expect(state.swatches.map((swatch) => swatch.hex)).toEqual(RESTORED)
    expect(state.swatches.every((swatch) => !swatch.locked)).toBe(true)
    expect(state.swatches.map((swatch) => swatch.id)).not.toEqual(originalIds.slice(0, 3))
    expect(state.settings).toEqual(RESTORED_SETTINGS)
    expect(state.history).toHaveLength(1)
    expect(state.history[0].swatches.map((swatch) => swatch.hex)).toEqual(ORIGINAL)
    expect(state.history[0].swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(state.history[0].settings).toEqual(TRIADIC)

    // Undo brings back the previous swatches (including their snapshot locks
    // and settings) and removes only the restore snapshot.
    const undone = paletteReducer(state, { type: 'undo' })
    expect(undone.swatches.map((swatch) => swatch.hex)).toEqual(ORIGINAL)
    expect(undone.swatches.map((swatch) => swatch.locked)).toEqual(LOCKS)
    expect(undone.settings).toEqual(TRIADIC)
    expect(undone.history).toHaveLength(0)
    expect(undone.future).toHaveLength(1)

    const redone = paletteReducer(undone, { type: 'redo' })
    expect(redone.swatches.map((swatch) => swatch.hex)).toEqual(RESTORED)
    expect(redone.swatches.every((swatch) => !swatch.locked)).toBe(true)
    expect(redone.settings).toEqual(RESTORED_SETTINGS)
    expect(redone.history).toHaveLength(1)
    expect(redone.future).toHaveLength(0)
  })

  it('resets locks and records history when restoring the same colors with locked swatches', () => {
    let state = stateFrom(fixedSwatches(ORIGINAL, LOCKS), TRIADIC)
    state = paletteReducer(state, {
      type: 'restoreHistory',
      colors: ORIGINAL,
      settings: TRIADIC,
    })
    expect(state.swatches.every((swatch) => !swatch.locked)).toBe(true)
    expect(state.history).toHaveLength(1)
  })

  it('ignores invalid actions and the same unlocked palette/settings', () => {
    const state = stateFrom(fixedSwatches(ORIGINAL), TRIADIC)
    expect(
      paletteReducer(state, {
        type: 'restoreHistory',
        colors: ORIGINAL,
        settings: trialSettings(),
      }),
    ).toBe(state)
    expect(
      paletteReducer(state, {
        type: 'restoreHistory',
        colors: ['#AA0000'],
        settings: RESTORED_SETTINGS,
      }),
    ).toBe(state)
    expect(
      paletteReducer(state, {
        type: 'restoreHistory',
        colors: ['#AA0000', 'nope'],
        settings: RESTORED_SETTINGS,
      }),
    ).toBe(state)
    expect(
      paletteReducer(state, {
        type: 'restoreHistory',
        colors: RESTORED,
        settings: { harmony: 'nope' as never, mood: 'auto' },
      }),
    ).toBe(state)
  })
})

function trialSettings(): PaletteSettings {
  return { ...TRIADIC }
}

describe('settingsEqual', () => {
  it('compares both settings fields', () => {
    expect(settingsEqual(DEFAULT_SETTINGS, { harmony: 'auto', mood: 'auto' })).toBe(true)
    expect(settingsEqual(DEFAULT_SETTINGS, { harmony: 'triadic', mood: 'auto' })).toBe(false)
    expect(settingsEqual({ harmony: 'triadic', mood: 'vivid' }, { harmony: 'triadic', mood: 'vivid' })).toBe(true)
  })
})
