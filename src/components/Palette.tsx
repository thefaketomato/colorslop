import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { PALETTE_LIMITS, ROUNDED_PALETTE_GAP } from '../config'
import type { ColorVisionMode } from '../lib/colorVision'
import type { Swatch } from '../lib/paletteState'
import { ColorSwatch } from './ColorSwatch'

interface PaletteProps {
  swatches: Swatch[]
  stacked: boolean
  canRemove: boolean
  visionMode: ColorVisionMode
  /** Effective harmony anchor row, or null when no chromatic color is locked. */
  anchorIndex: number | null
  onToggleLock: (id: string) => void
  onColorChange: (id: string, hex: string) => void
  onRemove: (id: string) => void
  onReorder: (fromIndex: number, toIndex: number) => void
  onOpenColorEditor: (id: string, trigger: HTMLButtonElement | null) => void
  onNotify: (message: string) => void
  focusWithSpaceGuard: (trigger: HTMLElement | null) => void
  /** Focus target when keyboard removal reaches the 2-color minimum. */
  removeFocusFallbackRef?: RefObject<HTMLButtonElement | null>
  showColorNames: boolean
  roundedSwatches: boolean
}

interface DragSession {
  pointerId: number
  swatchId: string
  fromIndex: number
  targetIndex: number
}

interface DropIndicator {
  left: number
  top: number
  width: number
  height: number
}

const SWATCH_SELECTOR = '.swatch[data-swatch-id]'
const PALETTE_STYLE = {
  '--palette-gap': `${ROUNDED_PALETTE_GAP}px`,
} as CSSProperties

