import { act, renderHook } from '@testing-library/react'
import type { ImageMetadata } from '../utils/image.utils'
import { useVideoSync } from './use-video-sync'

// Value: protects=left and right videos share one seek, one play state and the shortest duration; fails_when=seek skips a video or a play rejection leaves isPlaying true; why_new=hooks have no tests and are excluded from coverage; seam=none; no_claim=real playback (happy-dom video, play mocked)

function createVideo(duration: number): HTMLVideoElement {
  const video = globalThis.document.createElement('video')
  Object.defineProperty(video, 'duration', { value: duration })
  return video
}

const leftMeta: ImageMetadata = { filename: 'a.mp4', height: 1, isVideo: true, size: 1, width: 1 }
const rightMeta: ImageMetadata = { filename: 'b.mp4', height: 1, isVideo: true, size: 1, width: 1 }

describe('use-video-sync', () => {
  it('useVideoSync A should seek both videos and expose the shortest duration', () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(10)
    const right = createVideo(8)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.seek(3))
    expect(left.currentTime).toBe(3)
    expect(right.currentTime).toBe(3)
    expect(result.current.currentTime).toBe(3)
    expect(result.current.canPlay).toBe(true)
  })

  it('useVideoSync B should stop playing when play is rejected', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(10)
    vi.spyOn(left, 'play').mockRejectedValue(new Error('blocked'))
    act(() => result.current.leftVideoRef(left))
    await act(async () => {
      await result.current.togglePlay()
    })
    expect(result.current.isPlaying).toBe(false)
  })

  it('useVideoSync C should disallow play and use the frame source duration for unplayable videos', () => {
    const frameMeta: ImageMetadata = { ...rightMeta, frameSource: { duration: 4, file: new File(['x'], 'b.mkv') } }
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: frameMeta }))
    expect(result.current.canPlay).toBe(false)
    expect(result.current.duration).toBe(4)
  })

  it('useVideoSync D should keep the time being watched when the media change', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    act(() => result.current.seek(5))
    rerender({ sources: { left: { ...leftMeta }, right: rightMeta } })
    expect(result.current.currentTime).toBe(5)
  })

  // Value: protects=a new video lands on the time being watched and the shift of the previous one is dropped; fails_when=the new video starts at 0 or keeps the old shift; why_new=new media now keep the time; seam=none; no_claim=real decoding
  it('useVideoSync I should move a new video to the watched time and drop the shift of the replaced video', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.seek(10))
    act(() => result.current.shift('left', 3))
    expect(left.currentTime).toBe(13)
    const newLeft = createVideo(100)
    act(() => result.current.leftVideoRef(newLeft))
    rerender({ sources: { left: { ...leftMeta, filename: 'c.mp4' }, right: rightMeta } })
    expect(result.current.offsets).toStrictEqual({ left: 0, right: 0 })
    expect(result.current.currentTime).toBe(10)
    newLeft.dispatchEvent(new Event('loadedmetadata'))
    expect(newLeft.currentTime).toBe(10)
    expect(right.currentTime).toBe(10)
  })

  // Value: protects=two new videos both land on the watched time; fails_when=one of them is left at 0; why_new=dropping two videos at once was never exercised; seam=none; no_claim=real decoding
  it('useVideoSync J should move two new videos to the watched time', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.seek(42))
    const newLeft = createVideo(100)
    const newRight = createVideo(100)
    act(() => {
      result.current.leftVideoRef(newLeft)
      result.current.rightVideoRef(newRight)
    })
    rerender({ sources: { left: { ...leftMeta, filename: 'c.mp4' }, right: { ...rightMeta, filename: 'd.mp4' } } })
    newLeft.dispatchEvent(new Event('loadedmetadata'))
    newRight.dispatchEvent(new Event('loadedmetadata'))
    expect(newLeft.currentTime).toBe(42)
    expect(newRight.currentTime).toBe(42)
  })

  // Value: protects=a fresh video without metadata gets the watched time once it loads; fails_when=the seek is lost because the element had no metadata yet; why_new=the deferred seek was never exercised; seam=none; no_claim=real metadata loading
  it('useVideoSync K should seek a fresh video once its metadata are loaded', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    act(() => result.current.seek(7))
    const fresh = globalThis.document.createElement('video')
    Object.defineProperty(fresh, 'duration', { value: 100 })
    act(() => result.current.leftVideoRef(fresh))
    rerender({ sources: { left: { ...leftMeta, filename: 'c.mp4' }, right: rightMeta } })
    expect(fresh.currentTime).toBe(0)
    fresh.dispatchEvent(new Event('loadedmetadata'))
    expect(fresh.currentTime).toBe(7)
  })

  // Value: protects=the right video is pulled back to the left one only when it drifts past maxVideoDrift; fails_when=drift is not corrected or tiny drifts cause constant seeking; why_new=timeupdate sync path was never exercised; seam=none; no_claim=real decoding or timing
  it('useVideoSync E should correct only the drift beyond the limit on timeupdate', () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(10)
    const right = createVideo(10)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 5
    right.currentTime = 5.05
    act(() => {
      left.dispatchEvent(new Event('timeupdate'))
    })
    expect(right.currentTime).toBe(5.05)
    expect(result.current.currentTime).toBe(5)
    right.currentTime = 6
    act(() => {
      left.dispatchEvent(new Event('timeupdate'))
    })
    expect(right.currentTime).toBe(5)
  })

  // Value: protects=videos loop together from 0 when the primary ends; fails_when=ended leaves videos at the end or restarts only one; why_new=loop restart path was never exercised; seam=none; no_claim=real playback (play mocked)
  it('useVideoSync F should restart both videos from zero when the video ends', () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(10)
    const right = createVideo(10)
    const leftPlay = vi.spyOn(left, 'play').mockResolvedValue()
    const rightPlay = vi.spyOn(right, 'play').mockResolvedValue()
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 10
    right.currentTime = 10
    act(() => {
      left.dispatchEvent(new Event('ended'))
    })
    expect(left.currentTime).toBe(0)
    expect(right.currentTime).toBe(0)
    expect(leftPlay).toHaveBeenCalledOnce()
    expect(rightPlay).toHaveBeenCalledOnce()
  })

  // Value: protects=the video that stays is paused and kept on the watched time when the other side gets new media; fails_when=it keeps playing or jumps back to 0; why_new=replacing one side was never exercised; seam=none; no_claim=real playback (pause mocked)
  it('useVideoSync G should pause and keep the remaining video on the watched time when the other media is replaced', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    const left = createVideo(10)
    const right = createVideo(10)
    const rightPause = vi.spyOn(right, 'pause').mockReturnValue(undefined)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.seek(7))
    rerender({ sources: { left: { ...leftMeta }, right: rightMeta } })
    expect(rightPause).toHaveBeenCalledWith()
    expect(right.currentTime).toBe(7)
  })

  // Value: protects=a blocked play when the video loops leaves the state paused; fails_when=isPlaying stays true after the restart play is rejected; why_new=the ended restart ignored play rejections; seam=none; no_claim=real playback (play mocked)
  it('useVideoSync H should stop playing when the restart after the end is rejected', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(10)
    const play = vi.spyOn(left, 'play').mockResolvedValueOnce().mockRejectedValueOnce(new Error('blocked'))
    act(() => result.current.leftVideoRef(left))
    await act(async () => {
      await result.current.togglePlay()
    })
    expect(result.current.isPlaying).toBe(true)
    await act(async () => {
      left.dispatchEvent(new Event('ended'))
      await Promise.resolve()
    })
    expect(play).toHaveBeenCalledTimes(2)
    expect(result.current.isPlaying).toBe(false)
  })

  // Value: protects=a shift between the two videos survives seeking elsewhere and is dropped with new media; fails_when=the shift is lost on seek or kept for new media; why_new=shift is new; seam=none; no_claim=real playback
  it('useVideoSync H should keep the shift when seeking and drop it only for replaced media', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.seek(10))
    act(() => result.current.shift('left', 5))
    expect(left.currentTime).toBe(15)
    expect(right.currentTime).toBe(10)
    act(() => result.current.seek(20))
    expect(left.currentTime).toBe(25)
    expect(right.currentTime).toBe(20)
    rerender({ sources: { left: leftMeta, right: { ...rightMeta } } })
    expect(result.current.offsets).toStrictEqual({ left: 5, right: 0 })
  })

  it('useVideoSync S should keep the shift of the video that stays and drop the shift of the replaced one', () => {
    const { rerender, result } = renderHook(({ sources }) => useVideoSync(sources), { initialProps: { sources: { left: leftMeta, right: rightMeta } } })
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.seek(10))
    act(() => result.current.shift('right', 2))
    act(() => result.current.shift('left', 3))
    const newLeft = createVideo(100)
    act(() => result.current.leftVideoRef(newLeft))
    rerender({ sources: { left: { ...leftMeta, filename: 'c.mp4' }, right: rightMeta } })
    expect(result.current.offsets).toStrictEqual({ left: 0, right: 2 })
    newLeft.dispatchEvent(new Event('loadedmetadata'))
    expect(newLeft.currentTime).toBe(10)
    expect(right.currentTime).toBe(12)
  })

  it('useVideoSync R should drop every shift and put the videos back on the shared time', () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    act(() => result.current.shift('right', 2))
    expect(result.current.offsets.right).toBe(2)
    expect(right.currentTime).toBe(2)
    act(() => result.current.resetShifts())
    expect(result.current.offsets).toStrictEqual({ left: 0, right: 0 })
    expect(right.currentTime).toBe(0)
  })
})
