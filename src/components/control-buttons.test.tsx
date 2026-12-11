import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ContestState } from '../utils/comparison.utils'
import { setMediaMode } from '../utils/media-mode.utils'
import { ControlButtons } from './control-buttons'

describe('control-buttons', () => {
  const mockLeftUpload = vi.fn<() => void>()
  const mockRightUpload = vi.fn<() => void>()
  const mockReset = vi.fn<() => void>()

  it('ControlButtons A should render all buttons in normal mode', () => {
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(3)
  })

  it('ControlButtons B should call reset handler when reset button is clicked', () => {
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const resetButton = screen.getByText('Reset')
    fireEvent.click(resetButton)
    expect(mockReset).toHaveBeenCalledOnce()
  })

  it('ControlButtons C should display Reset text in normal mode', () => {
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const resetText = screen.getByText('Reset')
    expect(resetText).toBeInstanceOf(HTMLElement)
  })

  it('ControlButtons D should hide upload buttons in contest mode', () => {
    const contestState: ContestState = {
      activeImages: [],
      allImages: [],
      currentMatch: {
        leftImage: { eliminated: false, filename: 'test.jpg', id: 0, url: 'url' },
        matchNumber: 1,
        rightImage: { eliminated: false, filename: 'test2.jpg', id: 1, url: 'url2' },
      },
      isComplete: false,
      matchesCompletedInRound: 0,
      matchesInRound: 1,
      round: 1,
      winner: undefined,
    }
    const { container } = render(<ControlButtons contestState={contestState} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const hiddenDivs = container.querySelectorAll('.hidden')
    expect(hiddenDivs.length).toBeGreaterThan(0)
  })

  it('ControlButtons E should display Exit Contest text in contest mode', () => {
    const contestState: ContestState = {
      activeImages: [],
      allImages: [],
      currentMatch: {
        leftImage: { eliminated: false, filename: 'test.jpg', id: 0, url: 'url' },
        matchNumber: 1,
        rightImage: { eliminated: false, filename: 'test2.jpg', id: 1, url: 'url2' },
      },
      isComplete: false,
      matchesCompletedInRound: 0,
      matchesInRound: 1,
      round: 1,
      winner: undefined,
    }
    render(<ControlButtons contestState={contestState} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const exitText = screen.getByText('Exit contest')
    expect(exitText).toBeInstanceOf(HTMLElement)
  })

  it('ControlButtons F should hide upload buttons when contest is complete', () => {
    const contestState: ContestState = {
      activeImages: [],
      allImages: [],
      currentMatch: undefined,
      isComplete: true,
      matchesCompletedInRound: 1,
      matchesInRound: 1,
      round: 1,
      winner: { eliminated: false, filename: 'winner.jpg', id: 0, url: 'url' },
    }
    const { container } = render(<ControlButtons contestState={contestState} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const hiddenDivs = container.querySelectorAll('.hidden')
    expect(hiddenDivs.length).toBeGreaterThan(0)
  })

  it('ControlButtons G should trigger file input when left upload button is clicked', () => {
    const { container } = render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const leftButton = screen.getByText('Change left image')
    fireEvent.click(leftButton)
    const fileInput = container.querySelector('#left-upload')
    expect(fileInput).toBeInstanceOf(HTMLElement)
  })

  it('ControlButtons H should trigger file input when right upload button is clicked', () => {
    const { container } = render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const rightButton = screen.getByText('Change right image')
    fireEvent.click(rightButton)
    const fileInput = container.querySelector('#right-upload')
    expect(fileInput).toBeInstanceOf(HTMLElement)
  })

  it('ControlButtons I should call onLeftImageUpload when left file input changes', () => {
    const { container } = render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const fileInput = container.querySelector('#left-upload')
    if (fileInput) {
      const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      fireEvent.change(fileInput, { target: { files: [file] } })
      expect(mockLeftUpload).toHaveBeenCalledWith(expect.any(Object))
    }
  })

  it('ControlButtons J should call onRightImageUpload when right file input changes', () => {
    const { container } = render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    const fileInput = container.querySelector('#right-upload')
    if (fileInput) {
      const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' })
      fireEvent.change(fileInput, { target: { files: [file] } })
      expect(mockRightUpload).toHaveBeenCalledWith(expect.any(Object))
    }
  })

  it('ControlButtons Z should show the shift buttons only in video mode and report the delta', () => {
    const onShift = vi.fn<(side: string, delta: number) => void>()
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} onShift={onShift} />)
    expect(screen.queryByTestId('shift-left')).toBeNull()
    act(() => setMediaMode('video'))
    fireEvent.click(screen.getByTestId('shift-right-+1s'))
    expect(onShift).toHaveBeenCalledWith('right', 1)
    expect(screen.getAllByTestId(/^shift-(?<side>left|right)-/u)).toHaveLength(12)
    act(() => setMediaMode('image'))
  })

  it('ControlButtons AA should show how far each video is shifted', () => {
    const onShift = vi.fn<(side: string, delta: number) => void>()
    render(<ControlButtons contestState={undefined} offsets={{ left: -1.5, right: 2 + 5 / 24 }} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} onShift={onShift} />)
    act(() => setMediaMode('video'))
    expect(screen.getByTestId('shift-status-left')).toHaveTextContent('-1s 12f')
    expect(screen.getByTestId('shift-status-right')).toHaveTextContent('+2s 5f')
    act(() => setMediaMode('image'))
  })

  it('ControlButtons AB should show no shift by default', () => {
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} onShift={vi.fn<() => void>()} />)
    act(() => setMediaMode('video'))
    expect(screen.getByTestId('shift-status-left')).toHaveTextContent('0s 0f')
    act(() => setMediaMode('image'))
  })

  it('ControlButtons AC should keep the video row on one line and let the upload buttons give way when the window is narrow', () => {
    act(() => setMediaMode('video'))
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} onShift={vi.fn<() => void>()} />)
    const uploads = screen.getByTestId('left-upload-input').parentElement
    expect(uploads).toHaveClass('hidden', 'min-[1400px]:block')
    expect(screen.getByTestId('control-buttons')).not.toHaveClass('flex-wrap')
    act(() => setMediaMode('image'))
  })

  it('ControlButtons AD should always show the upload buttons without shift buttons', () => {
    render(<ControlButtons contestState={undefined} onLeftImageUpload={mockLeftUpload} onReset={mockReset} onRightImageUpload={mockRightUpload} />)
    expect(screen.getByTestId('left-upload-input').parentElement).not.toHaveClass('hidden')
  })
})
