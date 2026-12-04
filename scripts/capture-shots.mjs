// Capture the four deterministic showcase screenshots of Kepler Drift.
// Starts serve.ts on a free port, renders each ?shot=...&seed=42 scene in headless Chrome,
// then converts the PNGs to 1280x720 JPEGs under 220 KiB with Python Pillow.
// Usage: node scripts/capture-shots.mjs
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PYTHON = process.env.PYTHON ?? 'python';
const SHOTS = [
  ['1-explore', 'explore'],
  ['2-discovery', 'discovery'],
  ['3-starmap', 'starmap'],
  ['4-title', 'title'],
];

function freePort() {
  return new Promise((ok, fail) => {
    const srv = createServer();
    srv.once('error', fail);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => ok(port));
    });
  });
}

const port = await freePort();
const server = spawn(process.execPath, [join(repo, 'serve.ts'), '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  const timer = setTimeout(() => fail(new Error('serve.ts did not start')), 10000);
  server.stdout.on('data', (chunk) => {
    if (String(chunk).includes('game/ is on')) { clearTimeout(timer); ok(); }
  });
  server.once('exit', (code) => fail(new Error(`serve.ts exited (${code})`)));
});

const work = mkdtempSync(join(tmpdir(), 'kepler-shots-'));
const pngs = [];
try {
  for (const [name, shot] of SHOTS) {
    const png = join(work, `${name}.png`);
    const profile = mkdtempSync(join(work, 'profile-'));
    const url = `http://127.0.0.1:${port}/index.html?shot=${shot}&seed=42`;
    const res = spawnSync(CHROME, [
      '--headless=new', '--disable-gpu', '--window-size=1280,720', '--hide-scrollbars',
      '--force-device-scale-factor=1', '--virtual-time-budget=4000', '--no-first-run',
      '--no-default-browser-check', '--mute-audio', `--user-data-dir=${profile}`,
      `--screenshot=${png}`, url,
    ], { timeout: 90000, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`chrome failed for ${shot}: ${res.stderr || res.error}`);
    console.log(`captured ${shot}`);
    pngs.push([png, join(repo, 'screenshots', `${name}.jpg`)]);
  }

  const py = join(work, 'convert.py');
  writeFileSync(py, `
import sys
from PIL import Image
LIMIT = 220 * 1024
pairs = sys.argv[1:]
for src, dst in zip(pairs[0::2], pairs[1::2]):
    im = Image.open(src).convert('RGB')
    if im.size != (1280, 720):
        print('resizing', src, im.size)
        im = im.resize((1280, 720), Image.LANCZOS)
    done = False
    for sub in (0, 2):
        for q in range(92, 50, -3):
            im.save(dst, 'JPEG', quality=q, subsampling=sub, optimize=True, progressive=False)
            import os
            size = os.path.getsize(dst)
            if size <= LIMIT:
                print(f'{dst}: q={q} sub={sub} {size} bytes {im.size}')
                done = True
                break
        if done:
            break
    if not done:
        raise SystemExit('could not fit ' + dst)
`);
  const conv = spawnSync(PYTHON, ['-I', py, ...pngs.flat()], { encoding: 'utf8', stdio: 'inherit' });
  if (conv.status !== 0) throw new Error('Pillow conversion failed');
} finally {
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
