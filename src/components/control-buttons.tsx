import { RotateCcw, Upload } from 'lucide-react'
// oxlint-disable id-length
import { cn } from '../utils/cn.utils'
import type { ContestState } from '../utils/comparison.utils'
import { useMediaMode } from '../utils/media-mode.utils'
import { noOffsets, type VideoOffsets, type VideoSide } from '../utils/video.utils'
import { ShiftButtons } from './shift-buttons'
import { Button } from './ui/button'

// the row with every button is 1320px wide (shift buttons of both sides, the two upload buttons and the gaps), the window needs a little more than that
const uploadHiddenUntilWide = 'hidden min-[1400px]:block'

type ControlButtonsProps = {
  contestState: ContestState | undefined
  offsets?: VideoOffsets
  onLeftImageUpload: (e: { target: { files?: FileList | null } }) => void
  onReset: () => void
  onRightImageUpload: (e: { target: { files?: FileList | null } }) => void
  onShift?: (side: VideoSide, delta: number) => void
}

export function ControlButtons({ contestState, offsets = noOffsets, onLeftImageUpload, onReset, onRightImageUpload, onShift }: ControlButtonsProps) {
  const mediaName = useMediaMode()
  const isContestMode = contestState !== undefined && !contestState.isComplete
  const isContestComplete = contestState?.isComplete ?? false
  const showShift = mediaName === 'video' && onShift !== undefined && !isContestMode && !isContestComplete
  // with the shift buttons the row never wraps, it may be wider than the viewer and stays centered, the upload buttons give way when the window is too narrow, the drop still replaces a video
  const uploadClassName = cn(showShift && uploadHiddenUntilWide, (isContestMode || isContestComplete) && 'hidden')
  return (
    <div>
      <div className={cn('flex items-center justify-center gap-4', showShift ? 'relative left-1/2 w-max -translate-x-1/2' : 'flex-wrap')} data-testid="control-buttons">
        {showShift && <ShiftButtons offset={offsets.left} onShift={onShift} side="left" />}
        {/* v8 ignore start -- @preserve */}
        <div className={uploadClassName}>
          <label className="cursor-pointer" htmlFor="left-upload">
            <Button name="left-upload" onClick={() => document.querySelector<HTMLButtonElement>('#left-upload')?.click()}>
              <Upload />
              Change left {mediaName}
            </Button>
          </label>
          <input accept="image/*,video/*" className="hidden" data-testid="left-upload-input" id="left-upload" onChange={onLeftImageUpload} type="file" />
        </div>
        {/* v8 ignore stop -- @preserve */}

        <Button name="reset" onClick={onReset} variant="outline">
          <RotateCcw />
          {isContestMode || isContestComplete ? 'Exit contest' : 'Reset'}
        </Button>

        {/* v8 ignore start -- @preserve */}
        <div className={uploadClassName}>
          <label className="cursor-pointer" htmlFor="right-upload">
            <Button name="right-upload" onClick={() => document.querySelector<HTMLButtonElement>('#right-upload')?.click()}>
              <Upload />
              Change right {mediaName}
            </Button>
          </label>
          <input accept="image/*,video/*" className="hidden" data-testid="right-upload-input" id="right-upload" onChange={onRightImageUpload} type="file" />
        </div>
        {/* v8 ignore stop -- @preserve */}
        {showShift && <ShiftButtons offset={offsets.right} onShift={onShift} side="right" />}
      </div>
    </div>
  )
}