export function Palette({
  swatches,
  stacked,
  canRemove,
  visionMode,
  anchorIndex,
  onToggleLock,
  onColorChange,
  onRemove,
  onReorder,
  onOpenColorEditor,
  onNotify,
  focusWithSpaceGuard,
  removeFocusFallbackRef,
  showColorNames,
  roundedSwatches,
}: PaletteProps) {
  const paletteRef = useRef<HTMLElement>(null)
  const sessionRef = useRef<DragSession | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const pendingRemoveFocusRef = useRef<number | 'fallback' | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null)

  useEffect(
    () => () => {
      cleanupRef.current?.()
    },
    [],
  )

  // Keyboard removal unmounts the focused Remove button. After the swatch
  // list updates, move focus to the next (or previous) swatch's Remove button,
  // or to the Add fallback when the 2-color minimum disables all Remove buttons.
  useEffect(() => {
    const pending = pendingRemoveFocusRef.current
    if (pending === null) return
    pendingRemoveFocusRef.current = null
    if (pending === 'fallback') {
      if (removeFocusFallbackRef?.current) removeFocusFallbackRef.current.focus()
      return
    }
    const swatchNodes = paletteRef.current?.querySelectorAll<HTMLElement>(
      '.swatch[data-swatch-id]',
    )
    const target = swatchNodes?.[pending]
    const removeButton = target?.querySelector<HTMLButtonElement>(
      'button[data-remove-swatch]',
    )
    if (removeButton && !removeButton.disabled) {
      removeButton.focus()
    } else if (removeFocusFallbackRef?.current) {
      removeFocusFallbackRef.current.focus()
    }
  }, [removeFocusFallbackRef, swatches])

  const handleRemoveSwatch = (id: string) => {
    const active = document.activeElement
    const keyboardRemoval =
      active instanceof HTMLElement && active.dataset.removeSwatch === id
    if (keyboardRemoval) {
      const index = swatches.findIndex((swatch) => swatch.id === id)
      const remaining = swatches.length - 1
      if (remaining > PALETTE_LIMITS.min) {
        pendingRemoveFocusRef.current = Math.min(index, remaining - 1)
      } else {
        pendingRemoveFocusRef.current = 'fallback'
      }
    } else {
      pendingRemoveFocusRef.current = null
    }
    onRemove(id)
  }

  const finishDrag = useCallback(() => {
    sessionRef.current = null
    setDraggingId(null)
    setDropIndicator(null)
  }, [])

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (sessionRef.current) return
    if (event.button !== 0) return
    const target = event.target instanceof Element ? event.target : null
    if (!target) return
    const swatchEl = target.closest<HTMLElement>(SWATCH_SELECTOR)
    if (!swatchEl || !paletteRef.current?.contains(swatchEl)) return
    const swatchId = swatchEl.dataset.swatchId
    if (!swatchId) return
    const fromIndex = swatches.findIndex((swatch) => swatch.id === swatchId)
    if (fromIndex < 0) return

    const onHandle = target.closest('.swatch__drag-handle') !== null
    if (!onHandle) {
      // Touch drags start from the dedicated handle so stacked palettes can
      // still be scrolled by touching a row.
      if (event.pointerType === 'touch') return
      if (
        target.closest(
          'button, a, input, textarea, select, form, [contenteditable="true"]',
        )
      ) {
        return
      }
    }

    event.preventDefault()
    const pointerId = event.pointerId
    const palette = paletteRef.current
    try {
      palette?.setPointerCapture?.(pointerId)
    } catch {
      // Pointer capture is an enhancement; window listeners still work.
    }

    const session: DragSession = {
      pointerId,
      swatchId,
      fromIndex,
      targetIndex: fromIndex,
    }
    sessionRef.current = session
    setDraggingId(swatchId)
    setDropIndicator(null)

    const update = (moveEvent: PointerEvent) => {
      const active = sessionRef.current
      if (!active || moveEvent.pointerId !== active.pointerId) return
      const paletteNode = paletteRef.current
      if (!paletteNode) return

      if (stacked) {
        const paletteRect = paletteNode.getBoundingClientRect()
        if (moveEvent.clientY < paletteRect.top + 40) {
          paletteNode.scrollTop = Math.max(0, paletteNode.scrollTop - 14)
        } else if (moveEvent.clientY > paletteRect.bottom - 40) {
          paletteNode.scrollTop += 14
        }
      }

      const elements = Array.from(
        paletteNode.querySelectorAll<HTMLElement>(SWATCH_SELECTOR),
      )
      if (elements.length === 0) return

      const pointer = stacked ? moveEvent.clientY : moveEvent.clientX
      let passed = 0
      for (let index = 0; index < elements.length; index += 1) {
        if (index === active.fromIndex) continue
        const rect = elements[index].getBoundingClientRect()
        const center = stacked
          ? rect.top + rect.height / 2
          : rect.left + rect.width / 2
        if (pointer > center) passed += 1
      }
      const targetIndex = Math.min(elements.length - 1, Math.max(0, passed))
      active.targetIndex = targetIndex
      if (targetIndex === active.fromIndex) {
        setDropIndicator(null)
        return
      }

      // Convert the target index into an insertion gap in the current DOM
      // order, then position the visual indicator in that gap.
      const gap = targetIndex > active.fromIndex ? targetIndex + 1 : targetIndex
      const paletteRect = paletteNode.getBoundingClientRect()
      const rects = elements.map((element) => element.getBoundingClientRect())
      const reference = rects[0]
      if (stacked) {
        let y: number
        if (gap === 0) {
          y = rects[0].top + (roundedSwatches ? -ROUNDED_PALETTE_GAP / 2 : 2)
        } else if (gap === rects.length) {
          y =
            rects[rects.length - 1].bottom +
            (roundedSwatches ? ROUNDED_PALETTE_GAP / 2 : -2)
        } else {
          y = (rects[gap - 1].bottom + rects[gap].top) / 2
        }
        setDropIndicator({
          left: Math.round(
            reference.left - paletteRect.left + (roundedSwatches ? 12 : 2),
          ),
          top: Math.round(y - paletteRect.top + paletteNode.scrollTop - 2),
          width: Math.round(reference.width - (roundedSwatches ? 24 : 4)),
          height: 4,
        })
      } else {
        let x: number
        if (gap === 0) {
          x = rects[0].left + (roundedSwatches ? -ROUNDED_PALETTE_GAP / 2 : 2)
        } else if (gap === rects.length) {
          x =
            rects[rects.length - 1].right +
            (roundedSwatches ? ROUNDED_PALETTE_GAP / 2 : -2)
        } else {
          x = (rects[gap - 1].right + rects[gap].left) / 2
        }
        setDropIndicator({
          left: Math.round(x - paletteRect.left - 2),
          top: Math.round(
            reference.top - paletteRect.top + (roundedSwatches ? 12 : 2),
          ),
          width: 4,
          height: Math.round(reference.height - (roundedSwatches ? 24 : 4)),
        })
      }
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', update)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', cancelKey, true)
      cleanupRef.current = null
      try {
        palette?.releasePointerCapture?.(pointerId)
      } catch {
        // Capture may already have been released.
      }
    }

    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== sessionRef.current?.pointerId) return
      const active = sessionRef.current
      cleanup()
      finishDrag()
      if (
        endEvent.type === 'pointerup' &&
        active &&
        active.targetIndex !== active.fromIndex
      ) {
        onReorder(active.fromIndex, active.targetIndex)
      }
    }

    const cancelKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      cleanup()
      finishDrag()
    }

    cleanupRef.current = cleanup
    window.addEventListener('pointermove', update)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', cancelKey, true)
  }

  const moveSwatch = (id: string, delta: -1 | 1) => {
    const index = swatches.findIndex((swatch) => swatch.id === id)
    if (index < 0) return
    const target = index + delta
    if (target < 0 || target >= swatches.length) return
    onReorder(index, target)
  }

  return (
    <main
      ref={paletteRef}
      className={`palette ${stacked ? 'palette--stacked' : 'palette--columns'}${roundedSwatches ? '' : ' palette--bars'}`}
      style={PALETTE_STYLE}
      aria-label="Color palette"
      onPointerDown={handlePointerDown}
      onDragStart={(event) => event.preventDefault()}
    >
      {swatches.map((swatch, index) => (
        <ColorSwatch
          key={swatch.id}
          swatch={swatch}
          index={index}
          total={swatches.length}
          stacked={stacked}
          canRemove={canRemove}
          visionMode={visionMode}
          isAnchor={anchorIndex === index}
          isDragging={draggingId === swatch.id}
          onToggleLock={onToggleLock}
          onColorChange={onColorChange}
          onRemove={handleRemoveSwatch}
          onMove={moveSwatch}
          onOpenColorEditor={onOpenColorEditor}
          onNotify={onNotify}
          focusWithSpaceGuard={focusWithSpaceGuard}
          showColorNames={showColorNames}
        />
      ))}
      {dropIndicator && (
        <div
          className="palette__drop-indicator"
          style={{
            left: dropIndicator.left,
            top: dropIndicator.top,
            width: dropIndicator.width,
            height: dropIndicator.height,
          }}
          aria-hidden="true"
        />
      )}
    </main>
  )
}
