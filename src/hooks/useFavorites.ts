import { useCallback, useEffect, useState } from 'react'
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

/** Manages curated favorites separately from palette history and undo. */
export function useFavorites() {
  const [favorites, setFavorites] = useState<FavoritePalette[]>(() =>
    typeof window === 'undefined' ? [] : readStoredFavorites(),
  )

  useEffect(() => {
    saveStoredFavorites(favorites)
  }, [favorites])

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
