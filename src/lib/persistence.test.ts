import { describe, expect, it, vi } from 'vitest'
import {
  readVersionedStore,
  storageKey,
  writeVersionedStore,
  type StorageLike,
  type StoreFields,
  type VersionedStore,
} from './persistence'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>
} {
  const data = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value
    },
  }
}

interface Demo {
  colors: string[]
  tags: string[]
}

const demoStore: VersionedStore<Demo> = {
  name: 'demo',
  currentVersion: 1,
  validate: (fields) => {
    if (!Array.isArray(fields.colors) || !Array.isArray(fields.tags)) return null
    if (!fields.colors.every((color) => typeof color === 'string')) return null
    if (!fields.tags.every((tag) => typeof tag === 'string')) return null
    return { colors: [...fields.colors], tags: [...fields.tags] }
  },
  serialize: (value) => ({ colors: value.colors, tags: value.tags }),
  defaultValue: () => ({ colors: [], tags: [] }),
}

const V1_KEY = storageKey('demo', 1)

describe('versioned store basics', () => {
  it('uses colorslop.<name>.v<version> keys', () => {
    expect(storageKey('palette', 1)).toBe('colorslop.palette.v1')
    expect(storageKey('favorites', 3)).toBe('colorslop.favorites.v3')
  })

  it('writes the current envelope and reads normalized data', () => {
    const storage = memoryStorage()
    expect(writeVersionedStore(demoStore, { colors: ['#FF0000'], tags: ['warm'] }, storage)).toBe(
      true,
    )
    expect(JSON.parse(storage.data[V1_KEY])).toEqual({
      colors: ['#FF0000'],
      tags: ['warm'],
      version: 1,
    })
    expect(readVersionedStore(demoStore, storage)).toEqual({
      colors: ['#FF0000'],
      tags: ['warm'],
    })
  })

  it('returns fresh defaults when missing, storage is unavailable, or fields are invalid', () => {
    const empty = memoryStorage()
    const first = readVersionedStore(demoStore, empty)
    const second = readVersionedStore(demoStore, empty)
    expect(first).toEqual({ colors: [], tags: [] })
    expect(first).not.toBe(second)
    expect(readVersionedStore(demoStore, null)).toEqual({ colors: [], tags: [] })

    expect(
      readVersionedStore(
        demoStore,
        memoryStorage({ [V1_KEY]: JSON.stringify({ version: 1, colors: 'nope', tags: [] }) }),
      ),
    ).toEqual({ colors: [], tags: [] })
  })

  it('requires a matching envelope version unless missing version is explicitly allowed', () => {
    const unversioned = memoryStorage({
      [V1_KEY]: JSON.stringify({ colors: ['#FF0000'], tags: [] }),
    })
    expect(readVersionedStore(demoStore, unversioned)).toEqual({ colors: [], tags: [] })

    const compatStore: VersionedStore<Demo> = {
      ...demoStore,
      allowMissingVersion: true,
    }
    expect(readVersionedStore(compatStore, unversioned)).toEqual({
      colors: ['#FF0000'],
      tags: [],
    })

    for (const version of [0, 2, 1.5, '1']) {
      const storage = memoryStorage({
        [V1_KEY]: JSON.stringify({ version, colors: ['#FF0000'], tags: [] }),
      })
      expect(readVersionedStore(compatStore, storage)).toEqual({ colors: [], tags: [] })
    }
  })

  it('ignores pre-rename hueshift keys', () => {
    const storage = memoryStorage({
      'hueshift.demo.v1': JSON.stringify({ version: 1, colors: ['#FF0000'], tags: [] }),
    })
    expect(readVersionedStore(demoStore, storage)).toEqual({ colors: [], tags: [] })
  })

  it('never lets serialized fields override the envelope version', () => {
    const storage = memoryStorage()
    const sneaky: VersionedStore<Demo> = {
      ...demoStore,
      serialize: (value) => ({ colors: value.colors, tags: value.tags, version: 99 }),
    }
    writeVersionedStore(sneaky, { colors: ['#FF0000'], tags: [] }, storage)
    expect(JSON.parse(storage.data[V1_KEY]).version).toBe(1)
  })
})

