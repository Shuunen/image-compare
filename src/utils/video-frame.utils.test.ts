import { extractFrame } from './ffmpeg.utils'
import { captureGrayFrame, closeVideoReader, createFileFrameReader, createFrameReader, detectContentBox, detectFileContentBox, openVideoReader, seekVideo } from './video-frame.utils'

vi.mock(import('./ffmpeg.utils'))

// a video whose seek is reported as done right away, like a decoded frame
function createSeekableVideo(): HTMLVideoElement {
  const video = globalThis.document.createElement('video')
  let time = 0
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => time,
    set: (value: number) => {
      time = value
      video.dispatchEvent(new Event('seeked'))
    },
  })
  return video
}

function createCanvas(pixels: Uint8ClampedArray | undefined) {
  const context = pixels ? { drawImage: vi.fn<() => void>(), getImageData: vi.fn<() => { data: Uint8ClampedArray }>(() => ({ data: pixels })) } : undefined
  return { context, getContext: vi.fn<() => typeof context>(() => context), height: 0, width: 0 }
}

describe('video-frame', () => {
  it('seekVideo A should resolve without waiting when the video already shows the time', async () => {
    const video = createSeekableVideo()
    const seeked = vi.fn<() => void>()
    video.addEventListener('seeked', seeked)
    await seekVideo(video, 0)
    expect(seeked).not.toHaveBeenCalled()
  })

  it('seekVideo B should wait for the seeked event then resolve', async () => {
    const video = createSeekableVideo()
    await seekVideo(video, 4)
    expect(video.currentTime).toBe(4)
  })

  it('seekVideo C should resolve after a timeout when the browser never reports the seek', async () => {
    vi.useFakeTimers()
    const video = globalThis.document.createElement('video')
    const promise = seekVideo(video, 4)
    vi.advanceTimersByTime(3000)
    await promise
    vi.useRealTimers()
    expect(video.currentTime).toBe(4)
  })

  it('captureGrayFrame A should draw the video in a small canvas and return its luma', async () => {
    const video = createSeekableVideo()
    const canvas = createCanvas(new Uint8ClampedArray([255, 255, 255, 255]))
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    const luma = await captureGrayFrame(video, 0)
    createElement.mockRestore()
    expect(canvas.width).toBe(32)
    expect(canvas.height).toBe(18)
    expect(canvas.context?.drawImage).toHaveBeenCalledWith(video, 0, 0, 32, 18)
    expect(luma[0]).toBeCloseTo(255)
  })

  it('captureGrayFrame B should fail loudly when the browser gives no 2d canvas', async () => {
    const video = createSeekableVideo()
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(createCanvas(undefined) as unknown as HTMLCanvasElement)
    await expect(captureGrayFrame(video, 0)).rejects.toThrow('a 2d canvas context is required to read video frames')
    createElement.mockRestore()
  })

  it('captureGrayFrame C should draw only the box when the video has black bars', async () => {
    const video = createSeekableVideo()
    const canvas = createCanvas(new Uint8ClampedArray([255, 255, 255, 255]))
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    await captureGrayFrame(video, 0, { height: 1080, left: 240, top: 0, width: 1440 })
    createElement.mockRestore()
    expect(canvas.context?.drawImage).toHaveBeenCalledWith(video, 240, 0, 1440, 1080, 0, 0, 32, 18)
  })

  it('detectContentBox A should find the picture between side bars in video pixels', async () => {
    const video = createSeekableVideo()
    Object.defineProperty(video, 'duration', { value: 100 })
    Object.defineProperty(video, 'videoWidth', { value: 1920 })
    Object.defineProperty(video, 'videoHeight', { value: 1080 })
    const pixels = new Uint8ClampedArray(192 * 108 * 4)
    for (let index = 0; index < 192 * 108; index += 1) {
      const isPicture = index % 192 >= 24 && index % 192 < 168
      pixels.set([isPicture ? 200 : 0, isPicture ? 200 : 0, isPicture ? 200 : 0, 255], index * 4)
    }
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(createCanvas(pixels) as unknown as HTMLCanvasElement)
    const box = await detectContentBox(video, 7)
    createElement.mockRestore()
    expect(box).toStrictEqual({ height: 1080, left: 240, top: 0, width: 1440 })
  })

  it('openVideoReader A should give a hidden copy of the video once its first frame is loaded', async () => {
    const source = globalThis.document.createElement('video')
    Object.defineProperty(source, 'currentSrc', { value: 'blob:video' })
    const copy = globalThis.document.createElement('video')
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(copy)
    const opening = openVideoReader(source)
    copy.dispatchEvent(new Event('loadeddata'))
    const reader = await opening
    createElement.mockRestore()
    expect(reader).toBe(copy)
    expect(reader.muted).toBe(true)
    expect(reader.src).toContain('blob:video')
  })

  it('openVideoReader B should give up waiting after a timeout when the copy never loads', async () => {
    vi.useFakeTimers()
    const source = globalThis.document.createElement('video')
    Object.defineProperty(source, 'currentSrc', { value: 'blob:video' })
    const opening = openVideoReader(source)
    await vi.advanceTimersByTimeAsync(10_000)
    vi.useRealTimers()
    await expect(opening).resolves.toBeInstanceOf(globalThis.HTMLVideoElement)
  })

  it('openVideoReader C should fail loudly when the video has no source', async () => {
    await expect(openVideoReader(globalThis.document.createElement('video'))).rejects.toThrow('a video needs a source to be read')
  })

  it('closeVideoReader A should drop the source of the copy', () => {
    const video = globalThis.document.createElement('video')
    video.src = 'blob:video'
    const load = vi.spyOn(video, 'load').mockReturnValue(undefined)
    closeVideoReader(video)
    expect(video.hasAttribute('src')).toBe(false)
    expect(load).toHaveBeenCalledWith()
  })

  it('createFrameReader A should queue the reads when every copy is busy and free the copy even when a read fails', async () => {
    const reader = createSeekableVideo()
    const canvas = createCanvas(new Uint8ClampedArray([255, 255, 255, 255]))
    const broken = createCanvas(undefined)
    const createElement = vi
      .spyOn(globalThis.document, 'createElement')
      .mockReturnValueOnce(broken as unknown as HTMLCanvasElement)
      .mockReturnValue(canvas as unknown as HTMLCanvasElement)
    const read = createFrameReader({ box: undefined, readers: [reader] })
    const results = await Promise.allSettled([read(1), read(2), read(3)])
    createElement.mockRestore()
    expect(results.map(({ status }) => status)).toStrictEqual(['rejected', 'fulfilled', 'fulfilled'])
  })

  it('detectFileContentBox A should find the picture between side bars of a file the browser cannot play', async () => {
    const pixels = new Uint8ClampedArray(192 * 108 * 4)
    for (let index = 0; index < 192 * 108; index += 1) {
      const isPicture = index % 192 >= 24 && index % 192 < 168
      pixels.set([isPicture ? 200 : 0, isPicture ? 200 : 0, isPicture ? 200 : 0, 255], index * 4)
    }
    vi.mocked(extractFrame).mockResolvedValue(new Blob(['frame']))
    const close = vi.fn<() => void>()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn<() => Promise<{ close: () => void }>>(() => Promise.resolve({ close })),
    )
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(createCanvas(pixels) as unknown as HTMLCanvasElement)
    const box = await detectFileContentBox({ duration: 100, file: new File([], 'a.mkv'), height: 1080, width: 1920 }, 0)
    createElement.mockRestore()
    vi.unstubAllGlobals()
    expect(box).toStrictEqual({ height: 1080, left: 240, top: 0, width: 1440 })
    expect(close).toHaveBeenCalledTimes(3)
  })

  it('createFileFrameReader A should read the cropped frame at a time and fail loudly when no frame is extracted', async () => {
    const canvas = createCanvas(new Uint8ClampedArray([255, 255, 255, 255]))
    vi.mocked(extractFrame)
      .mockResolvedValueOnce(new Blob(['frame']))
      .mockResolvedValueOnce(undefined)
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn<() => Promise<{ close: () => void }>>(() => Promise.resolve({ close: vi.fn<() => void>() })),
    )
    const createElement = vi.spyOn(globalThis.document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    const read = createFileFrameReader({ duration: 10, file: new File([], 'a.mkv'), height: 1080, width: 1920 }, { height: 1080, left: 240, top: 0, width: 1440 })
    const luma = await read(20)
    await expect(read(1)).rejects.toThrow('a frame is needed to compare the videos')
    createElement.mockRestore()
    vi.unstubAllGlobals()
    expect(luma[0]).toBeCloseTo(255)
    expect(extractFrame).toHaveBeenCalledWith(expect.any(File), 10)
    expect(canvas.context?.drawImage).toHaveBeenCalledWith(expect.anything(), 240, 0, 1440, 1080, 0, 0, 32, 18)
  })
})
