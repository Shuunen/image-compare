import { act, renderHook } from '@testing-library/react'
import type { ImageMetadata } from '../utils/image.utils'
import { useVideoSync } from './use-video-sync'

vi.mock(import('../utils/video-frame.utils'))
const { closeVideoReader, createFileFrameReader, createFrameReader, detectContentBox, detectFileContentBox, openVideoReader } = await import('../utils/video-frame.utils')

// every hidden copy knows the video it copies, so a read gives the picture of that video
const readerSources = new WeakMap<HTMLVideoElement, HTMLVideoElement>()

function mockReading(frameFor: (source: HTMLVideoElement | undefined, time: number) => number[]) {
  vi.mocked(openVideoReader).mockImplementation(source => {
    const reader = createVideo(100)
    readerSources.set(reader, source)
    return Promise.resolve(reader)
  })
  vi.mocked(detectContentBox).mockResolvedValue({ height: 1, left: 0, top: 0, width: 1 })
  vi.mocked(createFrameReader).mockImplementation(
    ({ readers }) =>
      time =>
        Promise.resolve(frameFor(readerSources.get(readers[0]), time)),
  )
}

// a picture with a part that never changes and a part that moves, so only one moment of the right video matches the left picture
function contentAt(time: number): number[] {
  return Array.from({ length: 24 }, (_value, index) => 80 * (index % 3) + 30 * Math.sin(time * (1 + (index % 4)) + index * 1.7) + 20 * Math.cos(time * 0.5 * (1 + (index % 5)) + index))
}

function createVideo(duration: number): HTMLVideoElement {
  const video = globalThis.document.createElement('video')
  Object.defineProperty(video, 'duration', { value: duration })
  return video
}

const leftMeta: ImageMetadata = { filename: 'a.mp4', height: 1, isVideo: true, size: 1, width: 1 }
const rightMeta: ImageMetadata = { filename: 'b.mp4', height: 1, isVideo: true, size: 1, width: 1 }

