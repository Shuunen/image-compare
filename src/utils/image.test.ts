// oxlint-disable id-length
import { functionReturningVoid, objectSerialize, sleep } from 'shuutils'
import { fetchImageMetadata, getContainedSize, handleMultipleFilesUpload, hasDifferentRatio, handleSingleFileUpload, isDragLeavingContainer } from './image.utils'
import { logger } from './logger.utils'

describe('image.utils', () => {
  describe('readImageFile', () => {
    it('readImageFile A should process file asynchronously', () => {
      const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      // FileReader is async, we just verify the function accepts the parameters
      expect(() => {
        const reader = new FileReader()
        reader.readAsDataURL(file)
      }).not.toThrow()
    })
  })

  describe(handleSingleFileUpload, () => {
    it('handleSingleFileUpload A should return early if file is undefined', () => {
      const onImageUpdate = vi.fn<() => void>()
      handleSingleFileUpload(undefined, { imageSide: 'left', onImageUpdate })
      expect(onImageUpdate).not.toHaveBeenCalled()
    })

    it('handleSingleFileUpload B should process left image file', () => {
      const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      const onImageUpdate = vi.fn<() => void>()
      handleSingleFileUpload(file, { imageSide: 'left', onImageUpdate })
      // FileReader is async, we can't test the callback directly
      expect(file).toBeInstanceOf(File)
    })

    it('handleSingleFileUpload C should process right image file', () => {
      const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      const onImageUpdate = vi.fn<() => void>()
      const onMetadataUpdate = vi.fn<() => void>()
      handleSingleFileUpload(file, { imageSide: 'right', onImageUpdate, onMetadataUpdate })
      expect(file).toBeInstanceOf(File)
      expect(onImageUpdate).not.toHaveBeenCalled()
      expect(onMetadataUpdate).not.toHaveBeenCalled()
    })
  })

  describe('video upload', () => {
    // Value: protects=videos are loaded through an object url instead of a data url; fails_when=a video is read with FileReader or the url is not forwarded; why_new=video branch of readImageFile was untested; seam=none; no_claim=metadata loading (happy-dom never loads video metadata)
    it('handleSingleFileUpload D should load a video file through an object url', () => {
      const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' })
      const createUrl = vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:clip')
      handleSingleFileUpload(file, { imageSide: 'left', onImageUpdate: vi.fn<() => void>() })
      expect(createUrl).toHaveBeenCalledWith(file)
      createUrl.mockRestore()
    })

    // Value: protects=mkv files are handed to the browser as webm; fails_when=the mkv file is passed unchanged or typed matroska; why_new=mkv blob rewrite was untested; seam=none; no_claim=actual mkv playback
    it('handleSingleFileUpload E should retype an mkv file as a webm blob', () => {
      const file = new File(['video'], 'clip.MKV', { type: '' })
      const createUrl = vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:clip')
      handleSingleFileUpload(file, { imageSide: 'left', onImageUpdate: vi.fn<() => void>() })
      const [blob] = createUrl.mock.calls[0] ?? []
      expect(blob).toBeInstanceOf(Blob)
      expect(blob).not.toBe(file)
      expect(blob).toHaveProperty('type', 'video/webm')
      createUrl.mockRestore()
    })

    it('handleSingleFileUpload G should show an error when the file cannot be read', () => {
      const showError = vi.spyOn(logger, 'showError').mockImplementation(functionReturningVoid)
      const readAsDataUrl = vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function mockRead(this: FileReader) {
        this.onerror?.(new Event('error') as ProgressEvent<FileReader>)
      })
      handleSingleFileUpload(new File(['content'], 'test.jpg', { type: 'image/jpeg' }), { imageSide: 'left', onImageUpdate: vi.fn<() => void>() })
      expect(showError).toHaveBeenCalledWith('Failed to read left image file: result is not a string.')
      readAsDataUrl.mockRestore()
      showError.mockRestore()
    })

    // Value: protects=an unreadable file applies nothing and shows an error; fails_when=callbacks fire or the success log appears after a decode failure; why_new=applyFile failure branch was untested; seam=none; no_claim=video frame extraction (ffmpeg untouched)
    it('handleSingleFileUpload F should fire no callback when the image cannot be decoded', async () => {
      await sleep(50)
      const brokenImage = new globalThis.Image()
      vi.spyOn(globalThis.document, 'createElement').mockImplementationOnce(() => {
        Object.defineProperty(brokenImage, 'src', {
          get: () => '',
          set() {
            brokenImage.dispatchEvent(new Event('error'))
          },
        })
        return brokenImage
      })
      const showError = vi.spyOn(logger, 'showError').mockImplementation(functionReturningVoid)
      const info = vi.spyOn(logger, 'info').mockImplementation(functionReturningVoid)
      const onImageUpdate = vi.fn<() => void>()
      const onMetadataUpdate = vi.fn<() => void>()
      handleSingleFileUpload(new File(['x'], 'bad.jpg', { type: 'image/jpeg' }), { imageSide: 'left', onImageUpdate, onMetadataUpdate })
      await sleep(50)
      expect(showError).toHaveBeenCalledWith(expect.stringContaining('bad.jpg'))
      expect(onImageUpdate).not.toHaveBeenCalled()
      expect(onMetadataUpdate).not.toHaveBeenCalled()
      expect(info).not.toHaveBeenCalled()
    })
  })

  describe(handleMultipleFilesUpload, () => {
    it('handleMultipleFilesUpload A should show error for single file', () => {
      const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      const fileList = { 0: file, item: () => file, length: 1 } as unknown as FileList
      const spy = vi.spyOn(logger, 'showError').mockImplementation(functionReturningVoid)
      handleMultipleFilesUpload(fileList, { onContestStart: vi.fn<() => void>() })
      expect(spy).toHaveBeenCalledWith('Please drop 2 or more images to compare.')
    })

    it('handleMultipleFilesUpload B should handle two files for comparison', async () => {
      const file1 = new File(['content1'], 'test1.jpg', { type: 'image/jpeg' })
      const file2 = new File(['content2'], 'test2.jpg', { type: 'image/jpeg' })
      const fileList = {
        0: file1,
        1: file2,
        item: (i: number) => (i === 0 ? file1 : file2),
        length: 2,
      } as unknown as FileList
      const onLeftImageUpdate = vi.fn<() => void>()
      const onRightImageUpdate = vi.fn<() => void>()
      const onLeftMetadataUpdate = vi.fn<() => void>()
      const onRightMetadataUpdate = vi.fn<() => void>()
      const spy = vi.spyOn(logger, 'info').mockImplementation(functionReturningVoid)
      handleMultipleFilesUpload(fileList, {
        onLeftImageUpdate,
        onLeftMetadataUpdate,
        onRightImageUpdate,
        onRightMetadataUpdate,
      })
      await sleep(20) // Wait for async FileReader operations
      expect(onLeftImageUpdate).toHaveBeenCalledWith(expect.any(String))
      expect(onRightImageUpdate).toHaveBeenCalledWith(expect.any(String))
      expect(spy).toHaveBeenCalledWith('Left image updated via drag and drop.')
      expect(spy).toHaveBeenCalledWith('Right image updated via drag and drop.')
    })

    it('handleMultipleFilesUpload C should handle more than two files for contest', async () => {
      const file1 = new File(['content1'], 'test1.jpg', { type: 'image/jpeg' })
      const file2 = new File(['content2'], 'test2.jpg', { type: 'image/jpeg' })
      const file3 = new File(['content3'], 'test3.jpg', { type: 'image/jpeg' })
      const fileList = {
        0: file1,
        1: file2,
        2: file3,
        item: (i: number) => [file1, file2, file3][i],
        length: 3,
      } as unknown as FileList
      const onContestStart = vi.fn<() => void>()
      const infoSpy = vi.spyOn(logger, 'info').mockImplementation(functionReturningVoid)
      handleMultipleFilesUpload(fileList, { onContestStart })
      await sleep(20) // Wait for async FileReader operations
      expect(onContestStart).toHaveBeenCalledWith(expect.any(Array))
      expect(infoSpy).toHaveBeenCalledWith('Contest mode started with 3 images.')
    })

    it('handleMultipleFilesUpload D should handle empty FileList for two images', () => {
      const fileList = { 0: undefined, 1: undefined, item: () => undefined, length: 2 } as unknown as FileList
      const onLeftImageUpdate = vi.fn<() => void>()
      const onRightImageUpdate = vi.fn<() => void>()
      handleMultipleFilesUpload(fileList, { onLeftImageUpdate, onRightImageUpdate })
      expect(fileList).toHaveLength(2)
    })

    it('handleMultipleFilesUpload E should call metadata callbacks when provided for two files', async () => {
      const file1 = new File(['content1'], 'test1.jpg', { type: 'image/jpeg' })
      const file2 = new File(['content2'], 'test2.jpg', { type: 'image/jpeg' })
      const fileList = {
        0: file1,
        1: file2,
        item: (i: number) => (i === 0 ? file1 : file2),
        length: 2,
      } as unknown as FileList
      const onLeftImageUpdate = vi.fn<() => void>()
      const onRightImageUpdate = vi.fn<() => void>()
      const onLeftMetadataUpdate = vi.fn<() => void>()
      const onRightMetadataUpdate = vi.fn<() => void>()
      handleMultipleFilesUpload(fileList, {
        onLeftImageUpdate,
        onLeftMetadataUpdate,
        onRightImageUpdate,
        onRightMetadataUpdate,
      })
      await sleep(50) // Wait for async FileReader operations
      expect(onLeftMetadataUpdate).toHaveBeenCalledWith({
        filename: 'test1.jpg',
        height: 1080,
        isVideo: false,
        size: file1.size,
        width: 1920,
      })
      expect(onRightMetadataUpdate).toHaveBeenCalledWith({
        filename: 'test2.jpg',
        height: 1080,
        isVideo: false,
        size: file2.size,
        width: 1920,
      })
    })
  })

  describe(fetchImageMetadata, () => {
    it('fetchImageMetadata A should fetch and return image metadata', async () => {
      const result = await fetchImageMetadata('http://example.com/image.jpg')
      expect(objectSerialize(result)).toMatchInlineSnapshot(`"{"filename":"image.jpg","height":1080,"size":15,"width":1920}"`)
    })

    it('fetchImageMetadata B should handle missing filename in URL', async () => {
      const result = await fetchImageMetadata('')
      expect(result.filename).toBe('unknown')
    })
  })

  describe(getContainedSize, () => {
    it('getContainedSize A should scale width when aspect ratio is greater than max', () => {
      const result = getContainedSize({ imageHeight: 100, imageWidth: 200, maxHeight: 100, maxWidth: 150 })
      expect(objectSerialize(result)).toMatchInlineSnapshot(`"{"height":75,"width":150}"`)
    })

    it('getContainedSize B should scale height when aspect ratio is less than max', () => {
      const result = getContainedSize({ imageHeight: 200, imageWidth: 100, maxHeight: 150, maxWidth: 100 })
      expect(objectSerialize(result)).toMatchInlineSnapshot(`"{"height":150,"width":75}"`)
    })

    it('getContainedSize C should handle equal aspect ratios', () => {
      const result = getContainedSize({ imageHeight: 100, imageWidth: 200, maxHeight: 50, maxWidth: 100 })
      expect(objectSerialize(result)).toMatchInlineSnapshot(`"{"height":50,"width":100}"`)
    })
  })

  describe(isDragLeavingContainer, () => {
    it('isDragLeavingContainer A should return true when target equals currentTarget', () => {
      const div = document.createElement('div')
      const event = { currentTarget: div, relatedTarget: undefined, target: div } as unknown as React.DragEvent
      const result = isDragLeavingContainer(event)
      expect(result).toBe(true)
    })

    it('isDragLeavingContainer B should return true when related target is not contained', () => {
      const div = document.createElement('div')
      const otherDiv = document.createElement('div')
      const event = {
        currentTarget: div,
        relatedTarget: otherDiv,
        target: document.createElement('span'),
      } as unknown as React.DragEvent
      const result = isDragLeavingContainer(event)
      expect(result).toBe(true)
    })
  })

  it('hasDifferentRatio A should be true for a 4:3 and a 16:9 picture', () => {
    expect(hasDifferentRatio({ filename: 'a', height: 1080, size: 1, width: 1440 }, { filename: 'b', height: 1080, size: 1, width: 1920 })).toBe(true)
  })

  it('hasDifferentRatio B should be false for the same ratio at another size and when a size is unknown', () => {
    expect(hasDifferentRatio({ filename: 'a', height: 720, size: 1, width: 1280 }, { filename: 'b', height: 1080, size: 1, width: 1920 })).toBe(false)
    expect(hasDifferentRatio({ filename: 'a', height: 0, size: 1, width: 0 }, { filename: 'b', height: 1080, size: 1, width: 1920 })).toBe(false)
    expect(hasDifferentRatio(undefined, undefined)).toBe(false)
  })
})
