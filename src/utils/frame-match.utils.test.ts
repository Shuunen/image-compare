import { correlation, type FrameCapture, findBestMatch, findContentBounds, toGrayscale } from './frame-match.utils'
import { frameDuration } from './video.utils'

const pixelCount = 24

// a picture with a part that never changes and a part that moves, the moving part repeats after the given period
function contentAt(time: number, period = 0): number[] {
  const phase = period > 0 ? (2 * Math.PI * time) / period : time
  return Array.from({ length: pixelCount }, (_value, index) => 80 * (index % 3) + 30 * Math.sin(phase * (1 + (index % 4)) + index * 1.7) + 20 * Math.cos(phase * 0.5 * (1 + (index % 5)) + index))
}

// a picture that does not move for 0.6 seconds around the time 10
const still = (time: number): number[] => (Math.abs(time - 10) < 0.3 ? contentAt(10) : contentAt(time))

// the picture of the reference video around a time, a delta of 0 is the picture itself
const referenceAt =
  (time: number, period = 0): FrameCapture =>
  delta =>
    Promise.resolve(contentAt(time + delta, period))

describe('frame-match', () => {
  it('toGrayscale A should turn RGBA pixels into luma values', () => {
    const [white, black] = toGrayscale([255, 255, 255, 255, 0, 0, 0, 255])
    expect(white).toBeCloseTo(255)
    expect(black).toBe(0)
  })

  it('toGrayscale B should ignore trailing bytes that do not make a pixel', () => {
    expect(toGrayscale([255, 255, 255, 255, 1, 2])).toHaveLength(1)
  })

  it('correlation A should score identical frames as 1', () => {
    expect(correlation([1, 2, 3], [1, 2, 3])).toBeCloseTo(1)
  })

  it('correlation B should ignore brightness and contrast changes', () => {
    expect(correlation([1, 2, 3], [11, 12, 13])).toBeCloseTo(1)
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1)
  })

  it('correlation C should score inverted frames as -1', () => {
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1)
  })

  it('correlation D should score frames it cannot compare as 0', () => {
    expect(correlation([1, 2], [1, 2, 3])).toBe(0)
    expect(correlation([], [])).toBe(0)
    expect(correlation([5, 5, 5], [1, 2, 3])).toBe(0)
  })

  it('findBestMatch A should find the time that shows the reference picture', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time - 4.25)))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })
    expect(match?.time).toBeCloseTo(14.25, 2)
    expect(match?.score).toBeGreaterThan(0.99)
  })

  it('findBestMatch B should refine to the frame step, not only the sampling step', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time - 4.25 - frameDuration * 3)))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })
    expect(match?.time).toBeCloseTo(14.25 + frameDuration * 3, 2)
  })

  it('findBestMatch C should return nothing when no frame is close enough', async () => {
    const capture = vi.fn<() => Promise<number[]>>(() => Promise.resolve(Array.from({ length: pixelCount }, () => 1)))
    await expect(findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })).resolves.toBeUndefined()
  })

  it('findBestMatch D should only read times inside the video duration', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time)))
    await findBestMatch({ capture, center: 2, duration: 5, origin: 2, reference: referenceAt(4) })
    const times = capture.mock.calls.map(([time]) => time)
    expect(Math.min(...times)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...times)).toBeLessThanOrEqual(5)
  })

  it('findBestMatch E should search an unknown duration without an end', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>(() => Promise.resolve(Array.from({ length: pixelCount }, () => 1)))
    await findBestMatch({ capture, center: 2, duration: Number.NaN, origin: 2, reference: referenceAt(4) })
    const times = capture.mock.calls.map(([time]) => time)
    expect(Math.max(...times)).toBeGreaterThan(30)
  })

  it('findBestMatch F should find the picture even when most of the frame never changes', async () => {
    const background = Array.from({ length: pixelCount }, (_value, index) => 500 * (index % 2))
    const withBackground = (frame: number[]) => frame.map((value, index) => value * 0.05 + background[index])
    const capture = (time: number) => Promise.resolve(withBackground(contentAt(time - 4.25)))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: delta => Promise.resolve(withBackground(contentAt(10 + delta))) })
    expect(match?.time).toBeCloseTo(14.25, 2)
  })

  it('findBestMatch G should pick the match closest to the current time when the video repeats', async () => {
    const period = 12
    const capture = (time: number) => Promise.resolve(contentAt(time - 4.25, period))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10, period) })
    expect(match?.time).toBeCloseTo(14.25, 2)
  })

  it('findBestMatch H should follow a repeat that is closer on the other side', async () => {
    const period = 12
    const capture = (time: number) => Promise.resolve(contentAt(time + 4.25, period))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10, period) })
    expect(match?.time).toBeCloseTo(5.75, 2)
  })

  it('findBestMatch I should prefer the repeat closest to the unshifted time, not to where the search is centered', async () => {
    const period = 12
    const capture = (time: number) => Promise.resolve(contentAt(time - 4.25, period))
    const match = await findBestMatch({ capture, center: 22, duration: 100, origin: 10, reference: referenceAt(10, period) })
    expect(match?.time).toBeCloseTo(14.25, 2)
  })

  it('findBestMatch J should stop at the nearest range when the match is sure', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time - 1.5)))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })
    expect(match?.time).toBeCloseTo(11.5, 2)
    const times = capture.mock.calls.map(([time]) => time)
    expect(Math.max(...times)).toBeLessThanOrEqual(13.25)
  })

  it('findBestMatch K should not read the same time twice when the range widens', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time - 4.25)))
    await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })
    const times = capture.mock.calls.map(([time]) => time)
    expect(new Set(times).size).toBe(times.length)
  })

  it('findContentBounds A should find a picture between black side bars', () => {
    const width = 8
    const height = 4
    const frame = Array.from({ length: width * height }, (_value, index) => (index % width >= 2 && index % width <= 5 ? 200 : 0))
    expect(findContentBounds([frame], width, height)).toStrictEqual({ bottom: 3, left: 2, right: 5, top: 0 })
  })

  it('findContentBounds B should find a picture between black top and bottom bars', () => {
    const width = 8
    const height = 6
    const frame = Array.from({ length: width * height }, (_value, index) => (Math.floor(index / width) >= 1 && Math.floor(index / width) <= 4 ? 200 : 0))
    expect(findContentBounds([frame], width, height)).toStrictEqual({ bottom: 4, left: 0, right: 7, top: 1 })
  })

  it('findContentBounds C should not crop an area that is bright in any frame', () => {
    const width = 4
    const height = 2
    const dark = Array.from({ length: width * height }, () => 0)
    const bright = [0, 0, 200, 0, 0, 0, 0, 0]
    expect(findContentBounds([dark, bright], width, height)).toStrictEqual({ bottom: 0, left: 2, right: 2, top: 0 })
  })

  it('findContentBounds D should keep the whole frame when everything is black', () => {
    expect(findContentBounds([Array.from({ length: 8 }, () => 0)], 4, 2)).toStrictEqual({ bottom: 1, left: 0, right: 3, top: 0 })
  })

  it('findBestMatch L should settle the exact frame with a burst when one picture matches over a whole stretch', async () => {
    // nothing moves for 0.6 seconds around the reference time, so a single picture cannot tell where in that stretch the match is
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(still(time - 4.25)))
    const match = await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: delta => Promise.resolve(still(10 + delta)) })
    expect(match?.time).toBeCloseTo(14.25, 1)
  })

  it('findBestMatch M should read the video from where it is and outwards, never from the far end back', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time - 4.25)))
    await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })
    const firstRange = capture.mock.calls.slice(0, 25).map(([time]) => Math.abs(time - 10))
    expect(firstRange[0]).toBe(0)
    expect(firstRange).toStrictEqual(firstRange.toSorted((first, second) => first - second))
  })

  it('findBestMatch N should read the nearest range completely before going further', async () => {
    const capture = vi.fn<(time: number) => Promise<number[]>>((time: number) => Promise.resolve(contentAt(time - 1.5)))
    await findBestMatch({ capture, center: 10, duration: 100, origin: 10, reference: referenceAt(10) })
    const farthest = Math.max(...capture.mock.calls.map(([time]) => Math.abs(time - 10)))
    expect(farthest).toBeLessThanOrEqual(3.5)
  })
})
