/** Shared client-side file read/download helpers for JSON, CSS, SVG, and PNG exports. */

/** Reads a File/Blob as UTF-8 text, falling back to FileReader for older browsers. */
export function readFileText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read file'))
    reader.readAsText(file)
  })
}

function clickDownloadLink(filename: string, url: string): void {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
  }
}

/** Downloads a Blob using an object URL and revokes it immediately after the click. */
export function downloadBlobFile(filename: string, blob: Blob): void {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('Blob downloads are unavailable')
  }
  const url = URL.createObjectURL(blob)
  try {
    clickDownloadLink(filename, url)
  } finally {
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
  }
}

/**
 * Downloads UTF-8 text. Uses an object URL when available and falls back to a
 * data URL so JSON/CSS/SVG exports still work in restricted environments.
 */
export function downloadTextFile(
  filename: string,
  text: string,
  mimeType = 'application/json',
): void {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }))
    try {
      clickDownloadLink(filename, url)
    } finally {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
    }
    return
  }
  clickDownloadLink(filename, `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`)
}
