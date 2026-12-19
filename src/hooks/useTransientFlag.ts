import { useCallback, useEffect, useRef, useState } from 'react'

/** Returns a boolean flag that resets itself after `duration` milliseconds. */
export function useTransientFlag(duration = 1600): [boolean, () => void] {
  const [active, setActive] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const trigger = useCallback(() => {
    setActive(true)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      setActive(false)
      timerRef.current = null
    }, duration)
  }, [duration])

  return [active, trigger]
}
