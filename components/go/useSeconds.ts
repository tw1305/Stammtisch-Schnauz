'use client'

import { useEffect, useState } from 'react'

/** Whole seconds left until the deadline (null before the first tick or without one). */
export function useSeconds(deadline: number | null): number | null {
  const [state, setState] = useState<{ deadline: number; left: number } | null>(null)
  useEffect(() => {
    if (!deadline) return
    const tick = () => setState({ deadline, left: Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) })
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [deadline])
  return deadline && state?.deadline === deadline ? state.left : null
}

/** Green, then amber, red for the last ten seconds. */
export const clockColor = (left: number) => (left <= 10 ? '#D11F1F' : left <= 18 ? '#B86200' : '#1E7A35')
