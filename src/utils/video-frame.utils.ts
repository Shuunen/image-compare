import { invariant } from 'shuutils'
import { extractFrame } from './ffmpeg.utils'
import { findContentBounds, thumbnailHeight, thumbnailWidth, toGrayscale } from './frame-match.utils'
import { clampVideoTime } from './video.utils'

// a seek that never reports back must not leave the sync spinning forever
const seekTimeout = 3000
// a hidden copy of a video that never loads must not leave the sync spinning forever
const readerTimeout = 10_000
// seeking to the time already shown fires no event, so it is not waited for
const sameTimeTolerance = 0.001
// the black bars are looked for at this size, in a few frames around the current time so a dark scene is not mistaken for a bar and the video does not jump far away
const detectWidth = 192
const detectHeight = 108
const detectReach = 3
const detectOffsets = Array.from({ length: detectReach + detectReach + 1 }, (_value, index) => index - detectReach)

/** the picture of a video without its black bars, in video pixels */
export type ContentBox = { height: number; left: number; top: number; width: number }

/**
 * Move a video to a time and wait until its frame is decoded.
 * @param video - the video element to move
 * @param time - the wanted time in seconds
 * @returns a promise resolved once the frame is ready, or after a timeout
 */
export function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < sameTimeTolerance) return Promise.resolve()
  const { promise, resolve } = Promise.withResolvers<undefined>()
  video.addEventListener('seeked', () => resolve(undefined), { once: true })
  // a timeout that fires after the seek is harmless, the promise is already resolved
  globalThis.setTimeout(() => resolve(undefined), seekTimeout)
  video.currentTime = time
  return promise
}

/**
 * Open a hidden copy of a video, to read its frames without moving the video the user is looking at.
 * @param source - the video shown to the user, its source must be same origin so the canvas stays readable
 * @returns the hidden copy, ready to be moved, to close once done
 */
export async function openVideoReader(source: HTMLVideoElement): Promise<HTMLVideoElement> {
  invariant(source.currentSrc, 'a video needs a source to be read')
  const reader = globalThis.document.createElement('video')
  reader.muted = true
  reader.preload = 'auto'
  reader.crossOrigin = source.crossOrigin
  const { promise, resolve } = Promise.withResolvers<undefined>()
  reader.addEventListener('loadeddata', () => resolve(undefined), { once: true })
  globalThis.setTimeout(() => resolve(undefined), readerTimeout)
  reader.src = source.currentSrc
  await promise
  return reader
}

/**
 * Release a hidden copy of a video, so the browser stops decoding it.
 * @param reader - the hidden copy to close
 */
export function closeVideoReader(reader: HTMLVideoElement) {
  reader.removeAttribute('src')
  reader.load()
}

// the frame shown now, drawn at the given size, cropped to the box when there is one
function drawGrayFrame(video: CanvasImageSource, { height, width }: { height: number; width: number }, box: ContentBox | undefined): number[] {
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  invariant(context, 'a 2d canvas context is required to read video frames')
  if (box) context.drawImage(video, box.left, box.top, box.width, box.height, 0, 0, width, height)
  else context.drawImage(video, 0, 0, width, height)
  return toGrayscale(context.getImageData(0, 0, width, height).data)
}

/**
 * Capture a small grayscale picture of a video at a time, used to compare two videos.
 * @param video - the video element to read, its source must be same origin so the canvas stays readable
 * @param time - the time to capture in seconds
 * @param box - the picture without its black bars, the whole frame when missing
 * @returns the luma value of each thumbnail pixel
 */
export async function captureGrayFrame(video: HTMLVideoElement, time: number, box?: ContentBox): Promise<number[]> {
  await seekVideo(video, time)
  return drawGrayFrame(video, { height: thumbnailHeight, width: thumbnailWidth }, box)
}

/**
 * Make a function that reads the frame of a video at a time, with several hidden copies of the video that seek at the same time.
 * Reads wait for a free copy in the order they are asked, so the first times asked are the first read.
 * @param options - the copies to read with and the picture to keep
 * @param options.box - the picture without its black bars, the whole frame when missing
 * @param options.readers - the hidden copies of one video
 * @returns the function reading a frame at a time
 */
