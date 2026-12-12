import { fireEvent, render, screen } from '@testing-library/react'
import { SliderControl } from './slider-control'

describe('slider-control', () => {
  it('SliderControl A should show Aligned and call the toggle when clicked', () => {
    const onToggleAlign = vi.fn<() => void>()
    render(<SliderControl isAligned showAlign onToggleAlign={onToggleAlign} onValueChange={vi.fn<() => void>()} value={[50]} />)
    const toggle = screen.getByTestId('align-toggle')
    expect(toggle).toHaveTextContent('Aligned')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toggle)
    expect(onToggleAlign).toHaveBeenCalledOnce()
  })

  it('SliderControl B should show Align when the pictures keep their own height', () => {
    render(<SliderControl isAligned={false} showAlign onToggleAlign={vi.fn<() => void>()} onValueChange={vi.fn<() => void>()} value={[50]} />)
    const toggle = screen.getByTestId('align-toggle')
    expect(toggle).toHaveTextContent('Align')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })

  it('SliderControl C should hide the Align button when both pictures have the same ratio', () => {
    render(<SliderControl isAligned onToggleAlign={vi.fn<() => void>()} onValueChange={vi.fn<() => void>()} showAlign={false} value={[50]} />)
    expect(screen.queryByTestId('align-toggle')).toBeNull()
  })
})
