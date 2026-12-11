import { motion } from 'framer-motion'
import type { MouseEvent, MouseEventHandler, RefCallback, RefObject } from 'react'
// oxlint-disable id-length, no-magic-numbers
import { cn } from '../utils/cn.utils'
import type { ContestState, CursorType, ImageStyle } from '../utils/comparison.utils'
import { useMediaMode } from '../utils/media-mode.utils'
import { FrameLoader } from './frame-loader'
import { Media } from './media'
import { Button } from './ui/button'

type ImageViewerProps = {
  containerHeight: number | string
  contestState: ContestState | undefined
  cursor: CursorType
  imageContainerRef: RefObject<HTMLDivElement | null>
  imageStyle: ImageStyle
  isAligned: boolean
  isDraggingLeft: boolean
  isDraggingOver: boolean
  isLeftExtracting: boolean
  isLeftVideo: boolean
  isRightExtracting: boolean
  isRightVideo: boolean
  leftImage: string
  leftVideoRef: RefCallback<HTMLVideoElement>
  nbDraggedFiles: number
  onDragEnter: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  onMouseDownOnHandle: (e: MouseEvent) => void
  onMouseDownOnImage: MouseEventHandler<HTMLDivElement>
  onMouseLeave: () => void
  onMouseMove: (e: MouseEvent) => void
  onMouseUp: () => void
  onSelectWinner: (winnerId: number) => void
  reservedHeight: number
  rightImage: string
  rightVideoRef: RefCallback<HTMLVideoElement>
  sliderPosition: number[]
  zoom: number
}

function DragOverlay({ isDraggingLeft, isDraggingOver, nbDraggedFiles }: { isDraggingLeft: boolean; isDraggingOver: boolean; nbDraggedFiles: number }) {
  const mediaName = useMediaMode()
  return (
    <motion.div
      animate={{ opacity: isDraggingOver ? 1 : 0 }}
      className={cn(
        'pointer-events-none absolute inset-1 z-50 flex items-center justify-center rounded-2xl border-5 border-dashed',
        nbDraggedFiles >= 3 && 'border-chart-3 bg-chart-3/40',
        nbDraggedFiles < 3 && 'border-primary bg-primary/40',
      )}
      data-testid="drag-overlay"
      initial={{ opacity: 0 }}
      style={{ display: isDraggingOver ? 'flex' : 'none' }}
      transition={{ duration: 0.2 }}
    >
      {nbDraggedFiles === 1 && (
        <motion.div animate={{ scale: isDraggingOver ? 1 : 0.9 }} className="flex w-full justify-around" initial={{ scale: 0.9 }} transition={{ duration: 0.2 }}>
          <motion.div
            animate={{ scale: isDraggingLeft ? 1.2 : 1 }}
            className={cn('rounded-lg bg-background/80 px-6 py-3 text-lg font-semibold text-foreground', isDraggingLeft && 'bg-secondary/90')}
            initial={{ scale: 0.9 }}
            transition={{ duration: 0.2 }}
          >
            Change left {mediaName}
          </motion.div>
          <motion.div
            animate={{ scale: isDraggingLeft ? 1 : 1.2 }}
            className={cn('rounded-lg bg-background/80 px-6 py-3 text-lg font-semibold text-foreground', !isDraggingLeft && 'bg-secondary/90')}
            initial={{ scale: 0.9 }}
            transition={{ duration: 0.3 }}
          >
            Change right {mediaName}
          </motion.div>
        </motion.div>
      )}
      {nbDraggedFiles === 2 && (
        <motion.div animate={{ scale: isDraggingOver ? 1 : 0.9 }} className="rounded-lg bg-background/80 px-6 py-3 text-lg font-semibold text-foreground" initial={{ scale: 0.9 }} transition={{ duration: 0.2 }}>
          Drop these 2 {mediaName}s to compare them
        </motion.div>
      )}
      {nbDraggedFiles >= 3 && (
        <motion.div animate={{ scale: isDraggingOver ? 1 : 0.9 }} className="rounded-lg bg-background/80 px-6 py-3 text-lg font-semibold text-foreground" initial={{ scale: 0.9 }} transition={{ duration: 0.2 }}>
          Drop these {nbDraggedFiles} {mediaName}s to start a contest
        </motion.div>
      )}
    </motion.div>
  )
}