describe('use-video-sync auto sync', () => {
  it('useVideoSync E should move the right video onto the frame shown on the left', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 10
    // the right video shows the left picture 4.25 seconds later
    mockReading((source, time) => contentAt(source === left ? time : time - 4.25))
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.offsets.right).toBeCloseTo(4.25, 2)
    expect(right.currentTime).toBeCloseTo(14.25, 1)
    expect(result.current.autoSyncStatus).toBe('synced')
  })

  it('useVideoSync F should move nothing when no frame matches', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    right.currentTime = 7
    mockReading(() => Array.from({ length: 24 }, () => 1))
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.offsets.right).toBe(0)
    expect(result.current.autoSyncStatus).toBe('not-found')
    expect(right.currentTime).toBe(7)
  })

  it('useVideoSync G should report not-found when a video cannot be read', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    mockReading(() => [])
    vi.mocked(createFrameReader).mockReturnValue(() => Promise.reject(new Error('tainted canvas')))
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.autoSyncStatus).toBe('not-found')
  })

  it('useVideoSync H should not allow auto sync until both videos are loaded', () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: undefined }))
    expect(result.current.canAutoSync).toBe(false)
  })

  it('useVideoSync I should read with hidden copies and never move the videos the user is looking at', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 10
    right.currentTime = 12
    const timesSeenWhileReading: number[][] = []
    mockReading((_source, time) => {
      timesSeenWhileReading.push([left.currentTime, right.currentTime])
      return contentAt(time)
    })
    vi.mocked(closeVideoReader).mockClear()
    await act(async () => {
      await result.current.autoSync()
    })
    expect(timesSeenWhileReading.length).toBeGreaterThan(0)
    expect(timesSeenWhileReading.every(([leftTime, rightTime]) => leftTime === 10 && rightTime === 12)).toBe(true)
    expect(closeVideoReader).toHaveBeenCalledTimes(6)
  })

  it('useVideoSync J should align a playable right video on a left video the browser cannot play', async () => {
    const frameLeft: ImageMetadata = { ...leftMeta, frameSource: { duration: 100, file: new File([], 'a.mkv') }, isVideo: false }
    const { result } = renderHook(() => useVideoSync({ left: frameLeft, right: rightMeta }))
    const right = createVideo(100)
    act(() => result.current.rightVideoRef(right))
    act(() => result.current.seek(10))
    mockReading((_source, time) => contentAt(time - 4.25))
    vi.mocked(detectFileContentBox).mockResolvedValue({ height: 1, left: 0, top: 0, width: 1 })
    vi.mocked(createFileFrameReader).mockReturnValue(time => Promise.resolve(contentAt(time)))
    expect(result.current.canAutoSync).toBe(true)
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.offsets.right).toBeCloseTo(4.25, 2)
    expect(result.current.offsets.left).toBe(0)
    expect(result.current.autoSyncStatus).toBe('synced')
  })

  it('useVideoSync K should align a playable left video on a right video the browser cannot play', async () => {
    const frameRight: ImageMetadata = { ...rightMeta, frameSource: { duration: 100, file: new File([], 'b.mkv') }, isVideo: false }
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: frameRight }))
    const left = createVideo(100)
    act(() => result.current.leftVideoRef(left))
    act(() => result.current.seek(10))
    mockReading((_source, time) => contentAt(time - 4.25))
    vi.mocked(detectFileContentBox).mockResolvedValue({ height: 1, left: 0, top: 0, width: 1 })
    vi.mocked(createFileFrameReader).mockReturnValue(time => Promise.resolve(contentAt(time)))
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.offsets.left).toBeCloseTo(4.25, 2)
    expect(result.current.offsets.right).toBe(0)
  })

  it('useVideoSync L should not allow auto sync when neither video can be played', () => {
    const frameLeft: ImageMetadata = { ...leftMeta, frameSource: { duration: 100, file: new File([], 'a.mkv') }, isVideo: false }
    const frameRight: ImageMetadata = { ...rightMeta, frameSource: { duration: 100, file: new File([], 'b.mkv') }, isVideo: false }
    const { result } = renderHook(() => useVideoSync({ left: frameLeft, right: frameRight }))
    expect(result.current.canAutoSync).toBe(false)
  })

  it('useVideoSync M should not allow auto sync next to a still image', () => {
    const image: ImageMetadata = { filename: 'c.png', height: 1, size: 1, width: 1 }
    const frameLeft: ImageMetadata = { ...leftMeta, frameSource: { duration: 100, file: new File([], 'a.mkv') }, isVideo: false }
    expect(renderHook(() => useVideoSync({ left: leftMeta, right: image })).result.current.canAutoSync).toBe(false)
    expect(renderHook(() => useVideoSync({ left: frameLeft, right: image })).result.current.canAutoSync).toBe(false)
  })

  it('useVideoSync N should move nothing when the video is replaced during the search', async () => {
    const { rerender, result } = renderHook(props => useVideoSync(props), { initialProps: { left: leftMeta, right: rightMeta } })
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 10
    right.currentTime = 7
    mockReading((source, time) => contentAt(source === left ? time : time - 4.25))
    let search: Promise<void> = Promise.resolve()
    act(() => {
      search = result.current.autoSync()
    })
    rerender({ left: leftMeta, right: { ...rightMeta, filename: 'c.mp4' } })
    await act(async () => {
      await search
    })
    expect(result.current.offsets.right).toBe(0)
    expect(right.currentTime).toBe(7)
    expect(result.current.autoSyncStatus).toBe('idle')
  })

  it('useVideoSync O should move nothing when the user seeks during the search', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 10
    right.currentTime = 7
    mockReading((source, time) => contentAt(source === left ? time : time - 4.25))
    let search: Promise<void> = Promise.resolve()
    act(() => {
      search = result.current.autoSync()
    })
    act(() => result.current.seek(50))
    await act(async () => {
      await search
    })
    expect(result.current.offsets.right).toBe(0)
    expect(right.currentTime).toBe(50)
    expect(result.current.autoSyncStatus).toBe('idle')
  })

  it('useVideoSync P should report not-found when the searched video is missing', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.autoSyncStatus).toBe('not-found')
  })

  it('useVideoSync Q should go back to idle when the user shifts a video after an auto sync', async () => {
    const { result } = renderHook(() => useVideoSync({ left: leftMeta, right: rightMeta }))
    const left = createVideo(100)
    const right = createVideo(100)
    act(() => {
      result.current.leftVideoRef(left)
      result.current.rightVideoRef(right)
    })
    left.currentTime = 10
    mockReading((source, time) => contentAt(source === left ? time : time - 4.25))
    await act(async () => {
      await result.current.autoSync()
    })
    expect(result.current.autoSyncStatus).toBe('synced')
    act(() => result.current.shift('right', 1))
    expect(result.current.autoSyncStatus).toBe('idle')
    expect(result.current.offsets.right).toBeCloseTo(5.25, 2)
  })
})
