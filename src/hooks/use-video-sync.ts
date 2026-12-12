import { type RefCallback, useCallback, useEffect, useRef, useState } from 'react'
// oxlint-disable max-lines-per-function
import type { ImageMetadata } from '../utils/image.utils'
import { clampVideoTime, maxVideoDrift, noOffsets, type VideoOffsets, type VideoSide } from '../utils/video.utils'
import { type AutoSyncStatus, canAlign, type SideVideo, useAutoSync } from './use-auto-sync'

type UseVideoSyncReturn = {
  autoSync: () => Promise<void>
  autoSyncStatus: AutoSyncStatus
  canAutoSync: boolean
  currentTime: number
  canPlay: boolean
  duration: number
  isPlaying: boolean
  leftVideoRef: RefCallback<HTMLVideoElement>
  offsets: VideoOffsets
  resetShifts: () => void
  rightVideoRef: RefCallback<HTMLVideoElement>
  seek: (time: number) => void
  shift: (side: VideoSide, delta: number) => void
  togglePlay: () => Promise<void>
}

// the shortest media rules the shared timeline
function getSharedDuration(videoDuration: number | undefined, sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }): number {
  const durations = [videoDuration, sources.left?.frameSource?.duration, sources.right?.frameSource?.duration].filter(value => value !== undefined)
  return durations.length > 0 ? Math.min(...durations) : 0
}

// a fresh element has no metadata yet, its seek is applied once they are loaded
function seekWhenReady(video: HTMLVideoElement, time: number) {
  if (video.readyState > 0) {
    video.currentTime = clampVideoTime(time, video.duration)
    return
  }
  video.addEventListener(
    'loadedmetadata',
    () => {
      video.currentTime = clampVideoTime(time, video.duration)
    },
    { once: true },
  )
}

// new media keep the time being watched: every video is paused and moved to it with its own shift, the shift of a replaced video is already dropped
function useSeekOnNewMedia({ getSideVideos, offsets, sources, time }: { getSideVideos: () => SideVideo[]; offsets: VideoOffsets; sources: unknown; time: number }) {
  const seekedSourcesRef = useRef(sources)
  useEffect(() => {
    if (seekedSourcesRef.current === sources) return
    seekedSourcesRef.current = sources
    for (const { side, video } of getSideVideos()) {
      video.pause()
      seekWhenReady(video, time + offsets[side])
    }
  }, [getSideVideos, offsets, sources, time])
}

// callback refs stored in state, so listeners are re-bound when a video element mounts or unmounts
function useSideVideos() {
  const [leftVideo, setLeftVideo] = useState<HTMLVideoElement | undefined>(undefined)
  const [rightVideo, setRightVideo] = useState<HTMLVideoElement | undefined>(undefined)
  const leftVideoRef = useCallback((node: HTMLVideoElement | null) => setLeftVideo(node ?? undefined), [])
  const rightVideoRef = useCallback((node: HTMLVideoElement | null) => setRightVideo(node ?? undefined), [])
  const getSideVideos = useCallback(() => {
    const sideVideos: SideVideo[] = []
    if (leftVideo) sideVideos.push({ side: 'left', video: leftVideo })
    if (rightVideo) sideVideos.push({ side: 'right', video: rightVideo })
    return sideVideos
  }, [leftVideo, rightVideo])
  return { getSideVideos, leftVideoRef, rightVideoRef }
}

// frame sources have no video element to play
function isPlayable(sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }): boolean {
  return !sources.left?.frameSource && !sources.right?.frameSource
}

/**
 * Keep the left and right videos on the same timeline : one play/pause, one seek.
 * Videos the browser can't play have no element, they only contribute their duration and follow the seek time.
 * @param sources - the left and right media metadata, a new metadata means new media and a fresh timeline
 * @param sources.left - the left media metadata
 * @param sources.right - the right media metadata
 * @returns refs to attach to the video elements and the shared playback state
 */
