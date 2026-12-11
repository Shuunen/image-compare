import { useCallback, useState } from 'react'
import { invariant } from 'shuutils'
import { findBestMatch } from '../utils/frame-match.utils'
import type { ImageMetadata } from '../utils/image.utils'
import { type ContentBox, closeVideoReader, createFileFrameReader, createFrameReader, detectContentBox, detectFileContentBox, openVideoReader } from '../utils/video-frame.utils'
import { clampVideoTime, type VideoOffsets, type VideoSide } from '../utils/video.utils'

export type SideVideo = { side: VideoSide; video: HTMLVideoElement }

// idle before any try, synced when a video was moved onto the picture of the other, not-found when no picture matched
export type AutoSyncStatus = 'idle' | 'syncing' | 'synced' | 'not-found'

type AutoSyncResult = { left: ImageMetadata | undefined; right: ImageMetadata | undefined; status: AutoSyncStatus }

// one picture is the reference, the other video is searched, so the searched one must be a video the browser plays: a frame source costs an extraction per frame
export function canAlign(sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }): boolean {
  return sources.left !== undefined && sources.right !== undefined && (!sources.left.frameSource || !sources.right.frameSource)
}

// hidden copies read the frames at the same time, the videos the user is looking at are never moved
const referenceReaderCount = 2
const searchedReaderCount = 4

function openReaders(source: HTMLVideoElement, count: number): Promise<HTMLVideoElement[]> {
  return Promise.all(Array.from({ length: count }, () => openVideoReader(source)))
}

type AlignSide = { metadata: ImageMetadata; offset: number; side: VideoSide; time: number; video: HTMLVideoElement | undefined }

type FrameReaderSet = { close: () => void; read: (time: number) => Promise<number[]> }

// how to read the frames of the reference: hidden copies of a playable video, or extractions of a file the browser can't play
async function openReferenceReader(reference: AlignSide): Promise<FrameReaderSet> {
  const { frameSource } = reference.metadata
  if (frameSource) {
    const video = { duration: frameSource.duration, file: frameSource.file, height: reference.metadata.height, width: reference.metadata.width }
    const box: ContentBox = await detectFileContentBox(video, reference.time)
    return { close: () => undefined, read: createFileFrameReader(video, box) }
  }
  invariant(reference.video, 'a playable reference needs its video')
  const readers = await openReaders(reference.video, referenceReaderCount)
  const box = await detectContentBox(readers[0], reference.time)
  return { close: () => readers.map(reader => closeVideoReader(reader)), read: createFrameReader({ box, readers }) }
}

// where the searched video shows the reference picture and how far that is from where it is expected, undefined when nothing matches
async function findShift({ reference, searched }: { reference: AlignSide; searched: AlignSide }): Promise<{ delta: number; time: number } | undefined> {
  invariant(searched.video, 'the searched side needs a playable video')
  const searchedReaders = await openReaders(searched.video, searchedReaderCount)
  let referenceReader: FrameReaderSet | undefined = undefined
  try {
    // the searched video should be at the shared time plus its own offset, that is where the search starts
    const sharedTime = reference.time - reference.offset
    const expectedTime = sharedTime + searched.offset
    referenceReader = await openReferenceReader(reference)
    // black bars would squeeze the picture of one video and not the other, so both are cropped to their picture
    const searchedBox = await detectContentBox(searchedReaders[0], expectedTime)
    const { read } = referenceReader
    const referenceDuration = reference.metadata.frameSource?.duration ?? reference.video?.duration ?? 0
    const match = await findBestMatch({
      capture: createFrameReader({ box: searchedBox, readers: searchedReaders }),
      center: expectedTime,
      duration: searched.video.duration,
      origin: sharedTime,
      reference: delta => read(clampVideoTime(reference.time + delta, referenceDuration)),
    })
    return match === undefined ? undefined : { delta: match.time - expectedTime, time: match.time }
  } catch {
    // a video the browser cannot read gives no picture to compare, nothing is moved
    return undefined
  } finally {
    referenceReader?.close()
    for (const reader of searchedReaders) closeVideoReader(reader)
  }
}

// the reference picture stays, the other video is searched around its own time and moved onto the matching frame
async function alignOnReference({ reference, searched, shift }: { reference: AlignSide; searched: AlignSide; shift: (side: VideoSide, delta: number) => void }): Promise<AutoSyncStatus> {
  const found = await findShift({ reference, searched })
  if (found === undefined) return 'not-found'
  shift(searched.side, found.delta)
  invariant(searched.video, 'the searched side needs a playable video')
  // the shift seeks from the time the page remembers, a video snaps to the closest frame so it can differ from where the reference really is
  searched.video.currentTime = clampVideoTime(found.time, searched.video.duration)
  return 'synced'
}

// the status belongs to the media it ran on, so new media start idle without a reset
export function useAutoSync({
  currentTime,
  getSideVideos,
  offsets,
  setIsPlaying,
  shift,
  sources,
}: {
  currentTime: number
  getSideVideos: () => SideVideo[]
  offsets: VideoOffsets
  setIsPlaying: (isPlaying: boolean) => void
  shift: (side: VideoSide, delta: number) => void
  sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }
}) {
  const [result, setResult] = useState<AutoSyncResult | undefined>(undefined)
  const autoSyncStatus: AutoSyncStatus = result && result.left === sources.left && result.right === sources.right ? result.status : 'idle'
  const autoSync = useCallback(async () => {
    const sideVideos = getSideVideos()
    const { left: leftMetadata, right: rightMetadata } = sources
    if (!leftMetadata || !rightMetadata || !canAlign(sources)) return
    for (const { video } of sideVideos) video.pause()
    setIsPlaying(false)
    setResult({ left: leftMetadata, right: rightMetadata, status: 'syncing' })
    const describe = (side: VideoSide, metadata: ImageMetadata): AlignSide => {
      const video = sideVideos.find(item => item.side === side)?.video
      return { metadata, offset: offsets[side], side, time: video ? video.currentTime : Math.max(0, currentTime + offsets[side]), video }
    }
    const left = describe('left', leftMetadata)
    const right = describe('right', rightMetadata)
    // the right video is searched when it plays, so a frame source on the left is only read for the few frames of the reference
    const [reference, searched] = right.video ? [left, right] : [right, left]
    const status = await alignOnReference({ reference, searched, shift })
    setResult({ left: leftMetadata, right: rightMetadata, status })
  }, [currentTime, getSideVideos, offsets, setIsPlaying, shift, sources])
  const resetAutoSync = useCallback(() => setResult(undefined), [])
  return { autoSync, autoSyncStatus, resetAutoSync }
}
