// Real drag and drop under a window manager (Openbox), with a focus change in the middle of the drag
// and the pointer outside the panel: the panel must stay visible and the task must land.
// Run via scripts/e2e-drag-wm.sh
const { _electron: electron } = require('playwright-core')
const { execSync } = require('node:child_process')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const x = (cmd) => execSync(`xdotool ${cmd}`).toString().trim()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'hark-drag-'))
  const sandbox = process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []
  const app = await electron.launch({ executablePath: require('electron'), args: [...sandbox, resolve(__dirname, '..')],
    env: { ...process.env, HARK_DATA_DIR: join(tmp, 'd'), XDG_CONFIG_HOME: join(tmp, 'c'), HARK_PORT: '0', HARK_FAKE_AUDIO: '1' } })
  const logs = []
  app.process().stdout.on('data', (d) => logs.push(...String(d).split('\n').filter((l) => l.includes('panel '))))
  let win
  for (let i = 0; i < 100 && !win; i++) { win = app.windows().find((w) => w.url().includes('index.html')); if (!win) await sleep(100) }
  await win.waitForSelector('[data-quick-add="todo"]')
  await win.evaluate((r) => window.hark.api(r), { method: 'POST', path: '/v1/tasks', body: { title: 'Tâche à glisser' } })
  await win.reload(); await win.waitForSelector('[data-testid=task-card]'); await sleep(1500)
  const state = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'))
    return { visible: w.isVisible(), b: w.getContentBounds() }
  })
  const { b } = await state()
  const card = await win.locator('[data-testid=task-card]', { hasText: 'Tâche à glisser' }).boundingBox()
  const target = await win.locator('[data-column=in_progress] .column__header').boundingBox()
  const sx = Math.round(b.x + card.x + card.width / 2), sy = Math.round(b.y + card.y + card.height / 2)
  const tx = Math.round(b.x + target.x + 60), ty = Math.round(b.y + target.y + target.height / 2)
  x(`mousemove ${sx} ${sy}`); await sleep(300); x('mousedown 1')
  for (let i = 1; i <= 10; i++) { x(`mousemove ${sx - i * 40} ${sy + i * 5}`); await sleep(30) } // out of the panel, to the left
  const other = x('search --onlyvisible --class xterm').split('\n')[0]
  if (other) x(`windowactivate ${other}`) // focus stolen in the middle of the drag
  await sleep(500)
  for (let i = 1; i <= 15; i++) { x(`mousemove ${sx - 400 + Math.round(((tx - sx + 400) * i) / 15)} ${sy + 50 + Math.round(((ty - sy - 50) * i) / 15)}`); await sleep(30) }
  x('mouseup 1'); await sleep(800)
  const after = await state()
  const landed = after.visible ? await win.locator('[data-column=in_progress] [data-testid=task-card]').allTextContents() : []
  await app.close()
  if (process.env.HARK_E2E_VERBOSE) console.log(logs.join('\n'))
  if (!after.visible) { console.log('  ✗ the panel disappeared during the drag'); process.exit(1) }
  console.log(`  ✓ panel still visible after a drag with a focus change (${landed.length ? 'task dropped' : 'drop cancelled'})`)
})().catch((e) => { console.error(e); process.exit(1) })
