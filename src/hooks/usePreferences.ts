import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferencesEqual,
  readStoredPreferences,
  saveStoredPreferences,
  type GenerationPreferences,
} from '../lib/preferences'

export function usePreferences() {
  const [preferences, setPreferencesState] = useState<GenerationPreferences>(() =>
    typeof window === 'undefined' ? { ...DEFAULT_PREFERENCES } : readStoredPreferences(),
  )

  useEffect(() => {
    saveStoredPreferences(preferences)
  }, [preferences])

  const setPreferences = useCallback((next: GenerationPreferences) => {
    const normalized = normalizePreferences(next)
    setPreferencesState((current) =>
      preferencesEqual(current, normalized) ? current : normalized,
    )
  }, [])

  return { preferences, setPreferences }
}
