import { clampVideoTime, formatVideoShift, formatVideoTime } from './video.utils'

describe('video utils', () => {
  it('formatVideoTime A should format seconds as m:ss', () => {
    expect(formatVideoTime(65.9)).toBe('1:05')
  })

  it('formatVideoTime B should clamp negative values', () => {
    expect(formatVideoTime(-3)).toBe('0:00')
  })

  it('clampVideoTime A should clamp inside the duration', () => {
    expect(clampVideoTime(50, 10)).toBe(10)
    expect(clampVideoTime(-5, 10)).toBe(0)
  })

  it('formatVideoShift A should show a forward shift as seconds and frames', () => {
    expect(formatVideoShift(2 + 5 / 24)).toBe('+2s 5f')
  })

  it('formatVideoShift B should show a backward shift with a minus sign', () => {
    expect(formatVideoShift(-1.5)).toBe('-1s 12f')
  })

  it('formatVideoShift C should show no shift, even a shift smaller than half a frame', () => {
    expect(formatVideoShift(0)).toBe('0s 0f')
    expect(formatVideoShift(0.01)).toBe('0s 0f')
  })

  it('clampVideoTime B should only clamp the start when the duration is unknown', () => {
    expect(clampVideoTime(50, Number.NaN)).toBe(50)
    expect(clampVideoTime(-5, Number.POSITIVE_INFINITY)).toBe(0)
  })
})
