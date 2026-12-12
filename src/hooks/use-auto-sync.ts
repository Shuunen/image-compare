import { useCallback, useEffect, useRef, useState } from 'react'
import { invariant } from 'shuutils'
import { findBestMatch } from '../utils/frame-match.utils'
import type { ImageMetadata } from '../utils/image.utils'
import { type ContentBox, closeVideoReader, createFileFrameReader, createFrameReader, detectContentBox, detectFileContentBox, openVideoReader } from '../utils/video-frame.utils'
import { clampVideoTime, type VideoOffsets, type VideoSide } from '../utils/video.utils'

export type SideVideo = { side: VideoSide; video: HTMLVideoElement }

// idle before any try, synced when a video was moved onto the picture of the other, not-found when no picture matched
export type AutoSyncStatus = 'idle' | 'syncing' | 'synced' | 'not-found'

type AutoSyncResult = { left: ImageMetadata | undefined; right: ImageMetadata | undefined; status: AutoSyncStatus }

function hasMotion(metadata: ImageMetadata): boolean {
  return metadata.isVideo === true || metadata.frameSource !== undefined
}

// both sides must be moving pictures, and one is searched so it must be a video the browser plays: a frame source costs an extraction per frame
export function canAlign(sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }): boolean {
  const { left, right } = sources
  if (left === undefined || right === undefined) return false
  return hasMotion(left) && hasMotion(right) && (left.isVideo === true || right.isVideo === true)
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
  let searchedReaders: HTMLVideoElement[] = []
  let referenceReader: FrameReaderSet | undefined = undefined
  try {
    invariant(searched.video, 'the searched side needs a playable video')
    searchedReaders = await openReaders(searched.video, searchedReaderCount)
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
async function alignOnReference({ isCurrent, reference, searched, shift }: { isCurrent: () => boolean; reference: AlignSide; searched: AlignSide; shift: (side: VideoSide, delta: number) => void }): Promise<AutoSyncStatus | undefined> {
  const found = await findShift({ reference, searched })
  // the search takes a while, the media may have been replaced or reset meanwhile, then nothing is moved
  // the videos are paused, so a time that moved is a seek of the user
  if (!isCurrent() || (searched.video && searched.video.currentTime !== searched.time)) return undefined
  if (found === undefined) return 'not-found'
  shift(searched.side, found.delta)
  invariant(searched.video, 'the searched side needs a playable video')
  // the shift seeks from the time the page remembers, a video snaps to the closest frame so it can differ from where the reference really is
  searched.video.currentTime = clampVideoTime(found.time, searched.video.duration)
  return 'synced'
}

// a result found for other media or other offsets would put the videos out of line
function isSameInputs({
  latest,
  left,
  offsets,
  right,
}: {
  latest: { offsets: VideoOffsets; sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined } }
  left: ImageMetadata
  offsets: VideoOffsets
  right: ImageMetadata
}): boolean {
  return latest.sources.left === left && latest.sources.right === right && latest.offsets.left === offsets.left && latest.offsets.right === offsets.right
}

function describeSide({ currentTime, metadata, offsets, side, sideVideos }: { currentTime: number; metadata: ImageMetadata; offsets: VideoOffsets; side: VideoSide; sideVideos: SideVideo[] }): AlignSide {
  const video = sideVideos.find(item => item.side === side)?.video
  return { metadata, offset: offsets[side], side, time: video ? video.currentTime : Math.max(0, currentTime + offsets[side]), video }
}

// the status belongs to the media it ran on, so new media start idle without a reset
type AutoSyncProps = {
  currentTime: number
  getSideVideos: () => SideVideo[]
  offsets: VideoOffsets
  setIsPlaying: (isPlaying: boolean) => void
  shift: (side: VideoSide, delta: number) => void
  sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }
}

export function useAutoSync({ currentTime, getSideVideos, offsets, setIsPlaying, shift, sources }: AutoSyncProps) {
  const [result, setResult] = useState<AutoSyncResult | undefined>(undefined)
  const latest = useRef({ offsets, sources })
  useEffect(() => {
    latest.current = { offsets, sources }
  }, [offsets, sources])
  const runId = useRef(0)
  const autoSyncStatus: AutoSyncStatus = result && result.left === sources.left && result.right === sources.right ? result.status : 'idle'
  const autoSync = useCallback(async () => {
    const sideVideos = getSideVideos()
    const { left: leftMetadata, right: rightMetadata } = sources
    invariant(leftMetadata && rightMetadata && canAlign(sources), 'auto sync needs two videos to align')
    runId.current += 1
    const currentRun = runId.current
    const isCurrent = () => runId.current === currentRun && isSameInputs({ latest: latest.current, left: leftMetadata, offsets, right: rightMetadata })
    for (const { video } of sideVideos) video.pause()
    setIsPlaying(false)
    setResult({ left: leftMetadata, right: rightMetadata, status: 'syncing' })
    const left = describeSide({ currentTime, metadata: leftMetadata, offsets, side: 'left', sideVideos })
    const right = describeSide({ currentTime, metadata: rightMetadata, offsets, side: 'right', sideVideos })
    // the right video is searched when it plays, so a frame source on the left is only read for the few frames of the reference
    const [reference, searched] = right.video ? [left, right] : [right, left]
    const status = await alignOnReference({ isCurrent, reference, searched, shift })
    if (status === undefined) {
      // a newer run or a reset owns the status, otherwise the discarded run must not stay on syncing
      if (runId.current === currentRun) setResult(undefined)
      return
    }
    setResult({ left: leftMetadata, right: rightMetadata, status })
  }, [currentTime, getSideVideos, offsets, setIsPlaying, shift, sources])
  const resetAutoSync = useCallback(() => {
    runId.current += 1
    setResult(undefined)
  }, [])
  // a shift made by hand makes the result of the last auto-sync obsolete, only the shift made by the auto-sync itself keeps it
  const shiftByHand = useCallback(
    (side: VideoSide, delta: number) => {
      resetAutoSync()
      shift(side, delta)
    },
    [resetAutoSync, shift],
  )
  return { autoSync, autoSyncStatus, resetAutoSync, shiftByHand }
}
