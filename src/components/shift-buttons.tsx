import { cn } from '../utils/cn.utils'
import { formatVideoShift, frameDuration, type VideoSide } from '../utils/video.utils'
import { Button } from './ui/button'

const shiftSteps = [
  { delta: -10, label: '-10s' },
  { delta: -1, label: '-1s' },
  { delta: -frameDuration, label: '-1f' },
  { delta: frameDuration, label: '+1f' },
  { delta: 1, label: '+1s' },
  { delta: 10, label: '+10s' },
] as const

// moves one video alone, the shift is kept so both stay in sync wherever the user seeks, its total is shown on the outer edge
export function ShiftButtons({ offset, onShift, side }: { offset: number; onShift: (side: VideoSide, delta: number) => void; side: VideoSide }) {
  return (
    <div className="flex items-center gap-1" data-testid={`shift-${side}`}>
      <span className={cn('min-w-16 text-center text-sm whitespace-nowrap text-accent-foreground tabular-nums', side === 'right' && 'order-last')} data-testid={`shift-status-${side}`} title={`Total shift of the ${side} video`}>
        {formatVideoShift(offset)}
      </span>
      {shiftSteps.map(({ delta, label }) => (
        <Button className="px-2 text-xs" data-testid={`shift-${side}-${label}`} key={label} name={`shift-${side}-${label}`} onClick={() => onShift(side, delta)} title={`Move the ${side} video by ${label}`} variant="secondary">
          {label}
        </Button>
      ))}
    </div>
  )
}
