import { invariant } from 'shuutils'
import { clampVideoTime, frameDuration } from './video.utils'

export const thumbnailWidth = 32
export const thumbnailHeight = 18
// how far from the current time the other video is searched, in seconds: near first, the search stops as soon as a match is sure
const nearRange = 3
const mediumRange = 10
const farRange = 30
const searchRanges = [nearRange, mediumRange, farRange]
// a match this good ends the search, a wider range is only searched when nothing reached it
const confidentScore = 0.8
// the brightness under which a pixel belongs to a black bar
const blackLevel = 24
// the coarse pass samples every quarter of a second, the fine pass then checks each frame around its best
const coarseStep = 0.25
const refineRange = coarseStep
// the coarse samples are not exact, so the best few distinct peaks are all checked frame by frame
const peakCount = 5
const peakSeparation = 1
// a short burst of consecutive pictures settles what one picture cannot: a shot where nothing moves matches over a whole second
const burstGap = 3
const burstSide = 3
const burstReach = 12
// below this correlation the frames are considered different, nothing is moved
const minMatchScore = 0.5
// scores this close to the best one are equally good, the one closest to the current time wins
const tieTolerance = 0.03
// keeps the last sample when float steps fall just short of the end of a range
const floatTolerance = 1e-9

const lumaRed = 0.299
const lumaGreen = 0.587
const lumaBlue = 0.114
const channelsPerPixel = 4
const greenOffset = 1
const blueOffset = 2

export type FrameMatch = { score: number; time: number }
export type FrameCapture = (time: number) => Promise<number[]>
type Sample = { frame: number[]; time: number }

/**
 * Turn RGBA pixels into luma values, colors and their differences between two encodes do not matter.
 * @param rgba - the pixels as RGBA bytes
 * @returns one luma value per pixel
 */
export function toGrayscale(rgba: ArrayLike<number>): number[] {
  const luma: number[] = []
  for (let index = 0; index + channelsPerPixel <= rgba.length; index += channelsPerPixel) luma.push(lumaRed * rgba[index] + lumaGreen * rgba[index + greenOffset] + lumaBlue * rgba[index + blueOffset])
  return luma
}

function mean(values: number[]): number {
  let total = 0
  for (const value of values) total += value
  return total / values.length
}

/**
 * Normalized cross-correlation, 1 means the same picture even if brightness or contrast changed.
 * @param first - the first frame as luma values
 * @param second - the second frame as luma values
 * @returns a score between -1 and 1, 0 when a frame is flat or the sizes differ
 */
export function correlation(first: number[], second: number[]): number {
  if (first.length !== second.length || first.length === 0) return 0
  const firstMean = mean(first)
  const secondMean = mean(second)
  let product = 0
  let firstEnergy = 0
  let secondEnergy = 0
  for (const [index, value] of first.entries()) {
    const firstDelta = value - firstMean
    const secondDelta = second[index] - secondMean
    product += firstDelta * secondDelta
    firstEnergy += firstDelta * firstDelta
    secondEnergy += secondDelta * secondDelta
  }
  const denominator = Math.sqrt(firstEnergy * secondEnergy)
  return denominator === 0 ? 0 : product / denominator
}

// zero mean and unit spread, so two encodes of a picture end up with the same values whatever their brightness and contrast, a flat frame ends up all zeros
function standardize(frame: number[]): number[] {
  const average = mean(frame)
  const spread = Math.sqrt(mean(frame.map(value => (value - average) * (value - average))))
  return frame.map(value => (spread === 0 ? 0 : (value - average) / spread))
}

function subtract(frame: number[], background: number[]): number[] {
  return frame.map((value, index) => value - background[index])
}

// the average picture of the searched range is what never changes, a logo or black bars for example
function averageFrame(samples: Sample[]): number[] {
  const [first] = samples
  invariant(first, 'a search range always holds its start')
  return first.frame.map((_value, index) => mean(samples.map(sample => sample.frame[index])))
}

