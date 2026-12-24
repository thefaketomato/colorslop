/**
 * Central versioned localStorage persistence.
 *
 * Each store keeps its schema version in the key (`colorslop.<name>.v<N>`) and
 * in the stored JSON envelope (`{ version, ...fields }`). Older version keys
 * remain untouched after migration so a previous app version cannot overwrite
 * newer data and migration can be retried safely.
 */

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export { defaultStorage }

export type StoreFields = Record<string, unknown>

/** Transforms vN fields into the fields expected by vN+1. */
export type StoreMigration = (fields: StoreFields) => unknown

export interface VersionedStore<T> {
  /** Store name used in `colorslop.<name>.v<version>` keys. */
  name: string
  /** Newest schema version this build can read and write. */
  currentVersion: number
  /**
   * Allows an unversioned payload in the v1 key (used by the original palette
   * snapshot). Other stores always require a matching `version` field.
   */
  allowMissingVersion?: boolean
  /** migrations[n] upgrades version n fields to version n+1. */
  migrations?: Readonly<Record<number, StoreMigration>>
  /** Validates/normalizes current-version fields into domain data. */
  validate: (fields: StoreFields) => T | null
  /** Serializes domain data to fields; the engine adds the version envelope. */
  serialize: (value: T) => StoreFields
  /** Returned when nothing valid exists or storage is unavailable. */
  defaultValue: () => T
}

export function storageKey(name: string, version: number): string {
  return `colorslop.${name}.v${version}`
}

/** Whether a `storage` event belongs to one of the watched localStorage keys. */
export function isRelevantStorageEvent(
  event: StorageEvent,
  keys: readonly string[],
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (event.storageArea && storage && event.storageArea !== storage) return false
  return event.key === null || keys.includes(event.key)
}

function isRecord(value: unknown): value is StoreFields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Best-effort write to the store's current-version key. Never throws; returns
 * false when storage is unavailable, serialization fails, or setItem throws
 * (quota/private mode/security restrictions).
 */
export function writeVersionedStore<T>(
  store: VersionedStore<T>,
  value: T,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false
  try {
    const fields = store.serialize(value)
    if (!isRecord(fields)) return false
    const payload = { ...fields, version: store.currentVersion }
    storage.setItem(storageKey(store.name, store.currentVersion), JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

/**
 * Reads the newest present version key, verifies its envelope, runs any
 * sequential migrations, validates/normalizes the current fields, and writes
 * the migrated result back to the current-version key on a best-effort basis.
 * Corrupt JSON, version mismatches, migration failures, invalid fields, and
 * storage exceptions all return the store default without throwing.
 */
export function readVersionedStore<T>(
  store: VersionedStore<T>,
  storage: StorageLike | null = defaultStorage(),
): T {
  if (!storage) return store.defaultValue()
  try {
    let foundVersion: number | null = null
    let raw: string | null = null
    for (let version = store.currentVersion; version >= 1; version -= 1) {
      const candidate = storage.getItem(storageKey(store.name, version))
      if (candidate !== null) {
        foundVersion = version
        raw = candidate
        break
      }
    }
    if (foundVersion === null || raw === null) return store.defaultValue()

    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return store.defaultValue()

    const rawVersion = parsed.version
    if (rawVersion === undefined) {
      if (!(store.allowMissingVersion && foundVersion === 1)) {
        return store.defaultValue()
      }
    } else if (
      typeof rawVersion !== 'number' ||
      !Number.isInteger(rawVersion) ||
      rawVersion !== foundVersion
    ) {
      return store.defaultValue()
    }

    let fields: StoreFields = { ...parsed }
    delete fields.version

    for (let version = foundVersion; version < store.currentVersion; version += 1) {
      const migrate = store.migrations?.[version]
      if (!migrate) return store.defaultValue()
      const migrated = migrate(fields)
      if (!isRecord(migrated)) return store.defaultValue()
      fields = migrated
    }

    const validated = store.validate(fields)
    if (validated === null) return store.defaultValue()

    if (foundVersion < store.currentVersion) {
      writeVersionedStore(store, validated, storage)
    }
    return validated
  } catch {
    return store.defaultValue()
  }
}
