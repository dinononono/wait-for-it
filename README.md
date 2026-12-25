# Wait for It.

**[Try the five-second race](https://dinononono.github.io/wait-for-it/)** · [How I checked the timing](notes/verification.md) · [Sources and AI use](notes/credits.md)

Have subtitles ever spoiled a moment for you?

The announcer says “And the winner is…” and takes a breath. If you’re reading the subtitles, you already know who won. I wanted to keep those first four words right where they were and make just the name wait.

That’s what I built **Wait for It.** to do. Open a video and its SRT, pick the first word of the reveal, hold **Space** and let go when you hear it. Check the cut and export a new SRT. Both files stay on your device.

![The editor in use. The video still shows only “And the winner is…” while the right side prompts the editor to release Space on “Blue!”](docs/editor.jpg)

## Try the five-second race

[Open the editor](https://dinononono.github.io/wait-for-it/) in a desktop browser. To use it offline, download and extract the repository, then open **[docs/index.html](docs/index.html)**. That one file includes the editor, fonts and both samples.

1. On the empty workspace, choose **Race 5 s** and then **Play original**. Watch the subtitles and the finish line. The player returns to the moment that gives the race away.
2. Choose **Select “BLUE!”**. Now **hold Space** or press and hold the blue key on screen. The video starts again with the answer hidden.
3. **Let go** when you hear “Blue” or see Blue cross the line. Listen to the short replay. The hollow mark remembers your release. A blue line shows the proposed cut.
4. Tap **Space** to listen again. Use **←** and **→** to adjust, or click the time to enter **3.20**. Press **Enter** or choose **Apply split**.
5. Compare **Original** and **Edited** at **2.00** seconds. Choose **Export SRT**. Load [Race.mp4](public/samples/Race.mp4) with the downloaded `Race.timed.srt` in a player.

You can use **Start without holding** and **Mark now** as separate actions. For a visual edit, pause inside the caption and choose **Use this frame**. A muted sample also offers its reference time.

Choose **Mars landing 12 s** on the start page to try a live announcement. One word occurs twice. The cue tells you which one to listen for. I shortened the 2018 InSight recording and deliberately combined two lines for this exercise. Footage and sound courtesy NASA/JPL-Caltech. [Source and credits](notes/credits.md).

## Bring a video and its SRT

**`Mars.mp4` + `Mars.srt` → `Mars.timed.srt`**

Choose **Open files** and select both files, or drop them onto the page together or in either order. Check the names and choose **Open in editor**. Click the wordmark in the editor to return to the start page. You can also keep the current video and replace just the subtitles. An MP4 with H.264 video and AAC audio is a good starting point. Playback depends on your browser and codecs. To try this with the supplied materials, download both inputs from the sample’s file names at the foot of the page.

- Find a line in **All captions**. Select the first word that should wait. The rest of that cue moves with it. Select its first word to delay the whole cue.
- Drag the waveform, enter a time or step through nearby frames. You can restore your release. Imported pairs start with no gap. The built-in Race exercise leaves two frames between cues.
- Check the reading times. A duration below 0.70 s or a speed above 20 characters per second prompts a review. Click the reading speeds or press **E** to edit wording.
- Click the blue delay or press **R** to revise an applied edit. **Esc** cancels a preview. **⌘/Ctrl Z** undoes an edit and **Shift ⌘/Ctrl Z** redoes it. Press **?** for shortcuts.
- **Export SRT** downloads a new subtitle track. In a sample, apply an edit first. The source files stay unchanged. Export before closing the tab. The current session lives in memory.

## How it works

The editor checks a short window of local audio around the release for a clear onset after a pause. It uses nearby video timestamps to place the cut. A breath or a sound effect can mislead the detector. With an ambiguous signal or unavailable audio, you can still time the line yourself. The editor does no word recognition, transcription, translation or video rendering.

Local files use browser object URLs. The hosted build requests its own assets and the selected sample. There is no backend, telemetry, upload, sign-in or runtime model.

**Large videos** · The editor sets no fixed video size cap. It asks the browser to play the file and reads nearby media for the waveform. A full-file audio fallback is reserved for clips up to 48 MiB and three minutes. You can still make manual edits when analysis is unavailable. Actual limits depend on your browser, hardware and codecs. See the [4K and 4 GiB checks](notes/verification.md#large-file-checks).

**Format support** · Ordered UTF-8 SubRip files up to 16 MiB. Exports renumber cues and preserve a source byte-order mark, line-ending convention, unaffected timing and common inline tags (`i`, `b`, `u`, `s` and `font`). The preview uses plain text. Check complex styling and readability in the target player.

## Build and verify

Use Node.js 22.13 or newer and npm. Both sample videos and their source subtitles are included.

```sh
npm ci
npm run dev
```

`npm run build` type-checks the project and creates `dist/` and `portable/Wait for It.html`. Run `npm run preview` to try the static site on loopback. `npm run pages` also refreshes the self-contained copy in `docs/` for hosting. It only prepares local files.

| Command | Checks |
| --- | --- |
| `npm test` | Subtitle splitting, repeated words, reading estimates and timing |
| `npm run test:start` | Empty workspace, pairing, size limit, recovery, external imports and return to start |
| `npm run test:nudge` | Consecutive clicks or taps at fixed coordinates and the downloaded timestamps |
| `npm run test:first` | Both first-use flows, automatic replay, downloadable inputs and a new file pair |
| `npm run test:browser` | Rehearsal, timing adjustments, independent revisions, comparison and download |
| `npm run test:site` | Static build under a nested URL on a local server |
| `npm run test:all` | Build, unit tests, audio, generated fixtures, Chrome, touch, layout and accessibility |

Individual browser checks require a build and an installed Chrome. The full suite also needs FFmpeg. Set `FFMPEG` to its executable if needed. See [verification notes](notes/verification.md) for optional browser engines, a full-length 4K import, a seek beyond 4 GiB and independent playback checks. Browser checks clean up their temporary directories by default.

## Source guide

| File | Responsibility |
| --- | --- |
| [editor.ts](src/editor.ts) | Selection, rehearsal, replay, revisions, undo and export |
| [subtitles.ts](src/subtitles.ts) | SubRip input, word boundaries, formatting and serialization |
| [media.ts](src/media.ts) | Local media, decoding and presentation timestamps |
| [energy.ts](src/energy.ts) and [timing.ts](src/timing.ts) | Audio energy, quiet intervals and frame selection |
| [Panel.tsx](src/Panel.tsx) and [Player.tsx](src/Player.tsx) | Stage-specific instructions and audience preview |
| [Start.tsx](src/Start.tsx) and [ImportFiles.tsx](src/ImportFiles.tsx) | Empty workspace, file selection, drop handling and validated replacement |
| [ProjectBar.tsx](src/ProjectBar.tsx), [Dialogs.tsx](src/Dialogs.tsx) and [samples.ts](src/samples.ts) | File pairing, search, wording and practice guidance |
| [animation.js](scripts/animation.js) and [render-mars.mjs](scripts/render-mars.mjs) | Original Race artwork and the InSight excerpt |

Built for **GenHacks 2026 · Open**. [Tools and AI use](notes/credits.md) · [Third-party notices](docs/THIRD_PARTY.txt).
