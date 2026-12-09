import { describe, expect, it } from 'vitest'
import { windowsFromCodexLimits } from './usage'

describe('windowsFromCodexLimits', () => {
  it('maps the 5h and weekly windows to the keys the UI labels', () => {
    expect(
      windowsFromCodexLimits({
        primary: { usedPercent: 1, windowDurationMins: 300, resetsAt: 1796843012 },
        secondary: { usedPercent: 31, windowDurationMins: 10080, resetsAt: 1796919674 },
      }),
    ).toEqual([
      { key: 'five_hour', utilization: 0.01, resetsAt: 1796843012, status: 'allowed' },
      { key: 'seven_day', utilization: 0.31, resetsAt: 1796919674, status: 'allowed' },
    ])
  })
  it('skips missing windows and marks a full one rejected', () => {
    const out = windowsFromCodexLimits({ primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: null }, secondary: null })
    expect(out).toHaveLength(1)
    expect(out[0]?.status).toBe('rejected')
  })
})
