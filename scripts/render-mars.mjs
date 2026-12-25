// Courtesy NASA/JPL-Caltech. Source and reuse guidance in notes/credits.md.
// Supply the original 360° file locally. No fetch, synthesized audio or baked-in subtitles.
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const source = process.argv[2]
const outputDir = process.argv[3] || 'test-results/rebuilt-samples'
if (!source || !existsSync(source) || !statSync(source).isFile())
  throw new Error('Pass the InSight 360° source WebM. See notes/credits.md.')
mkdirSync(outputDir, { recursive: true })

// Cut 12 seconds of waiting between views. The last two angles share a continuous soundtrack.
const flat = (yaw, pitch, hfov) =>
  'v360=e:flat:interp=lanc:yaw=' + yaw + ':pitch=' + pitch + ':h_fov=' + hfov + ':w=1280:h=720,setsar=1'
const filters = [
  '[0:v]fps=25,trim=end_frame=90,setpts=PTS-STARTPTS,' + flat(-78, -5, 79) + '[v0]',
  '[1:v]fps=25,split=2[front][back]',
  '[front]trim=end_frame=138,setpts=PTS-STARTPTS,' + flat(84, 1, 97) + '[v1]',
  '[back]trim=start_frame=138:end_frame=208,setpts=PTS-STARTPTS,' + flat(-72, -4, 71) + '[v2]',
  '[v0][v1][v2]concat=n=3:v=1:a=0,format=yuv420p[v]',
  '[0:a]atrim=end=3.6,asetpts=PTS-STARTPTS,afade=t=out:st=3.59:d=0.01[a0]',
  '[1:a]atrim=end=8.32,asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=7.92:d=0.4[a1]',
  '[a0][a1]concat=n=2:v=0:a=1[a]',
]
const res = spawnSync(
  process.env.FFMPEG || 'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-ss',
    '161.10',
    '-t',
    '3.6',
    '-i',
    source,
    '-ss',
    '176.70',
    '-t',
    '8.32',
    '-i',
    source,
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '19',
    '-g',
    '25',
    '-pix_fmt',
    'yuv420p',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    '-metadata',
    'title=InSight at Mars, 2018. Shortened excerpt.',
    '-metadata',
    'comment=Courtesy NASA/JPL-Caltech. Reframed from 360 degrees. Early caption recreated separately for a timing exercise.',
    join(outputDir, 'Mars.mp4'),
  ],
  { stdio: 'inherit' },
)
if (res.status !== 0) throw res.error || new Error('FFmpeg could not render the Mars sample.')