describe('schema migrations', () => {
  const migrateV1toV2 = vi.fn((fields: StoreFields) => ({
    colors: fields.colors,
    tags: fields.tags,
    label: 'migrated-v2',
  }))
  const migrateV2toV3 = vi.fn((fields: StoreFields) => ({
    colors: fields.colors,
    tags: [...(fields.tags as string[]), String(fields.label)],
    revision: 3,
  }))

  const v3Store: VersionedStore<Demo> = {
    name: 'demo',
    currentVersion: 3,
    migrations: { 1: migrateV1toV2, 2: migrateV2toV3 },
    validate: (fields) => {
      if (!Array.isArray(fields.colors) || !Array.isArray(fields.tags)) return null
      if (fields.revision !== 3) return null
      return { colors: fields.colors as string[], tags: fields.tags as string[] }
    },
    serialize: (value) => ({ colors: value.colors, tags: value.tags, revision: 3 }),
    defaultValue: () => ({ colors: [], tags: [] }),
  }

  it('runs migrations sequentially, validates, and writes the migrated v3 key while keeping older keys', () => {
    const storage = memoryStorage({
      [storageKey('demo', 1)]: JSON.stringify({
        version: 1,
        colors: ['#FF0000'],
        tags: ['warm'],
      }),
    })

    const result = readVersionedStore(v3Store, storage)
    expect(result).toEqual({
      colors: ['#FF0000'],
      tags: ['warm', 'migrated-v2'],
    })
    expect(migrateV1toV2).toHaveBeenCalledTimes(1)
    expect(migrateV2toV3).toHaveBeenCalledTimes(1)
    expect(migrateV1toV2.mock.calls[0][0]).toEqual({
      colors: ['#FF0000'],
      tags: ['warm'],
    })
    expect(migrateV2toV3.mock.calls[0][0]).toEqual({
      colors: ['#FF0000'],
      tags: ['warm'],
      label: 'migrated-v2',
    })
    expect(JSON.parse(storage.data[storageKey('demo', 3)])).toEqual({
      colors: ['#FF0000'],
      tags: ['warm', 'migrated-v2'],
      revision: 3,
      version: 3,
    })
    expect(JSON.parse(storage.data[storageKey('demo', 1)]).version).toBe(1)

    // A subsequent read uses v3 directly without rerunning migrations.
    migrateV1toV2.mockClear()
    migrateV2toV3.mockClear()
    expect(readVersionedStore(v3Store, storage)).toEqual(result)
    expect(migrateV1toV2).not.toHaveBeenCalled()
    expect(migrateV2toV3).not.toHaveBeenCalled()
  })

  it('starts from the highest present older version key', () => {
    const storage = memoryStorage({
      [storageKey('demo', 1)]: JSON.stringify({
        version: 1,
        colors: ['#111111'],
        tags: [],
      }),
      [storageKey('demo', 2)]: JSON.stringify({
        version: 2,
        colors: ['#222222'],
        tags: ['from-v2'],
        label: 'already-v2',
      }),
    })
    migrateV1toV2.mockClear()
    migrateV2toV3.mockClear()
    expect(readVersionedStore(v3Store, storage)).toEqual({
      colors: ['#222222'],
      tags: ['from-v2', 'already-v2'],
    })
    expect(migrateV1toV2).not.toHaveBeenCalled()
    expect(migrateV2toV3).toHaveBeenCalledTimes(1)
  })

  it('falls back without overwriting when a migration is missing, throws, or returns invalid data', () => {
    const base = {
      [storageKey('demo', 1)]: JSON.stringify({
        version: 1,
        colors: ['#FF0000'],
        tags: [],
      }),
    }
    const missingMigration: VersionedStore<Demo> = {
      ...v3Store,
      migrations: { 1: migrateV1toV2 },
    }
    const missingStorage = memoryStorage(base)
    expect(readVersionedStore(missingMigration, missingStorage)).toEqual({
      colors: [],
      tags: [],
    })
    expect(missingStorage.data[storageKey('demo', 3)]).toBeUndefined()

    const throwingStorage = memoryStorage(base)
    const throwingStore: VersionedStore<Demo> = {
      ...v3Store,
      migrations: {
        1: migrateV1toV2,
        2: () => {
          throw new Error('boom')
        },
      },
    }
    expect(readVersionedStore(throwingStore, throwingStorage)).toEqual({ colors: [], tags: [] })
    expect(throwingStorage.data[storageKey('demo', 3)]).toBeUndefined()

    const invalidStorage = memoryStorage(base)
    const invalidStore: VersionedStore<Demo> = {
      ...v3Store,
      migrations: {
        1: migrateV1toV2,
        2: () => ({ wrong: true }),
      },
    }
    expect(readVersionedStore(invalidStore, invalidStorage)).toEqual({
      colors: [],
      tags: [],
    })
    expect(invalidStorage.data[storageKey('demo', 3)]).toBeUndefined()

    expect(
      readVersionedStore(
        v3Store,
        memoryStorage({
          [storageKey('demo', 1)]: JSON.stringify({
            version: 1,
            colors: ['#FF0000'],
            tags: [],
          }),
          [storageKey('demo', 2)]: '{broken',
        }),
      ),
    ).toEqual({ colors: [], tags: [] })
  })

  it('does not fall back to stale older data when the current key is corrupt', () => {
    const storage = memoryStorage({
      [storageKey('demo', 1)]: JSON.stringify({
        version: 1,
        colors: ['#111111'],
        tags: [],
      }),
      [storageKey('demo', 3)]: '{broken',
    })
    expect(readVersionedStore(v3Store, storage)).toEqual({ colors: [], tags: [] })
  })

  it('still returns migrated data when write-back fails (quota/security)', () => {
    const base = memoryStorage({
      [storageKey('demo', 1)]: JSON.stringify({
        version: 1,
        colors: ['#FF0000'],
        tags: ['warm'],
      }),
    })
    const quotaStorage: StorageLike = {
      getItem: base.getItem,
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readVersionedStore(v3Store, quotaStorage)).toEqual({
      colors: ['#FF0000'],
      tags: ['warm', 'migrated-v2'],
    })
  })
})

describe('storage failure handling', () => {
  it('swallows read and write exceptions', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readVersionedStore(demoStore, throwing)).toEqual({ colors: [], tags: [] })
    expect(writeVersionedStore(demoStore, { colors: ['#FF0000'], tags: [] }, throwing)).toBe(false)
  })

  it('returns false when serialization throws or storage is missing', () => {
    const storage = memoryStorage()
    const badStore: VersionedStore<Demo> = {
      ...demoStore,
      serialize: () => {
        throw new Error('boom')
      },
    }
    expect(writeVersionedStore(badStore, { colors: [], tags: [] }, storage)).toBe(false)
    expect(writeVersionedStore(demoStore, { colors: [], tags: [] }, null)).toBe(false)
    expect(storage.data).toEqual({})
  })
})
