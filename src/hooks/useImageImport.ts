import { useEffect, useRef, useState } from 'react'
import { filesFromClipboard, hasFileDrag, pickImageFile } from '../lib/imageFiles'

export const IMAGE_FILE_REJECTED_MESSAGE = 'Drop a PNG, JPEG, WebP, or GIF image.'

interface UseImageImportOptions {
  /** Listeners are detached while the extraction dialog is already open. */
  enabled: boolean
  onImageFile: (file: File) => void
  onRejected: (message: string) => void
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]',
    ) !== null
  )
}

/**
 * Window-wide convenience import: pasting an image or dropping image files
 * anywhere on the page invokes `onImageFile`. Returns whether the drop overlay
 * should be visible.
 */
export function useImageImport({ enabled, onImageFile, onRejected }: UseImageImportOptions): boolean {
  const [isDragging, setIsDragging] = useState(false)
  const dragDepthRef = useRef(0)
  const onImageFileRef = useRef(onImageFile)
  const onRejectedRef = useRef(onRejected)

  useEffect(() => {
    onImageFileRef.current = onImageFile
    onRejectedRef.current = onRejected
  }, [onImageFile, onRejected])

  useEffect(() => {
    if (!enabled) return

    const handlePaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) return
      const files = filesFromClipboard(event.clipboardData)
      if (files.length === 0) return
      const file = pickImageFile(files)
      if (!file) return
      event.preventDefault()
      onImageFileRef.current(file)
    }

    const handleDragEnter = (event: DragEvent) => {
      if (!hasFileDrag(event.dataTransfer)) return
      event.preventDefault()
      dragDepthRef.current += 1
      setIsDragging(true)
    }

    const handleDragOver = (event: DragEvent) => {
      if (!hasFileDrag(event.dataTransfer)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }

    const handleDragLeave = () => {
      if (dragDepthRef.current === 0) return
      dragDepthRef.current -= 1
      if (dragDepthRef.current === 0) setIsDragging(false)
    }

    const handleDrop = (event: DragEvent) => {
      if (!hasFileDrag(event.dataTransfer)) return
      event.preventDefault()
      dragDepthRef.current = 0
      setIsDragging(false)

      const file = pickImageFile(event.dataTransfer?.files)
      if (file) {
        onImageFileRef.current(file)
      } else {
        onRejectedRef.current(IMAGE_FILE_REJECTED_MESSAGE)
      }
    }

    window.addEventListener('paste', handlePaste)
    window.addEventListener('dragenter', handleDragEnter)
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('dragleave', handleDragLeave)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('paste', handlePaste)
      window.removeEventListener('dragenter', handleDragEnter)
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('dragleave', handleDragLeave)
      window.removeEventListener('drop', handleDrop)
      dragDepthRef.current = 0
      setIsDragging(false)
    }
  }, [enabled])

  return enabled && isDragging
}
