import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const WIDTH = 1920
const HEIGHT = 1080
const FPS = 30
const SECONDS = 90
const TRIM_FRAME_LIMIT = SECONDS * FPS
const DEFAULT_PLAYBACK_SECONDS = 60
const DEFAULT_SPEED = SECONDS / DEFAULT_PLAYBACK_SECONDS
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const { values } = parseArgs({
  options: { input: { type: 'string' }, crop: { type: 'string' }, speed: { type: 'string' }, help: { type: 'boolean' } },
})

if (values.help) {
  process.stdout.write(`Capture: npm run export:scenario-a-zoom -- [--speed 1.5]
         90 simulated seconds at 1.5× produces a 60-second video.
Trim:    npm run export:scenario-a-zoom -- --input recording.mp4 [--crop width:height:x:y]
Output:  exports/scenario-a-rufina-carlos-lazo-0130.mp4 (capture)
         exports/scenario-a-0130.mp4 (trim)\n`)
} else {
  try {
    await main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

async function main() {
  if (values.crop && (!values.input || !/^\d+:\d+:\d+:\d+$/.test(values.crop))) {
    throw new Error('--crop requires --input and four pixel values: width:height:x:y.')
  }
  if (values.input && values.speed !== undefined) throw new Error('--speed applies to simulation capture only.')
  const speed = Number(values.speed ?? DEFAULT_SPEED)
  const frameCount = Math.round(TRIM_FRAME_LIMIT / speed)
  if (speed <= 0 || !Number.isSafeInteger(frameCount) || frameCount < 2) {
    throw new Error('--speed must be a positive number that produces at least two frames.')
  }
  if (spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' }).status !== 0) {
    throw new Error('Install FFmpeg with libx264 and put it on PATH, or set FFMPEG to its executable path.')
  }
  const output = resolve('exports', values.input ? 'scenario-a-0130.mp4' : 'scenario-a-rufina-carlos-lazo-0130.mp4')
  if (values.input && resolve(values.input) === output) throw new Error('Choose an input file other than the output.')
  await mkdir(dirname(output), { recursive: true })
  const temporary = await mkdtemp(join(dirname(output), '.tacubaya-'))
  const video = join(temporary, basename(output))
  try {
    if (values.input) await trim(video)
    else await capture(video, frameCount)
    const details = verifyVideo(video, values.input ? undefined : frameCount)
    await rename(video, output)
    process.stdout.write(`Saved ${relative(process.cwd(), output)} (${details}).\n`)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

function encodeArgs(output) {
  return [
    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'slow',
    '-movflags', '+faststart', '-metadata', 'comment=Tacubaya ABM | Map data © OpenStreetMap contributors | Tiles © MapTiler',
    output,
  ]
}

async function trim(output) {
  const filter = [
    ...(values.crop ? [`crop=${values.crop}`] : []),
    'scale=trunc(iw*sar/2)*2:ih:flags=lanczos', 'setsar=1',
    `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase:flags=lanczos`,
    `crop=${WIDTH}:${HEIGHT}`, `fps=${FPS}`,
  ].join(',')
  const { done } = startEncoder(['-i', values.input, '-map', '0:v:0', '-t', String(SECONDS), '-vf', filter, ...encodeArgs(output)])
  await done
}

function startEncoder(args) {
  const process = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  const done = once(process, 'close').then(([code, signal]) => {
    if (code !== 0) throw new Error(`FFmpeg failed (${signal ?? code}).`)
  })
  return { done }
}

async function capture(output, frameCount) {
  const [{ chromium }, { createServer }] = await Promise.all([import('playwright'), import('vite')])
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
  let browser
  try {
    await server.listen()
    const address = server.httpServer.address()
    if (!address || typeof address === 'string') throw new Error('Could not start the capture server.')
    browser = await chromium.launch({
      ...(process.env.PLAYWRIGHT_CHROMIUM_CHANNEL && { channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL }),
      args: ['--enable-webgl', '--enable-unsafe-swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 })
    await page.goto(`http://127.0.0.1:${address.port}/?export=scenario-a`)
    await page.waitForFunction(() => window.tacubayaExport || document.querySelector('[role="alert"]'), null, { timeout: 90_000 })
    const error = await page.locator('[role="alert"]').allTextContents()
    if (error.length) throw new Error(error.join(' '))

    const session = await page.context().newCDPSession(page)
    for (let index = 0; index < frameCount; index++) {
      const frame = page.evaluate(({ index, duration, count }) => window.tacubayaExport.frame(index, duration, count),
        { index, duration: SECONDS, count: frameCount })
      let timeout
      let exposedCount
      try {
        exposedCount = await Promise.race([
          frame,
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error(`Map or simulation timed out on frame ${index + 1}.`)), 30_000)
          }),
        ])
      } finally {
        clearTimeout(timeout)
      }
      if (index === 0 && exposedCount !== 0) throw new Error('Crime exposure must be zero in the first frame.')
      const { data } = await session.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
      await writeFile(join(dirname(output), `frame-${String(index).padStart(4, '0')}.png`), data, 'base64')
      if (index === 0 || (index + 1) % 100 === 0) process.stdout.write(`Captured ${index + 1}/${frameCount} frames · ${exposedCount} currently exposed\n`)
    }
  } finally {
    try {
      await browser?.close()
    } finally {
      await server.close()
    }
  }

  process.stdout.write('Encoding 1080p MP4…\n')
  const { done } = startEncoder([
    '-framerate', String(FPS), '-start_number', '0', '-i', join(dirname(output), 'frame-%04d.png'),
    '-frames:v', String(frameCount), ...encodeArgs(output),
  ])
  await done
}

function verifyVideo(video, expectedFrames) {
  // Read container metadata and count video packets without decoding the clip.
  const result = spawnSync(ffmpeg, [
    '-hide_banner', '-nostats', '-progress', 'pipe:1', '-i', video,
    '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-',
  ], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error('FFmpeg could not verify the finished clip.')
  const [videoInfo] = result.stderr.match(/Stream .*Video: h264[^\n]+/g) ?? []
  const frames = Number([...result.stdout.matchAll(/^frame=(\d+)$/gm)].at(-1)?.[1])
  const [, hours, minutes, seconds] = result.stderr.match(/Duration: (\d+):(\d+):(\d+\.\d+)/) ?? []
  const duration = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
  const wrongDuration = expectedFrames !== undefined &&
    (frames !== expectedFrames || !Number.isFinite(duration) || Math.abs(duration - frames / FPS) > 0.011)
  if (!videoInfo?.includes('1920x1080') || !videoInfo.includes('yuv420p') || !/\b30 fps\b/.test(videoInfo) ||
      !Number.isInteger(frames) || frames < 1 || (expectedFrames === undefined && frames > TRIM_FRAME_LIMIT) || wrongDuration) {
    throw new Error(`Unexpected export metadata: ${videoInfo ?? 'no video stream'}, ${frames} frames.`)
  }
  return `${WIDTH}×${HEIGHT}, ${FPS} fps, ${frames} frames, ${(frames / FPS).toFixed(3)} s`
}
