# Credits and sources

## The project

I started with a question. Could I time the answer by ear, just by letting go of a key? I sketched the interaction and chose an editorial layout with a big Space key. I built the application, Race animation, timing examples, tests and demonstration for GenHacks. The app uses original interface code and custom SVG icons.

OpenAI Codex contributed extensively to research, design, implementation, testing, writing, video editing and verification. I used OpenAI’s video understanding tools to review footage and OpenAI Sound for the Race announcer and short keyboard and mouse effects. I recorded the English narration myself. The film has no music. The editor makes timing suggestions through local signal processing and uses no AI service at runtime. I used simulated first-time reviews to identify usability issues. I haven’t run an independent user study yet.

## Race

I drew the moving shapes and finish line in [Canvas](../scripts/animation.js). Run `npm run samples` with Chrome and FFmpeg installed to render the five-second animation with the existing announcer track into `test-results/rebuilt-samples/`. `npm run covers` creates the competition artwork from the same drawing code.

## Mars landing

**Courtesy NASA/JPL-Caltech.** The recording shows mission control during the InSight landing on November 26, 2018. The radio calls, anticipation, cheers and laughter are from that event.

- [NASA’s InSight Mission Control Mars Landing Celebration (360 Video)](https://science.nasa.gov/resource/nasa-insight-mission-control-mars-landing-celebration-360-video/)
- [360° WebM used for the edit](https://commons.wikimedia.org/wiki/File:2018-11-27_NASA_InSight_Mission_Control_Mars_Landing_Celebration_%28360_video%29.webm) and [available English timed text](https://commons.wikimedia.org/wiki/TimedText:2018-11-27_NASA_InSight_Mission_Control_Mars_Landing_Celebration_%28360_video%29.webm.en.srt)
- [JPL image use policy](https://www.jpl.nasa.gov/jpl-image-use-policy/) and [NASA images and media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)

**I recreated the early subtitle for this exercise.** The available English track already separates the two calls. I wrote the sample SRT to show what happens when they share a cue. This project has no affiliation with or endorsement from NASA, JPL or Caltech. The recording appears here for an educational demonstration. Check the original policies before reusing it, especially for commercial promotion, identifiable people and marks.

[The render script](../scripts/render-mars.mjs) uses FFmpeg’s `v360` filter. It extracts 161.10–164.70 s and 176.70–185.02 s, cutting twelve seconds of waiting. Three views of the room share a shortened soundtrack. The resulting H.264/AAC file is 11.92 seconds, 1280 × 720 at 25 fps. It contains no burned-in subtitles.

To reproduce it, supply a local copy of the linked 392,116,206-byte WebM and an FFmpeg build with v360, VP9, Opus, libx264 and AAC support. The full 360° source is unnecessary for the editor and lives outside the repository.

```sh
npm run samples:mars -- /path/to/insight.webm
```

Source SHA-256 · `85218b7e57ce98aeff45cfe801a88dc31834ab433a349a6ec334b72be7c6d5b5`

## Demo production

Playwright operated a working Chrome session. I opened the two sample files through the file picker, logged media times and key events and retained the resulting SRT. I edited the recording for pace, adding close-ups, text, pointer and keystroke annotations. I used libmpv from IINA to play the same video with each SRT independently. The film compares real Original and Edited views at 4.120 seconds from the same session. A five-second illustration uses the Mars waveform to compare manual editing steps with the Space gesture. It makes no claim about the speed of another product or the reaction time of a person.

The 88-second film opens with a question and a short quotation from the spoiler rule in [Netflix’s Subtitle Timing Guidelines](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360051554394-Timed-Text-Style-Guide-Subtitle-Timing-Guidelines). The remaining 84 seconds use the original downlink and celebration, room sound from the same recording and the short input effects credited above. I combined two takes of my narration and prepared a separate 31-cue English track. The early subtitle deliberately visible in the first mission control shot belongs to the example being corrected. Separate English captions follow the audio.

## Tools

- React, React DOM and Scheduler for the UI. Mediabunny for local media containers, video packet timestamps and decoded audio.
- Browser File, Blob, object URL, HTML media, Web Audio, WebCodecs, Canvas and Intl.Segmenter APIs where supported.
- Inter and Newsreader from Fontsource. Both ship with the editor.
- TypeScript, Vite, Node.js, npm, tsx and Prettier. [Pinned package versions](../package-lock.json).
- Chrome, Firefox and WebKit via Playwright, with axe-core for automated accessibility checks.
- FFmpeg, Python, NumPy, Pillow, PyAV, Objective-C, Core Graphics, Core Text, a C compiler and libmpv for media production and verification.

[Third-party notices](../docs/THIRD_PARTY.txt) include source URLs and license texts. The standalone HTML embeds these notices in its `third-party` template.

## Design and research

- Deaf participants in [*Subtitling – An Issue of Speed?*, page 20](https://www.commonspaces.eu/document/283/download/#page=20) described losing the opportunity to guess when a quiz show caption included both question and answer. [Derek Featherstone’s account of a cooking-show reveal](https://feather.ca/timing/) illustrates what a caption reader can lose during a deliberate pause.
- [Ofcom’s guidance on timed access services, page 13](https://www.ofcom.org.uk/siteassets/resources/documents/tv-radio-and-on-demand/broadcast-codes/other-codes/ofcoms-guidelines-on-providing-tv-on-demand-access-services.pdf?v=357066#page=13) informed the decision to check reading time alongside the reveal. [Netflix’s subtitle timing guidance](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360051554394-Timed-Text-Style-Guide-Subtitle-Timing-Guidelines) addresses spoilers and reactions.
- [EZTitles](https://eztitles.com/Webhelp/EZTitles/pref_co_cues.htm), [Aegisub](https://aegisub.org/docs/latest/timing/) and [Subtitle Edit](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/features/audio-visualizer.md) offer established timing tools. I wanted to be able to try the timing with the answer hidden, mark the moment by releasing a key and change my mind after hearing it back.
- I consulted [Frontend Design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md), [Impeccable](https://github.com/pbakaus/impeccable), [Interface Design](https://github.com/Dammyjay93/interface-design), [UX Writing](https://github.com/kinantid/skills/blob/main/skills/ux-writing/SKILL.md) and [Web Interface Guidelines](https://vercel.com/design/guidelines) while refining the hierarchy, instructions and controls.
