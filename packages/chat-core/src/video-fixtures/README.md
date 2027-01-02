# Chat video fixtures

One-second 64x64 test-pattern clips with a location and a device name written
in, for `video-location.spec.ts` and the web's `video-prepare.spec.ts`
(#3478). Made with ffmpeg 6 from `testsrc` and a 440 Hz sine; the coordinates
are made up.

- `loci-moov-first.mp4`: MP4, `moov` before `mdat` (`+faststart`), location as
  3GPP `loci` in `moov/udta`, from `-metadata location=…`.
- `xyz-moov-last.mov`: QuickTime, `moov` after `mdat`, location as `©xyz` and
  `©mak` in `moov/udta`.
- `apple-keys.mov`: QuickTime, `moov` first, Apple `keys`/`ilst` with
  `com.apple.quicktime.location.ISO6709`, make and model
  (`-movflags use_metadata_tags`).
