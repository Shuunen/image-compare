# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Installable as a PWA: opens in its own window with its icon, and the app shell is cached so it opens offline and updates on its own
- Video comparison: load videos on either side, a second slider appears below to play, pause and seek both videos in sync
- Video mode: when a video is loaded the app is renamed Video Compare (nav and page title) and the green accent turns purple
- An Aligned button (on by default, Align when off, only shown when the two pictures have a different ratio) at the right of the before/after slider shows both pictures at the same height, images and videos, so a 4:3 picture lines up with a 16:9 one (the wider one is cropped on the sides), turn it off to see each picture fully like before
- Video mode: -10s, -1s, -1f, +1f, +1s and +10s buttons on each side move one video alone to line up videos that differ by an intro for example, the shift is kept when seeking
- Video mode: an Auto-sync button next to the time compares the frames of both videos around the current time and moves the video the browser plays onto the frame of the other one (the right one when both play), for videos that differ by an unknown offset, black bars are cropped first so a 4:3 picture inside a 16:9 video still matches, and it reads hidden copies of the videos, several frames at a time, so the videos you look at do not flash and nothing moves when nothing matches
- Video mode: replacing a video keeps the shift of the other one and only the replaced one goes back to 0, the Auto-sync button goes back to its idle label so it can be run again, as it does after a shift made by hand
- Video mode: the total shift of each video is shown next to its -10s ... +10s buttons, in seconds and frames
- Videos the browser can't play (mkv with unsupported codecs, ...) are compared frame by frame, a frame is extracted with ffmpeg wasm at each seek, no conversion, with a loader over the side being processed
- Fixed videos with an undecodable video track (e.g. HEVC mkv) showing 0 × 0 and not playing, they now fall back to frame by frame
- Fixed the layout overflowing the app (cut header and buttons) when the video seek row is shown
- Add a description and a theme color to the page
- Redirect every path to the app on Netlify so a reload does not 404

### Fixed

- New app icon (a photo split by a slider knob) with an opaque dark background instead of a transparent one, so it is readable on a dark taskbar or dock, and the PWA window uses the same dark theme color

### Changed

- Video mode: the buttons under the viewer stay on one line, the Change left/right buttons are hidden when the window is narrower than 1400px (drop a video to replace it)
- The Reset view button is now just Reset and also puts the shifts of both videos back to 0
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
