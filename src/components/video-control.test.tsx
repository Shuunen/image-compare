import { fireEvent, render, screen } from '@testing-library/react'
import { VideoControl } from './video-control'

describe('video-control', () => {
  const props = {
    autoSyncStatus: 'idle' as const,
    canAutoSync: true,
    canPlay: true,
    currentTime: 65,
    duration: 125,
    isPlaying: false,
    onAutoSync: vi.fn<() => void>(),
    onSeek: vi.fn<(time: number) => void>(),
    onTogglePlay: vi.fn<() => void>(),
  }

  it('VideoControl A should display the formatted time', () => {
    render(<VideoControl {...props} />)
    expect(screen.getByTestId('video-time')).toHaveTextContent('1:05 / 2:05')
  })

  it('VideoControl B should toggle play on button click', () => {
    render(<VideoControl {...props} />)
    fireEvent.click(screen.getByTestId('video-play-pause'))
    expect(props.onTogglePlay).toHaveBeenCalledOnce()
  })

  it('VideoControl D should hide the play button when playback is not possible', () => {
    render(<VideoControl {...props} canPlay={false} />)
    expect(screen.queryByTestId('video-play-pause')).toBeNull()
  })

  it('VideoControl C should seek when the slider moves', () => {
    render(<VideoControl {...props} />)
    fireEvent.change(screen.getByTestId('video-seek'), { target: { value: '30' } })
    expect(props.onSeek).toHaveBeenCalledWith(30)
  })

  it('VideoControl E should show the pause button while playing', () => {
    render(<VideoControl {...props} isPlaying />)
    expect(screen.getByTestId('video-play-pause')).toHaveTextContent('Pause')
  })

  it('VideoControl F should show the play button while paused', () => {
    render(<VideoControl {...props} />)
    expect(screen.getByTestId('video-play-pause')).toHaveTextContent('Play')
  })

  it('VideoControl G should run the auto sync from the button next to the time', () => {
    render(<VideoControl {...props} />)
    fireEvent.click(screen.getByTestId('video-auto-sync'))
    expect(props.onAutoSync).toHaveBeenCalledOnce()
    expect(screen.getByTestId('video-control').lastElementChild).toBe(screen.getByTestId('video-auto-sync'))
  })

  it('VideoControl H should hide the auto sync button when both videos are not loaded', () => {
    render(<VideoControl {...props} canAutoSync={false} />)
    expect(screen.queryByTestId('video-auto-sync')).toBeNull()
  })

  it('VideoControl I should disable the auto sync button while syncing', () => {
    render(<VideoControl {...props} autoSyncStatus="syncing" />)
    expect(screen.getByTestId('video-auto-sync')).toBeDisabled()
    expect(screen.getByTestId('video-auto-sync')).toHaveTextContent('Syncing…')
  })

  it('VideoControl J should tell the user when no frame matched', () => {
    render(<VideoControl {...props} autoSyncStatus="not-found" />)
    expect(screen.getByTestId('video-auto-sync')).toHaveTextContent('No match')
    expect(screen.getByTestId('video-auto-sync')).toBeEnabled()
  })
})
