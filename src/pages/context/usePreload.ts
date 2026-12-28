import { useEffect, useState } from 'react'

/**
 * Start work when the shell mounts. Keep the result available synchronously
 * so opening an already downloaded page never shows a Suspense fallback.
 * Pass a stable loader declared outside the component.
 */
export function usePreload<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{ value: T } | { error: string } | null>(
    null
  )
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    void load().then(
      (value) => {
        if (!cancelled) setResult({ value })
      },
      (cause) => {
        if (!cancelled) setResult({ error: String(cause) })
      }
    )
    return () => {
      cancelled = true
    }
  }, [load, attempt])

  return {
    ready: !!result && 'value' in result,
    value: result && 'value' in result ? result.value : undefined,
    error: result && 'error' in result ? result.error : null,
    retry: () => {
      setResult(null)
      setAttempt((value) => value + 1)
    },
  }
}
