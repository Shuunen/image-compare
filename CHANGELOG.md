# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Installable as a PWA: opens in its own window with its icon, and the app shell is cached so it opens offline and updates on its own
- Video comparison: load videos on either side, a second slider appears below to play, pause and seek both videos in sync
- Video mode: when a video is loaded the app is renamed Video Compare (nav and page title) and the green accent turns purple
- Video mode: -10s, -1s, -1f, +1f, +1s and +10s buttons on each side move one video alone to line up videos that differ by an intro for example, the shift is kept when seeking and dropped when new videos are loaded
- Videos the browser can't play (mkv with unsupported codecs, ...) are compared frame by frame, a frame is extracted with ffmpeg wasm at each seek, no conversion, with a loader over the side being processed
- Fixed videos with an undecodable video track (e.g. HEVC mkv) showing 0 × 0 and not playing, they now fall back to frame by frame
- Fixed the layout overflowing the app (cut header and buttons) when the video seek row is shown
- Add a description and a theme color to the page
- Redirect every path to the app on Netlify so a reload does not 404

### Changed

- Update `framer-motion` to 15
- Add a VS Code colour scheme to tell this project window apart
- Add a `VERSION` file
- Drop the redundant `run_install` option from the CI
- Test the ffmpeg helpers, the slider and the video comparison
- Require 100% test coverage
- Color the VS Code window from the theme color: title bar, activity bar, status bar, badges and active tab
- Update @testing-library/jest-dom to 8

## [0.0.1] - 2026-07-12

- Initial release: image comparison tool with draggable slider

[unreleased]: https://github.com/Shuunen/image-compare/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/Shuunen/image-compare/releases/tag/v0.0.1
