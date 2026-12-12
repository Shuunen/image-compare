import { AlignVerticalJustifyCenter } from 'lucide-react'
import { cn } from '../utils/cn.utils'
import { Button } from './ui/button'
import { Slider } from './ui/slider'

type SliderControlProps = {
  isAligned: boolean
  /** false when both pictures have the same ratio, aligning them would change nothing */
  showAlign: boolean
  onToggleAlign: () => void
  onValueChange: (value: number[]) => void
  value: number[]
}

export function SliderControl({ isAligned, onToggleAlign, showAlign, onValueChange, value }: SliderControlProps) {
  return (
    <div className={cn('mb-8 flex items-center gap-4 px-2')} style={{ '--chart-2': 'var(--color-secondary)' } as React.CSSProperties}>
      <Slider className="w-full" max={100} onValueChange={onValueChange} step={1} value={value} />
      {showAlign && (
        <Button aria-pressed={isAligned} data-testid="align-toggle" name="align" onClick={onToggleAlign} title="Show both pictures at the same height, so a 4:3 and a 16:9 picture line up" variant={isAligned ? 'secondary' : 'outline'}>
          <AlignVerticalJustifyCenter />
          {isAligned ? 'Aligned' : 'Align'}
        </Button>
      )}
    </div>
  )
}
