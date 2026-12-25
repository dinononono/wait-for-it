import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

export const root = process.env.FIXTURES || 'test-results/fixtures'
mkdirSync(root, { recursive: true })
const input = 'public/samples/Race.mp4'
function convert(out, args) {
  const r = spawnSync(
    process.env.FFMPEG || 'ffmpeg',
    ['-v', 'error', '-y', '-i', input, ...args, join(root, out)],
    { stdio: 'inherit' },
  )
  if (r.status !== 0) throw new Error('Run with FFMPEG set to an FFmpeg executable.')
}

convert('alternate-30.mp4', [
  '-vf',
  'tpad=start_mode=clone:start_duration=0.56,scale=960:540,fps=30000/1001',
  '-af',
  'adelay=560:all=1',
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '22',
  '-c:a',
  'aac',
  '-b:a',
  '128k',
])
convert('silent-mobile.mp4', [
  '-vf',
  'scale=540:304,pad=540:960:0:328:color=0x040B24,fps=24',
  '-an',
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '22',
])
convert('Race.webm', [
  '-vf',
  'scale=640:360',
  '-c:v',
  'libvpx-vp9',
  '-speed',
  '7',
  '-deadline',
  'realtime',
  '-b:v',
  '0',
  '-crf',
  '34',
  '-c:a',
  'libopus',
])
writeFileSync(
  join(root, 'alternate.srt'),
  [
    '1',
    '00:00:00,000 --> 00:00:00,720',
    '<i>Bienvenidos.</i>',
    '',
    '2',
    '00:00:01,360 --> 00:00:05,200',
    '<i>And the winner is…',
    'BLUE!</i>',
    '',
    '3',
    '00:00:05,200 --> 00:00:05,520',
    'Fin. 🏁',
    '',
  ].join('\r\n'),
)
writeFileSync(
  join(root, 'custom.srt'),
  [
    '1',
    '00:00:00,200 --> 00:00:01,560',
    'First words,',
    'then two lines.',
    '',
    '2',
    '00:00:01,640 --> 00:00:03,840',
    '获胜者是蓝色！',
    '',
    '3',
    '00:00:03,920 --> 00:00:04,800',
    'Say yes.',
    '',
  ].join('\n'),
)

// Tiny, silent hour-long file to exercise long timecodes and file seeking.
convert('long.mp4', [
  '-vf',
  'scale=192:108,tpad=stop_mode=clone:stop_duration=3640',
  '-an',
  '-c:v',
  'libx264',
  '-preset',
  'ultrafast',
  '-crf',
  '34',
  '-g',
  '300',
  '-movflags',
  '+faststart',
])
const stamp = (ms) => new Date(ms).toISOString().slice(11, 23).replace('.', ',')
const many = Array.from({ length: 4500 }, (_, i) => {
  const t = i * 800
  return i + 1 + '\n' + stamp(t) + ' --> ' + stamp(t + 760) + '\nCaption ' + (i + 1) + '.\n'
})
many.push(
  '4501\n01:00:00,123 --> 01:00:07,987\nThis time it really worked.\n',
  '4502\n01:00:00,123 --> 01:00:02,350\n[Applause]\n',
  '4503\n01:00:08,600 --> 01:00:14,500\nA clean finish.\n',
)
writeFileSync(join(root, 'long.srt'), many.join('\n'))

// Remove alternate frames near the finish while preserving the MP4 presentation clock.
convert('uneven.mp4', [
  '-vf',
  "select='not(between(n,76,86)*mod(n,2))',scale=800:450",
  '-fps_mode',
  'vfr',
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '20',
  '-c:a',
  'copy',
])
