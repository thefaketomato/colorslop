import { useCallback, useEffect, useRef } from 'react'

/**
 * Central one-shot Space guard for focus-returning triggers.
 *
 * Transient UIs (sidebars, modals, popovers) close by returning focus to their
 * trigger for accessibility. Without this guard, pressing Space next would
 * natively activate that focused trigger and reopen the UI instead of running
 * the app's global generate shortcut.
 *
 * Call the returned helper with the trigger whenever closing a transient UI
 * focuses it. The guard clears on pointer-down, focus leaving the trigger, or
 * after the next unmodified Space (which blurs the trigger and calls
 * `onGenerate` with default prevented, so the trigger is not activated).
 * Any future panel/dialog close path should use this helper rather than calling
 * `trigger.focus()` directly.
 */
export function useSpaceGenerateGuard(
  onGenerate: () => void,
): (trigger: HTMLElement | null) => void {
  const guardTriggerRef = useRef<HTMLElement | null>(null)
  const onGenerateRef = useRef(onGenerate)

  useEffect(() => {
    onGenerateRef.current = onGenerate
  }, [onGenerate])

  useEffect(() => {
    const clearGuard = () => {
      guardTriggerRef.current = null
    }

    const handlePointerDown = () => {
      clearGuard()
    }

    const handleFocusIn = (event: FocusEvent) => {
      const guard = guardTriggerRef.current
      if (guard && event.target !== guard) clearGuard()
    }

    const handleFocusOut = (event: FocusEvent) => {
      const guard = guardTriggerRef.current
      if (guard && event.target === guard) clearGuard()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const guard = guardTriggerRef.current
      if (!guard) return
      if (
        event.target !== guard ||
        document.activeElement !== guard ||
        !guard.isConnected
      ) {
        clearGuard()
        return
      }
      if (
        event.code !== 'Space' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.defaultPrevented ||
        event.isComposing
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      clearGuard()
      if (event.repeat) return
      guard.blur()
      onGenerateRef.current()
    }

    window.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('focusin', handleFocusIn, true)
    window.addEventListener('focusout', handleFocusOut, true)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('focusin', handleFocusIn, true)
      window.removeEventListener('focusout', handleFocusOut, true)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [])

  return useCallback((trigger: HTMLElement | null) => {
    if (!trigger) return
    guardTriggerRef.current = trigger
    trigger.focus()
  }, [])
}