// the times closest to the center come first, so a video is read from where it is and outwards
function nearestFirst(times: number[], center: number): number[] {
  return times.toSorted((first, second) => Math.abs(first - center) - Math.abs(second - center))
}

function sampleTimes(from: number, to: number, step: number): number[] {
  const count = Math.floor((to - from + floatTolerance) / step)
  return Array.from({ length: count + 1 }, (_value, index) => from + index * step)
}

// a pixel brighter than the black level is picture, anything darker is a black bar
const isPicture = (value: number) => value > blackLevel

export type ContentBounds = { bottom: number; left: number; right: number; top: number }

/**
 * Find the picture inside black bars (letterbox or pillarbox), a bar must stay black in every frame to be one.
 * @param frames - luma frames of the same size, taken at different times
 * @param width - the width of each frame in pixels
 * @param height - the height of each frame in pixels
 * @returns the first and last column and row of the picture, the whole frame when everything is black
 */
export function findContentBounds(frames: number[][], width: number, height: number): ContentBounds {
  const columnMax = Array.from({ length: width }, () => 0)
  const rowMax = Array.from({ length: height }, () => 0)
  for (const frame of frames)
    for (const [index, value] of frame.entries()) {
      const column = index % width
      const row = Math.floor(index / width)
      columnMax[column] = Math.max(columnMax[column], value)
      rowMax[row] = Math.max(rowMax[row], value)
    }
  const left = columnMax.findIndex(value => isPicture(value))
  const top = rowMax.findIndex(value => isPicture(value))
  if (left === -1 || top === -1) return { bottom: height - 1, left: 0, right: width - 1, top: 0 }
  return { bottom: rowMax.findLastIndex(value => isPicture(value)), left, right: columnMax.findLastIndex(value => isPicture(value)), top }
}

// the times to read around a center, the closest first, inside the video
function timesAround({ center, duration, reach, step }: { center: number; duration: number; reach: number; step: number }): number[] {
  return nearestFirst(sampleTimes(clampVideoTime(center - reach, duration), clampVideoTime(center + reach, duration), step), center)
}

// every time is asked at once, in order: a capture function reading with one video does them one after the other, with several videos it does several at a time
async function captureSamples(times: number[], capture: FrameCapture): Promise<Sample[]> {
  const frames = await Promise.all(times.map(time => capture(time)))
  return times.map((time, index) => ({ frame: standardize(frames[index]), time }))
}

function bestOf(matches: FrameMatch[]): FrameMatch {
  const [first, ...others] = matches
  invariant(first, 'a search range always holds its start')
  let best = first
  for (const match of others) if (match.score > best.score) best = match
  return best
}

// a scene that repeats matches many times, the closest one to the unshifted time is the likeliest
function nearestAmongBest(matches: FrameMatch[], origin: number): FrameMatch {
  const { score } = bestOf(matches)
  const [nearest] = matches.filter(match => match.score >= score - tieTolerance).toSorted((first, second) => Math.abs(first.time - origin) - Math.abs(second.time - origin))
  invariant(nearest, 'the best match is always among the best matches')
  return nearest
}

// every peak is refined at once, the captures keep their order
function refineAll(peaks: FrameMatch[], refine: (peak: FrameMatch) => Promise<FrameMatch>): Promise<FrameMatch[]> {
  return Promise.all(peaks.map(peak => refine(peak)))
}

// the best samples that are not just neighbors of each other
function topPeaks(matches: FrameMatch[]): FrameMatch[] {
  const peaks: FrameMatch[] = []
  for (const match of matches.toSorted((first, second) => second.score - first.score)) if (peaks.length < peakCount && peaks.every(peak => Math.abs(peak.time - match.time) >= peakSeparation)) peaks.push(match)
  return peaks
}

