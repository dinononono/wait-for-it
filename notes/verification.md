# Timing and verification

## Check the edit in another player

Both examples use 25 fps video. Download an MP4 and both tracks from one row. In mpv, load one track at a time on the same video. Turn off automatic gap filling or subtitle delay compensation. Pause on the indicated frame.

| Input | Original SRT | Exported SRT | Where to pause |
| --- | --- | --- | --- |
| [Race.mp4](../public/samples/Race.mp4) | [Race.srt](../public/samples/Race.srt) | [Race.timed.srt](../examples/Race.timed.srt) | 2.00 s · frame 50 |
| [Mars.mp4](../public/samples/Mars.mp4) | [Mars.srt](../public/samples/Mars.srt) | [Mars.timed.srt](../examples/Mars.timed.srt) | 4.12 s · frame 103 |

The original shows both the setup and the answer. The export shows only the setup on that same frame. Frame numbers start at zero. End times are exclusive.

| What changes | Race | Mars landing |
| --- | --- | --- |
| Original caption, including the answer | 0.800–4.800 s | 0.720–6.760 s |
| Setup alone | 0.800–3.120 s | 0.720–5.200 s |
| Gap | Two frames, 80 ms | None |
| Answer alone | 3.200–4.800 s | 5.200–6.760 s |
| First frame showing the answer | 80 | 130 |
| Delay in availability of the answer | **2.400 s** | **4.480 s** |

For Race, frames 78 and 79 are empty. For Mars, the setup is still visible at 5.160 s. The next two cues, including the celebration, are unchanged. I deliberately merged the two original calls for the [InSight exercise](credits.md). These measurements describe the supplied tracks. I have not measured how quickly individuals read them or how much suspense they experience.

## From a release to a suggested frame

1. Pick the first word to delay. The editor hides the selected phrase in the audience preview during rehearsal. Playback starts 400 ms before the cue when possible. The occurrence counter uses text in the cue so a repeated word can be identified by position.
2. The release event reads the media clock in integer milliseconds. The editor keeps the original mark through review. When the cue has at most 1.65 s left, the editor lets the reply finish. Otherwise it plays another 560 ms. A short, interruptible replay follows a successful analysis or a manual fallback.
3. The editor reads nearby video packet presentation timestamps and audio samples. It calculates RMS energy in 5 ms bins across up to eight channels, adding energies so opposite-phase dialogue survives. Separate per-millisecond peaks drive the waveform.
4. The detector searches from 450 ms before the input to 150 ms after, inside the cue. It needs quiet context and a sustained rise. Isolated clicks, weak signals and competing onsets can all suppress the suggestion. A visual mark skips detection.
5. A clear candidate is aligned to a nearby presentation timestamp. The editor uses variable frame intervals where available. With limited metadata, the editor can use a frame-rate estimate or 10 ms manual steps. The editor also accepts exact millisecond time entry.
6. Applying adds a reversible edit. Splits preserve the outer boundaries of the source cue and allow an optional gap before the answer. Selecting the entire caption changes its start time. Revising a split updates the same pair. Undo and redo preserve prior versions.

The primary decoder reads a local window. The whole-file Web Audio fallback is limited to clips up to 180 seconds and 48 MiB. Analysis may be unavailable even when a browser can play the video. The editor still supports visual timing. Audio energy does not identify words. A breath, music or an unrelated sound may be a stronger onset than the reveal.

## What the demo measured

Playwright operated a new Chrome session from the empty start page. I selected both Mars files through the regular file picker. Imported files get no practice timing hints. The Space key came up at **5.478 s**. The editor proposed **5.200 s**, 278 ms earlier. I stepped to 5.240 s, returned one frame, applied the split, entered 4.120 s in the player and compared both views at that same time. The video hash stayed unchanged. The ending shows the original video and that actual download decoded by mpv.

The **278 ms** compares a scripted input with a proposed cut. The **4.480 s** compares the time the answer first appears in two subtitle tracks. Neither measures how quickly people react or read.

For the gallery I repeated the same import in a new session. That release landed at 5.481 s. The suggested cut and exported SRT were the same. The screenshots show the current editor. In the recorded demo the instruction for imported captions was farther from the words.

I also opened the **88-second narrated demo** and its 31-cue English SRT. All cues survived a direct export. In a copy I joined four pairs, reducing the track to 27 cues. For each joined caption I selected the second call, rehearsed it and checked the proposal. I entered the chosen time explicitly before applying each split.

| Original cues | Scripted release | Suggestion | Chosen boundary |
| --- | --- | --- | --- |
| 3 and 4 | 9.397 s | 9.200 s | 9.200 s |
| 13 and 14 | 38.442 s | 38.240 s | 38.240 s |
| 17 and 18 | 47.800 s | 47.600 s | 47.600 s |
| 26 and 27 | 75.483 s | 75.280 s | 75.280 s |

The resulting 31-cue SRT matched the original byte for byte. This checks repeated editing and export at four placements of the same recording. It does not measure general accuracy.

## Checking repeated frame adjustments

The original review layout let a disappearing note move the waveform under the pointer. At 1,366 × 768, two clicks at the center of **Move earlier** took a late 3.740 s mark to 3.720 s, then 4.040 s. The second click landed on the waveform.

Run `npm run test:nudge` after building. The test uses the same coordinates twice, including on small touch viewports scrolled to the bottom. It exercises a suggested start, a late mark with no clear pause and a reading warning. Controls must stay within one CSS pixel of their initial positions. For a first step to 3.720 s on the 25 fps clip, the next step must reach 3.680 s. The test also checks both boundaries and all text in the downloaded SRT. The optional large-file test repeats this beyond the three-hour mark, then restores the suggestion.

