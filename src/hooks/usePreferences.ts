import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferencesEqual,
  readStoredPreferences,
  saveStoredPreferences,
  type Preferences,
} from '../lib/preferences'

export function usePreferences() {
  const [preferences, setPreferencesState] = useState<Preferences>(() =>
    typeof window === 'undefined' ? { ...DEFAULT_PREFERENCES } : readStoredPreferences(),
  )

  useEffect(() => {
    saveStoredPreferences(preferences)
  }, [preferences])

  const setPreferences = useCallback((next: Preferences) => {
    const normalized = normalizePreferences(next)
    setPreferencesState((current) =>
      preferencesEqual(current, normalized) ? current : normalized,
    )
  }, [])

  return { preferences, setPreferences }
}