// a time already read is not read again, a wider range starts with the frames of the narrower one
function remember(capture: FrameCapture): FrameCapture {
  const known = new Map<number, Promise<number[]>>()
  return time => {
    const cached = known.get(time) ?? capture(time)
    known.set(time, cached)
    return cached
  }
}

// the nearest range first: a sure match ends the search, otherwise the best match of all the ranges wins
async function searchRangesInOrder(ranges: number[], search: (range: number) => Promise<FrameMatch>): Promise<FrameMatch> {
  const [range, ...wider] = ranges
  invariant(range !== undefined, 'there is always a range to search')
  const match = await search(range)
  if (match.score >= confidentScore || wider.length === 0) return match
  const widerMatch = await searchRangesInOrder(wider, search)
  return widerMatch.score > match.score ? widerMatch : match
}

// the match is moved frame by frame to where a burst of pictures around the reference lines up best, it only reads the video near the match
async function alignBurst({ anchor, capture, duration, reference }: { anchor: number; capture: FrameCapture; duration: number; reference: FrameCapture }): Promise<number> {
  const padding = burstReach + burstSide * burstGap
  const burstTimes = Array.from({ length: burstSide + burstSide + 1 }, (_value, index) => (index - burstSide) * burstGap * frameDuration)
  const referenceSamples = await captureSamples(burstTimes, reference)
  const frames = await captureSamples(
    Array.from({ length: padding + padding + 1 }, (_value, index) => clampVideoTime(anchor + (index - padding) * frameDuration, duration)),
    capture,
  )
  const background = averageFrame(frames)
  const scored = Array.from({ length: burstReach + burstReach + 1 }, (_value, index): FrameMatch => {
    const shift = index - burstReach
    const scores = referenceSamples.map((sample, burst) => correlation(subtract(sample.frame, background), subtract(frames[padding + shift + (burst - burstSide) * burstGap].frame, background)))
    return { score: mean(scores), time: clampVideoTime(anchor + shift * frameDuration, duration) }
  })
  return bestOf(scored).time
}

/**
 * Find the time of the other video that shows the same picture as the reference frame.
 * A coarse pass samples the range, then a fine pass checks every frame around the best peaks, then a burst of pictures settles the exact frame.
 * What never changes in the range is removed first, so only what moves is compared.
 * @param options - the search settings
 * @param options.capture - grab the luma frame of the other video at a time
 * @param options.center - the time of the other video the searched range is centered on
 * @param options.duration - the duration of the other video, NaN when unknown
 * @param options.origin - the time of the other video when it is not shifted, a scene that repeats resolves to the closest one so the shift stays the smallest
 * @param options.reference - grab the luma frame to find, at a time in seconds around the one to find: 0 is the frame itself
 * @returns the matching time and its score, undefined when no frame is close enough
 */
export async function findBestMatch({ capture, center, duration, origin, reference }: { capture: FrameCapture; center: number; duration: number; origin: number; reference: FrameCapture }): Promise<FrameMatch | undefined> {
  const read = remember(capture)
  const referenceFrame = standardize(await reference(0))
  const search = async (range: number): Promise<FrameMatch> => {
    const coarse = await captureSamples(timesAround({ center, duration, reach: range, step: coarseStep }), read)
    const background = averageFrame(coarse)
    const target = subtract(referenceFrame, background)
    const score = ({ frame, time }: Sample): FrameMatch => ({ score: correlation(target, subtract(frame, background)), time })
    const refine = async ({ time }: FrameMatch): Promise<FrameMatch> => {
      const fine = await captureSamples(timesAround({ center: time, duration, reach: refineRange, step: frameDuration }), read)
      return bestOf(fine.map(sample => score(sample)))
    }
    const refined = await refineAll(topPeaks(coarse.map(sample => score(sample))), refine)
    return nearestAmongBest(refined, origin)
  }
  const best = await searchRangesInOrder(searchRanges, search)
  if (best.score < minMatchScore) return undefined
  return { score: best.score, time: await alignBurst({ anchor: best.time, capture: read, duration, reference }) }
}