export function useVideoSync(sources: { left: ImageMetadata | undefined; right: ImageMetadata | undefined }): UseVideoSyncReturn {
  const { getSideVideos, leftVideoRef, rightVideoRef } = useSideVideos()
  const [currentTime, setCurrentTime] = useState(0)
  const [videoDuration, setVideoDuration] = useState<number | undefined>(undefined)
  const [isPlaying, setIsPlaying] = useState(false)
  const [offsets, setOffsets] = useState<VideoOffsets>(noOffsets)

  const [previousSources, setPreviousSources] = useState(sources)
  // new media keep the shared time and the shift of the video that stays, only the shift of a replaced video is dropped, reset during render rather than in an effect
  if (previousSources.left !== sources.left || previousSources.right !== sources.right) {
    setPreviousSources(sources)
    setVideoDuration(undefined)
    setIsPlaying(false)
    setOffsets({ left: previousSources.left === sources.left ? offsets.left : 0, right: previousSources.right === sources.right ? offsets.right : 0 })
  }

  const duration = getSharedDuration(videoDuration, sources)

  useSeekOnNewMedia({ getSideVideos, offsets, sources: previousSources, time: currentTime })

  useEffect(() => {
    const sideVideos = getSideVideos()
    const [primary] = sideVideos
    if (!primary) return () => undefined
    const videos = sideVideos.map(({ video }) => video)
    const updateDuration = () => {
      const loadedDurations = videos.map(video => video.duration).filter(value => Number.isFinite(value))
      setVideoDuration(loadedDurations.length > 0 ? Math.min(...loadedDurations) : undefined)
    }
    const handleTimeUpdate = () => {
      const sharedTime = primary.video.currentTime - offsets[primary.side]
      setCurrentTime(sharedTime)
      for (const { side, video } of sideVideos) {
        const wanted = clampVideoTime(sharedTime + offsets[side], video.duration)
        if (video !== primary.video && Math.abs(video.currentTime - wanted) > maxVideoDrift) video.currentTime = wanted
      }
    }
    const handleEnded = async () => {
      for (const { side, video } of sideVideos) video.currentTime = clampVideoTime(offsets[side], video.duration)
      try {
        await Promise.all(videos.map(video => video.play()))
      } catch {
        setIsPlaying(false)
      }
    }
    for (const video of videos) if (video.readyState > 0) video.dispatchEvent(new Event('loadedmetadata'))
    for (const video of videos) video.addEventListener('loadedmetadata', updateDuration)
    primary.video.addEventListener('timeupdate', handleTimeUpdate)
    primary.video.addEventListener('ended', handleEnded)
    return () => {
      for (const video of videos) video.removeEventListener('loadedmetadata', updateDuration)
      primary.video.removeEventListener('timeupdate', handleTimeUpdate)
      primary.video.removeEventListener('ended', handleEnded)
    }
  }, [getSideVideos, offsets])

  const seek = useCallback(
    (time: number) => {
      for (const { side, video } of getSideVideos()) video.currentTime = clampVideoTime(time + offsets[side], video.duration)
      setCurrentTime(time)
    },
    [getSideVideos, offsets],
  )

  // the shift is kept until new media are loaded, so seeking elsewhere keeps the videos in sync
  const moveSide = useCallback(
    (side: VideoSide, delta: number) => {
      const next = offsets[side] + delta
      setOffsets({ ...offsets, [side]: next })
      const target = getSideVideos().find(item => item.side === side)
      if (target) target.video.currentTime = clampVideoTime(currentTime + next, target.video.duration)
    },
    [currentTime, getSideVideos, offsets],
  )

  const togglePlay = useCallback(async () => {
    const sideVideos = getSideVideos()
    const videos = sideVideos.map(item => item.video)
    if (isPlaying) {
      for (const video of videos) video.pause()
      setIsPlaying(false)
      return
    }
    // align them before starting so they begin together
    const [primary] = sideVideos
    if (primary) {
      const sharedTime = primary.video.currentTime - offsets[primary.side]
      for (const { side, video } of sideVideos) video.currentTime = clampVideoTime(sharedTime + offsets[side], video.duration)
    }
    setIsPlaying(true)
    try {
      await Promise.all(videos.map(video => video.play()))
    } catch {
      setIsPlaying(false)
    }
  }, [getSideVideos, isPlaying, offsets])

  const { autoSync, autoSyncStatus, resetAutoSync, shiftByHand: shift } = useAutoSync({ currentTime, getSideVideos, offsets, setIsPlaying, shift: moveSide, sources })

  // every video goes back onto the shared time, the same as before any shift
  const resetShifts = useCallback(() => {
    setOffsets(noOffsets)
    resetAutoSync()
    for (const { video } of getSideVideos()) video.currentTime = clampVideoTime(currentTime, video.duration)
  }, [currentTime, getSideVideos, resetAutoSync])

  return {
    autoSync,
    autoSyncStatus,
    canAutoSync: canAlign(sources),
    canPlay: isPlayable(sources),
    currentTime,
    duration,
    isPlaying,
    leftVideoRef,
    offsets,
    resetShifts,
    rightVideoRef,
    seek,
    shift,
    togglePlay,
  }
}
