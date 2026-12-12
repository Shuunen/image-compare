import type { RefCallback } from 'react'
import type { ImageStyle } from '../utils/comparison.utils'

type MediaProps = {
  alt: string
  imageStyle: ImageStyle
  /** true to show the media at the height of the viewer, whatever its ratio, so pictures of different ratios line up */
  isAligned: boolean
  isVideo: boolean
  src: string
  videoRef: RefCallback<HTMLVideoElement>
}

export function Media({ alt, imageStyle, isAligned, isVideo, src, videoRef }: MediaProps) {
  const className = isAligned ? 'h-full w-auto max-w-none shrink-0 object-contain' : 'size-full object-contain'
  if (isVideo) return <video className={className} data-testid={`${alt}-video`} loop muted playsInline ref={videoRef} src={src} style={imageStyle} />
  return <img alt={alt} className={className} data-testid={`${alt}-image`} src={src} style={imageStyle} />
}