export function createFrameReader({ box, readers }: { box: ContentBox | undefined; readers: HTMLVideoElement[] }): (time: number) => Promise<number[]> {
  const idle = [...readers]
  const waiting: ((reader: HTMLVideoElement) => void)[] = []
  const acquire = (): Promise<HTMLVideoElement> => {
    const reader = idle.shift()
    if (reader) return Promise.resolve(reader)
    const { promise, resolve } = Promise.withResolvers<HTMLVideoElement>()
    waiting.push(resolve)
    return promise
  }
  const release = (reader: HTMLVideoElement) => {
    const next = waiting.shift()
    if (next) next(reader)
    else idle.push(reader)
  }
  return async time => {
    const reader = await acquire()
    try {
      return await captureGrayFrame(reader, time, box)
    } finally {
      release(reader)
    }
  }
}

async function captureDetectionFrames(video: HTMLVideoElement, times: number[]): Promise<number[][]> {
  const [time, ...rest] = times
  if (time === undefined) return []
  await seekVideo(video, time)
  return [drawGrayFrame(video, { height: detectHeight, width: detectWidth }, undefined), ...(await captureDetectionFrames(video, rest))]
}

// the box of the picture between the black bars, scaled from the detection size to the size of the video
function boxFromFrames(frames: number[][], size: { height: number; width: number }): ContentBox {
  const { bottom, left, right, top } = findContentBounds(frames, detectWidth, detectHeight)
  const scaleX = size.width / detectWidth
  const scaleY = size.height / detectHeight
  return { height: (bottom - top + 1) * scaleY, left: left * scaleX, top: top * scaleY, width: (right - left + 1) * scaleX }
}

/**
 * Find the picture of a video inside its black bars, so videos with and without bars can be compared.
 * @param video - the hidden copy of the video to read, it is moved
 * @param time - the time to look around
 * @returns the box of the picture in video pixels
 */
export async function detectContentBox(video: HTMLVideoElement, time: number): Promise<ContentBox> {
  const frames = await captureDetectionFrames(
    video,
    detectOffsets.map(offset => clampVideoTime(time + offset, video.duration)),
  )
  return boxFromFrames(frames, { height: video.videoHeight, width: video.videoWidth })
}

// a frame of a video the browser can't play, extracted with ffmpeg and drawn like a frame of a playable video
async function readFileFrame({ box, duration, file, size, time }: { box: ContentBox | undefined; duration: number; file: File; size: { height: number; width: number }; time: number }): Promise<number[]> {
  const frame = await extractFrame(file, clampVideoTime(time, duration))
  invariant(frame, 'a frame is needed to compare the videos')
  const bitmap = await globalThis.createImageBitmap(frame)
  try {
    return drawGrayFrame(bitmap, size, box)
  } finally {
    bitmap.close()
  }
}

type FileVideo = { duration: number; file: File; height: number; width: number }

// a few seconds around the time are enough to see the black bars, every frame costs an extraction
const fileDetectReach = 1
const fileDetectOffsets = Array.from({ length: fileDetectReach + fileDetectReach + 1 }, (_value, index) => index - fileDetectReach)

/**
 * Find the picture inside the black bars of a video the browser can't play.
 * @param video - the file, its duration and its size in pixels
 * @param time - the time to look around
 * @returns the box of the picture in video pixels
 */
export async function detectFileContentBox(video: FileVideo, time: number): Promise<ContentBox> {
  const times = fileDetectOffsets.map(offset => time + offset)
  const frames = await Promise.all(times.map(each => readFileFrame({ box: undefined, duration: video.duration, file: video.file, size: { height: detectHeight, width: detectWidth }, time: each })))
  return boxFromFrames(frames, video)
}

/**
 * Make a function that reads the frame of a video the browser can't play at a time.
 * @param video - the file, its duration and its size in pixels
 * @param box - the picture without its black bars, the whole frame when missing
 * @returns the function reading a frame at a time
 */
export function createFileFrameReader(video: FileVideo, box: ContentBox | undefined): (time: number) => Promise<number[]> {
  return time => readFileFrame({ box, duration: video.duration, file: video.file, size: { height: thumbnailHeight, width: thumbnailWidth }, time })
}
