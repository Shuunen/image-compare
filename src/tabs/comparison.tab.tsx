import { motion, stagger } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
// oxlint-disable id-length
import { Logger } from 'shuutils'
import { ContestHeader } from '../components/contest-header'
import { ControlButtons } from '../components/control-buttons'
import { ImageViewer } from '../components/image-viewer'
import { SliderControl } from '../components/slider-control'
import { VideoControl } from '../components/video-control'
import { useContestMode } from '../hooks/use-contest-mode'
import { useDragDrop } from '../hooks/use-drag-drop'
import { useFrameExtraction } from '../hooks/use-frame-extraction'
import { useImageState } from '../hooks/use-image-state'
import { usePanZoom } from '../hooks/use-pan-zoom'
import { useSlider } from '../hooks/use-slider'
import { useVideoSync } from '../hooks/use-video-sync'
import { createContestState, defaultSliderPosition, headerAndControlsHeight, minHeight, minWidth, padding, startContest, videoControlHeight } from '../utils/comparison.utils'
import { getContainedSize, hasDifferentRatio, type ImageMetadata } from '../utils/image.utils'
import { setMediaMode } from '../utils/media-mode.utils'

const tabStaggerDelay = 0.1

// the app is renamed and recolored when a video is loaded on either side
function useVideoMode(left: ImageMetadata | undefined, right: ImageMetadata | undefined): boolean {
  const hasVideo = Boolean(left?.isVideo || right?.isVideo || left?.frameSource || right?.frameSource)
  useEffect(() => {
    setMediaMode(hasVideo ? 'video' : 'image')
    return () => setMediaMode('image')
  }, [hasVideo])
  return hasVideo
}

