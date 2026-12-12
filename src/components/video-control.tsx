import { Pause, Play, RefreshCw } from 'lucide-react'
import { useMemo } from 'react'
import type { AutoSyncStatus } from '../hooks/use-auto-sync'
import { formatVideoTime } from '../utils/video.utils'
import { Button } from './ui/button'
import { Slider } from './ui/slider'

type VideoControlProps = {
  autoSyncStatus: AutoSyncStatus
  canAutoSync: boolean
  canPlay: boolean
  currentTime: number
  duration: number
  isPlaying: boolean
  onAutoSync: () => Promise<void> | void
  onSeek: (time: number) => void
  onTogglePlay: () => Promise<void> | void
}

const autoSyncLabels: Record<AutoSyncStatus, string> = { idle: 'Auto-sync', 'not-found': 'No match', synced: 'Synced', syncing: 'Syncing…' }

export function VideoControl({ autoSyncStatus, canAutoSync, canPlay, currentTime, duration, isPlaying, onAutoSync, onSeek, onTogglePlay }: VideoControlProps) {
  const value = useMemo(() => [currentTime], [currentTime])
  return (
    <div className="mb-8 flex items-center gap-4 px-2" data-testid="video-control">
      {canPlay && (
        <Button data-testid="video-play-pause" name="play-pause" onClick={onTogglePlay} variant="secondary">
          {isPlaying ? <Pause /> : <Play />}
          {isPlaying ? 'Pause' : 'Play'}
        </Button>
      )}
      <Slider className="w-full" max={duration} onValueChange={([time]) => onSeek(time)} step={0.01} testId="video-seek" value={value} />
      <span className="text-sm whitespace-nowrap text-accent-foreground tabular-nums" data-testid="video-time">
        {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
      </span>
      {canAutoSync && (
        <Button data-testid="video-auto-sync" disabled={autoSyncStatus === 'syncing'} name="auto-sync" onClick={onAutoSync} title="Line up the two videos on the frame shown at the current time" variant="secondary">
          <RefreshCw className={autoSyncStatus === 'syncing' ? 'animate-spin' : undefined} />
          {autoSyncLabels[autoSyncStatus]}
        </Button>
      )}
    </div>
  )
}
