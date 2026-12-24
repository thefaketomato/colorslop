import { useCallback, useEffect, useState } from 'react'
import { FAVORITES_STORAGE_KEY } from '../config'
import {
  deleteFavoriteEntry,
  mergeFavoriteEntries,
  readStoredFavorites,
  saveFavoriteEntry,
  saveStoredFavorites,
  updateFavoriteEntry,
  type FavoritePalette,
  type SaveFavoriteInput,
  type UpdateFavoritePatch,
} from '../lib/favorites'
import { isRelevantStorageEvent } from '../lib/persistence'

function favoriteListsEqual(
  first: readonly FavoritePalette[],
  second: readonly FavoritePalette[],
): boolean {
  if (first.length !== second.length) return false
  return first.every((entry, index) => {
    const other = second[index]
    return (
      entry.id === other.id &&
      entry.name === other.name &&
      entry.harmony === other.harmony &&
      entry.mood === other.mood &&
      entry.createdAt === other.createdAt &&
      entry.tags.length === other.tags.length &&
      entry.tags.every((tag, tagIndex) => tag === other.tags[tagIndex]) &&
      entry.colors.length === other.colors.length &&
      entry.colors.every((hex, colorIndex) => hex === other.colors[colorIndex])
    )
  })
}

/** Manages curated favorites separately from palette history and undo. */
export function useFavorites() {
  const [favorites, setFavorites] = useState<FavoritePalette[]>(() =>
    typeof window === 'undefined' ? [] : readStoredFavorites(),
  )

  // Persist changes while skipping redundant write-back after a storage sync.
  useEffect(() => {
    const stored = readStoredFavorites()
    if (!favoriteListsEqual(stored, favorites)) saveStoredFavorites(favorites)
  }, [favorites])

  // Reconcile favorites changed in another tab without loops or side effects
  // on the active palette, URL, undo, or palette history.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleStorage = (event: StorageEvent) => {
      if (!isRelevantStorageEvent(event, [FAVORITES_STORAGE_KEY])) return
      const next = readStoredFavorites()
      setFavorites((current) => (favoriteListsEqual(current, next) ? current : next))
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const saveFavorite = useCallback((input: SaveFavoriteInput) => {
    setFavorites((entries) => saveFavoriteEntry(entries, input))
  }, [])

  const updateFavorite = useCallback((id: string, patch: UpdateFavoritePatch) => {
    setFavorites((entries) => updateFavoriteEntry(entries, id, patch))
  }, [])

  const deleteFavorite = useCallback((id: string) => {
    setFavorites((entries) => deleteFavoriteEntry(entries, id))
  }, [])

  const importFavorites = useCallback((imported: readonly FavoritePalette[]) => {
    setFavorites((entries) => mergeFavoriteEntries(entries, imported))
  }, [])

  return {
    favorites,
    saveFavorite,
    updateFavorite,
    deleteFavorite,
    importFavorites,
  }
}
