import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value,
  })
}

function setExecCommand(value: unknown) {
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value,
  })
}

describe('copyText', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
    Reflect.deleteProperty(document, 'execCommand')
  })

  it('uses the async Clipboard API when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard({ writeText })

    await expect(copyText('#FF5733')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('#FF5733')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('falls back to execCommand when the Clipboard API rejects', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) })
    const execCommand = vi.fn().mockReturnValue(true)
    setExecCommand(execCommand)

    await expect(copyText('#ABCDEF')).resolves.toBe(true)
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('falls back when navigator.clipboard is unavailable', async () => {
    const execCommand = vi.fn().mockReturnValue(true)
    setExecCommand(execCommand)

    await expect(copyText('hello')).resolves.toBe(true)
    expect(execCommand).toHaveBeenCalledWith('copy')
  })

  it('returns false when all copy strategies fail', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) })
    setExecCommand(vi.fn().mockReturnValue(false))

    await expect(copyText('nope')).resolves.toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
})