I also compared the positions of the waveform and earlier arrow before and after stepping across 30 viewport widths from 320 to 1,920 CSS pixels. Chrome, WebKit and Firefox each covered a late mark, a suggested start and a clip with the same race one hour into the file. Across these 270 comparisons I saw no shifts greater than one CSS pixel.

## Reproduce the checks

Use Node.js 22.13 or newer, Chrome and a recent FFmpeg with libx264, VP9, AAC and Opus. Set `FFMPEG` if the executable is outside your path. Run `npm ci` and `npm run test:all` from the repository root. The full suite generates its fixtures in a private temporary directory and removes it on exit. Individual browser checks also clean up by default. Set `KEEP_QA=1` to keep a run for inspection, or pass `QA_DIR` for a single browser check. An explicit destination belongs to the caller.

- **Core** · 20 unit tests cover file size boundaries, parsing, word selection, repeated words, formatted text, reading estimates and timing.
- **Interaction** · The suite tests an empty first visit, sample choice, importing one or both files, replacing an oversized SRT, returning home, keyboard and mouse, focus loss, touch cancellation, release outside the held key, too-short presses, the first and second occurrences of a word, muted guidance, automatic replay and its cancellation, start/mark, visual edits, comparison, revision, undo, redo, file downloads and re-import.
- **Files** · Drop both inputs together or in either order. Tests cover long UTF-8 names, a broken video, malformed subtitles, protected unsaved work, CRLF, nested styling, Chinese, a silent portrait clip, 29.97 fps, variable frame intervals, WebM and an hour-long silent fixture with 4,503 cues and simultaneous starts.
- **Layout** · Chrome checks widths from 320 to 1,920 CSS pixels. Automated axe-core scans covered 19 interface states, including the empty workspace, the paired files and the imported caption. I also checked the wording dialog. Touch was simulated in Chrome. Device testing and assistive-technology studies remain useful.
- **Signal regression** · `npm run test:fixtures` followed by `npm run test:audio -- --variants` sweeps marks from 100 ms early to 400 ms late at 10 ms intervals. Four files sharing two spoken reveals gave 204 expected results. The reference times were 3.200 s for Race, 5.200 s for Mars, 3.770 s for the shifted 29.97 fps clip and 3.200 s for WebM. Eight distant marks received no suggestion. These examples do not establish general accuracy.

## Large file checks

**Full source import.** With the [original 360° file](credits.md) available locally, run `npm run test:archive -- /path/to/insight.webm` after building. I used a 392,116,206-byte 3840 × 2160 VP9/Opus recording and a newly written test SRT. In an 18.10 s cue, a scripted release at 178.499 s produced a suggestion of 178.307 s. The download retained the other cues, italics and CRLF. The standalone page made no HTTP requests.

**Seeking past 4 GiB.** A local remux of 1,000 copies of the bundled Mars excerpt produced a 4,382,707,325-byte H.264/AAC MP4 lasting 11,941.318 seconds. In Chrome 159 on this Mac I sought to the final cue, held Space, released at 03:18:54.789, replayed the edit and exported the expected SRT at 03:18:54.598. The media data for that moment lies beyond byte 4,294,967,296. The check observed 122 JavaScript range reads totalling 19,582,589 bytes. The largest was 2,097,152 bytes. These figures exclude native playback buffers and do not measure total memory or disk use. Other files, codecs, browsers and devices can behave differently.

This optional check requires room for a temporary 4.4 GB file. It is excluded from the standard suite. The following POSIX subshell removes only its own scratch file and directory on exit.

```sh
(
  set -eu
  scratch=$(mktemp -d)
  trap 'rm -f "$scratch/long.mp4" && rmdir "$scratch"' EXIT
  "${FFMPEG:-ffmpeg}" -v error -stream_loop 999 -i public/samples/Mars.mp4 \
    -map 0:v -map 0:a -c copy "$scratch/long.mp4"
  npm run test:large -- "$scratch/long.mp4"
)
```

**Subtitle size.** The editor accepts an ordered UTF-8 SRT up to and including 16 MiB (16,777,216 bytes). It checks size before reading the text. Splitting a long program into shorter sections can help with very dense tracks. Video has no fixed application size cap. Browser decoding, seek performance, memory and codec support still apply.

## Other browser engines

Chrome 159.0.8154.113, WebKit 27.2 and Firefox 162.0.1 completed the core edit and both guided lessons. The full fixture suite ran in Chrome. For additional Playwright engines after a build, run the following commands. Replace `webkit` with `firefox` to test Firefox.

```sh
npx playwright-core install webkit firefox
BROWSER_ENGINE=webkit npm run test:browser
BROWSER_ENGINE=webkit npm run test:first
```

## Independent frame test

The optional [C harness](../tests/player.c) uses libmpv’s SRT decoder to check every frame against the expected text and time. A POSIX system with libmpv available to the linker can run it directly.

```sh
mkdir -p test-results
cc -O2 tests/player.c -lmpv -o test-results/player
test-results/player Race public/samples/Race.mp4 examples/Race.timed.srt
test-results/player Mars public/samples/Mars.mp4 examples/Mars.timed.srt
```

With the mpv 0.35.0 build supplied by IINA and timing corrections disabled, **125/125 Race frames and 298/298 Mars frames matched**. Player settings can change subtitle display. Review the final file with the player your audience will use.