// oxlint-disable-next-line max-lines-per-function, react/no-multi-comp
export function ImageViewer({
  containerHeight,
  contestState,
  cursor,
  imageContainerRef,
  imageStyle,
  isAligned,
  isDraggingLeft,
  isDraggingOver,
  isLeftExtracting,
  isLeftVideo,
  isRightExtracting,
  isRightVideo,
  leftImage,
  leftVideoRef,
  nbDraggedFiles,
  onDragEnter,
  onDragLeave,
  onDragOver,
  onDrop,
  onMouseDownOnHandle,
  onMouseDownOnImage,
  onMouseLeave,
  onMouseMove,
  onMouseUp,
  onSelectWinner,
  reservedHeight,
  rightImage,
  rightVideoRef,
  sliderPosition,
  zoom,
}: ImageViewerProps) {
  const isContestMode = contestState !== undefined && !contestState.isComplete
  return (
    <motion.div
      animate={{ height: containerHeight }}
      className="relative mb-8 overflow-hidden rounded-xl"
      data-testid="image-viewer"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onMouseDown={onMouseDownOnImage}
      onMouseLeave={onMouseLeave}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      ref={imageContainerRef}
      style={{ cursor, maxHeight: `calc(100vh - ${reservedHeight}px)` }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
    >
      {/* v8 ignore start -- @preserve */}
      <DragOverlay isDraggingLeft={isDraggingLeft} isDraggingOver={isDraggingOver} nbDraggedFiles={nbDraggedFiles} />
      {/* v8 ignore stop -- @preserve */}

      <motion.div animate={{ opacity: 1 }} className={cn('pointer-events-none absolute inset-0 select-none', isAligned && 'flex items-center justify-center')} initial={{ opacity: 0 }} transition={{ duration: 0.3 }}>
        <Media alt="right" imageStyle={imageStyle} isAligned={isAligned} isVideo={isRightVideo} src={rightImage} videoRef={rightVideoRef} />
      </motion.div>

      <motion.div
        animate={{ opacity: 1 }}
        className={cn('pointer-events-none absolute inset-0 select-none', isAligned && 'flex items-center justify-center')}
        initial={{ opacity: 0 }}
        style={{
          clipPath: `inset(0 ${100 - /* v8 ignore start */ (sliderPosition[0] ?? 0) /* v8 ignore stop */}% 0 0)`,
        }}
        transition={{ damping: 30, opacity: { duration: 0.3 }, stiffness: 300, type: 'spring' }}
      >
        <Media alt="left" imageStyle={imageStyle} isAligned={isAligned} isVideo={isLeftVideo} src={leftImage} videoRef={leftVideoRef} />
      </motion.div>

      <motion.div
        animate={{ opacity: 1 }}
        className={cn('absolute top-0 bottom-0 w-1 cursor-ew-resize bg-primary mix-blend-difference shadow-lg transition-colors', isDraggingOver && 'pointer-events-none')}
        initial={{ opacity: 0 }}
        onMouseDown={onMouseDownOnHandle}
        data-testid="slider-bar"
        style={{ left: `${sliderPosition[0]}%` }}
        transition={{ duration: 0.2 }}
      >
        <motion.div
          className="absolute top-1/2 left-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full bg-primary shadow-xl active:cursor-grabbing"
          data-testid="slider-handle"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
        >
          <div className="flex gap-1">
            <div className="h-6 w-1 rounded bg-primary-foreground" />
            <div className="h-6 w-1 rounded bg-primary-foreground" />
          </div>
        </motion.div>
      </motion.div>
      {isLeftExtracting && <FrameLoader side="left" style={{ left: 0, width: `${sliderPosition[0]}%` }} />}
      {isRightExtracting && <FrameLoader side="right" style={{ left: `${sliderPosition[0]}%`, right: 0 }} />}
      <motion.div
        animate={{ opacity: 1, scale: 1 }}
        className={cn('pointer-events-none absolute right-2 bottom-2 rounded bg-accent/50 px-2 py-1 text-xs text-accent-foreground')}
        initial={{ opacity: 0, scale: 0.8 }}
        transition={{ delay: 0.2, duration: 0.3 }}
      >
        Zoom: {Math.round(zoom * 100)}%
      </motion.div>
      {/* v8 ignore start -- @preserve */}
      {isContestMode && (
        <>
          <motion.div animate={{ opacity: 1, y: 0 }} className={cn('absolute bottom-2 left-2', isDraggingOver && 'pointer-events-none')} initial={{ opacity: 0, y: 20 }} transition={{ duration: 0.3 }}>
            <Button name="choose-left" onClick={() => onSelectWinner(contestState?.currentMatch?.leftImage.id ?? 0)} variant="secondary">
              Choose left image
            </Button>
          </motion.div>
          <motion.div animate={{ opacity: 1, y: 0 }} className={cn('absolute right-2 bottom-2', isDraggingOver && 'pointer-events-none')} initial={{ opacity: 0, y: 20 }} transition={{ duration: 0.3 }}>
            <Button name="choose-right" onClick={() => onSelectWinner(contestState?.currentMatch?.rightImage.id ?? 0)} variant="secondary">
              Choose right image
            </Button>
          </motion.div>
        </>
      )}
      {/* v8 ignore stop -- @preserve */}
    </motion.div>
  )
}