// oxlint-disable-next-line max-lines-per-function
export function Comparison() {
  const imageContainerRef = useRef<HTMLDivElement>(null)
  const logger = useMemo(() => new Logger(), [])
  // pictures are shown at the same height by default, so a 4:3 and a 16:9 picture line up
  const [isAligned, setIsAligned] = useState(true)

  const { leftImage, leftImageMetadata, rightImage, rightImageMetadata, setLeftImage, setLeftImageMetadata, setRightImage, setRightImageMetadata } = useImageState()

  const hasVideo = useVideoMode(leftImageMetadata, rightImageMetadata)
  const reservedHeight = headerAndControlsHeight + (hasVideo ? videoControlHeight : 0)

  const {
    cursor,
    handleMouseDownOnImage,
    handleMouseMove: panMouseMove,
    handleMouseUpOrLeave: panMouseUpOrLeave,
    imageStyle,
    isPanning,
    setPan,
    setZoom,
    zoom,
  } = usePanZoom(imageContainerRef, { left: leftImageMetadata, right: rightImageMetadata }, reservedHeight)

  const isLeftVideo = leftImageMetadata?.isVideo ?? false
  const isRightVideo = rightImageMetadata?.isVideo ?? false
  const { autoSync, autoSyncStatus, canAutoSync, canPlay, currentTime, duration, isPlaying, leftVideoRef, offsets, resetShifts, rightVideoRef, seek, shift, togglePlay } = useVideoSync({ left: leftImageMetadata, right: rightImageMetadata })
  const { isLeftExtracting, isRightExtracting } = useFrameExtraction(currentTime, { metadata: leftImageMetadata, offset: offsets.left, onFrame: setLeftImage }, { metadata: rightImageMetadata, offset: offsets.right, onFrame: setRightImage })

  const { handleMouseDownOnHandle, handleMouseMove: sliderMouseMove, handleMouseUpOrLeave: sliderMouseUpOrLeave, setSliderPosition, sliderPosition } = useSlider(imageContainerRef)

  const { contestState, handleSelectWinner, setContestState } = useContestMode({
    onLeftImageUpdate: setLeftImage,
    onLeftMetadataUpdate: setLeftImageMetadata,
    onRightImageUpdate: setRightImage,
    onRightMetadataUpdate: setRightImageMetadata,
  })

  /* v8 ignore start */
  const { handleDragEnter, handleDragLeave, handleDragOver, handleDrop, handleLeftImageUpload, handleRightImageUpload, isDraggingLeft, isDraggingOver, nbDraggedFiles } = useDragDrop({
    onContestStart: images => {
      const state = createContestState(images)
      setContestState(startContest(state))
    },
    onLeftImageUpdate: setLeftImage,
    onLeftMetadataUpdate: setLeftImageMetadata,
    onRightImageUpdate: setRightImage,
    onRightMetadataUpdate: setRightImageMetadata,
  })

  const handleReset = () => {
    logger.info('handleReset : resetting zoom, pan, video shifts and contest state.')
    resetShifts()
    setSliderPosition([defaultSliderPosition])
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setContestState(undefined)
  }

  const handleMouseMove = (event: React.MouseEvent) => {
    panMouseMove(event)
    sliderMouseMove(event, isPanning)
  }

  const handleMouseUpOrLeave = () => {
    panMouseUpOrLeave()
    sliderMouseUpOrLeave()
  }

  const handleSelectWinnerWrapper = (winnerId: number) => {
    logger.info(`handleSelectWinnerWrapper : user selected image with ID ${winnerId} as winner.`)
    handleSelectWinner(winnerId)
  }

  // Calculate dynamic width and height based on image dimensions with object-contain behavior
  const { containerWidth, containerHeight } = useMemo(() => {
    const metadata = leftImageMetadata || rightImageMetadata
    if (!metadata?.width || !metadata?.height) return { containerHeight: 'auto', containerWidth: '100%' }
    const maxWidth = window.innerWidth - padding
    const maxHeight = window.innerHeight - reservedHeight
    const containedSize = getContainedSize({
      imageHeight: metadata.height,
      imageWidth: metadata.width,
      maxHeight,
      maxWidth,
    })
    const zoomedWidth = Math.round(containedSize.width * zoom)
    const zoomedHeight = Math.round(containedSize.height * zoom)
    return {
      containerHeight: Math.max(Math.min(zoomedHeight, maxHeight), minHeight),
      containerWidth: Math.max(Math.min(zoomedWidth, maxWidth), minWidth),
    }
  }, [leftImageMetadata, rightImageMetadata, reservedHeight, zoom])
  /* v8 ignore stop */

  return (
    <div className="flex h-[calc(100vh-56px)] grow flex-col items-center justify-center overflow-hidden bg-accent p-6" data-testid="comparison-tab">
      <motion.div
        animate={{ opacity: 1, width: containerWidth, y: 0 }}
        className="flex flex-col"
        initial={{ opacity: 0, y: 20 }}
        transition={{ delayChildren: stagger(tabStaggerDelay), duration: 0.5, width: { duration: 0.3, ease: 'easeInOut' } }}
      >
        <motion.div animate={{ opacity: 1, y: 0 }} initial={{ opacity: 0, y: -10 }} transition={{ delay: 0.1, duration: 0.4 }}>
          <ContestHeader contestState={contestState} leftImageMetadata={leftImageMetadata} rightImageMetadata={rightImageMetadata} />
        </motion.div>
        <motion.div animate={{ opacity: 1, scale: 1 }} initial={{ opacity: 0, scale: 0.95 }} transition={{ delay: 0.2, duration: 0.4 }}>
          <ImageViewer
            containerHeight={containerHeight}
            contestState={contestState}
            cursor={cursor}
            imageContainerRef={imageContainerRef}
            imageStyle={imageStyle}
            isAligned={isAligned}
            isDraggingLeft={isDraggingLeft}
            isDraggingOver={isDraggingOver}
            isLeftExtracting={isLeftExtracting}
            isLeftVideo={isLeftVideo}
            isRightExtracting={isRightExtracting}
            isRightVideo={isRightVideo}
            leftImage={leftImage}
            leftVideoRef={leftVideoRef}
            nbDraggedFiles={nbDraggedFiles}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onMouseDownOnHandle={handleMouseDownOnHandle}
            onMouseDownOnImage={handleMouseDownOnImage}
            onMouseLeave={handleMouseUpOrLeave}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUpOrLeave}
            onSelectWinner={handleSelectWinnerWrapper}
            reservedHeight={reservedHeight}
            rightImage={rightImage}
            rightVideoRef={rightVideoRef}
            sliderPosition={sliderPosition}
            zoom={zoom}
          />
        </motion.div>
        <motion.div animate={{ opacity: 1, y: 0 }} initial={{ opacity: 0, y: 10 }} transition={{ delay: 0.3, duration: 0.4 }}>
          <SliderControl isAligned={isAligned} onToggleAlign={() => setIsAligned(value => !value)} showAlign={hasDifferentRatio(leftImageMetadata, rightImageMetadata)} onValueChange={setSliderPosition} value={sliderPosition} />
        </motion.div>
        {hasVideo && (
          <VideoControl autoSyncStatus={autoSyncStatus} canAutoSync={canAutoSync} canPlay={canPlay} currentTime={currentTime} duration={duration} isPlaying={isPlaying} onAutoSync={autoSync} onSeek={seek} onTogglePlay={togglePlay} />
        )}
        <motion.div animate={{ opacity: 1, y: 0 }} initial={{ opacity: 0, y: 10 }} transition={{ delay: 0.4, duration: 0.4 }}>
          <ControlButtons contestState={contestState} offsets={offsets} onLeftImageUpload={handleLeftImageUpload} onReset={handleReset} onRightImageUpload={handleRightImageUpload} onShift={shift} />
        </motion.div>
      </motion.div>
    </div>
  )
}
