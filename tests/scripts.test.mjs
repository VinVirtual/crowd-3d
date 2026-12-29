import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { parse, parseNumber, parseSize } from '../scripts/cli.mjs'
import { installCounter, summarise } from '../scripts/gl-counter.mjs'
import { checkUrl, toTable } from '../scripts/measure.mjs'
import { addModule, newProject, rewriteImports } from '../scripts/project.mjs'
import { resolveFile, startServer } from '../scripts/server.mjs'

const box = mkdtempSync(join(tmpdir(), 'crowd-3d-'))
after(() => rmSync(box, { recursive: true, force: true }))

test('server: serves files inside the folder only', () => {
  const root = join(box, 'site')
  mkdirSync(join(root, 'sub'), { recursive: true })
  for (const [name, text] of [['index.html', 'home'], ['sub/a.js', 'a'], ['.env', 'secret'], ['notes.key', 'x']]) writeFileSync(join(root, name), text)
  writeFileSync(join(box, 'outside.js'), 'no')
  symlinkSync(join(box, 'outside.js'), join(root, 'link.js'))
  assert.match(resolveFile(root, '/'), /index\.html$/)
  assert.match(resolveFile(root, '/sub/a.js?x=1'), /a\.js$/)
  for (const bad of ['/../outside.js', '/%2e%2e/outside.js', '/sub/..%2f..%2foutside.js', '/link.js', '/.env', '/notes.key', '/sub', '/missing.js', '/%', '/a%00.js']) assert.equal(resolveFile(root, bad), null, bad)
})
test('server: answers only to its own name', async () => {
  const server = await startServer(join(box, 'site'))
  const ask = (host, method = 'GET') => new Promise((done, fail) => request(server.url, { method, headers: { host } }, (r) => { r.resume(); done(r.statusCode) }).on('error', fail).end())
  assert.deepEqual([await ask('127.0.0.1'), await ask('evil.example'), await ask('localhost', 'POST')], [200, 404, 404])
  await server.close()
})
test('new: a page that no longer points outside its folder', () => {
  const made = newProject(join(box, 'page')), html = readFileSync(join(made, 'index.html'), 'utf8')
  assert.ok(!html.includes('../'))
  for (const path of html.match(/"\.\/[^"]+"/g).map((s) => s.slice(3, -1))) assert.ok(existsSync(join(made, path)), path)
  assert.ok(existsSync(join(made, 'three/LICENSE')) && existsSync(join(made, 'crowd-3d/LICENSE')))
})
test('new and add never write over anything', () => {
  assert.throws(() => newProject(join(box, 'page')), /not empty/)
  addModule(join(box, 'mine'))
  assert.throws(() => addModule(join(box, 'mine')), /already exists/)
  assert.throws(() => newProject(join(box, 'other'), { example: '../src' }), /Unknown example/)
  assert.throws(() => newProject(), /Say where/)
  assert.throws(() => rewriteImports('<html>'), /no longer mentions/)
})
test('command line values are checked', () => {
  assert.deepEqual(parse(['1', '--out', 'x', '--gpu', '2']), { flags: { out: 'x', gpu: true }, rest: ['1', '2'] })
  assert.throws(() => parse(['--out']), /needs a value/)
  assert.throws(() => parse(['--out', '--gpu']), /needs a value/)
  assert.deepEqual(parseSize('640x360'), { width: 640, height: 360 })
  for (const bad of ['640', '9x9', '1e3x5', '99999x100']) assert.throws(() => parseSize(bad), /size/)
  assert.throws(() => parseNumber('fast', 'fps', { min: 5, max: 60 }), /fps/)
  assert.throws(() => parseNumber('600', 'fps', { min: 5, max: 60 }), /5 to 60/)
})
test('only web pages can be measured', () => {
  assert.equal(checkUrl('http://localhost:5173/a').pathname, '/a')
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'nonsense']) assert.throws(() => checkUrl(bad))
})
test('the counter adds up draw calls and triangles per frame', () => {
  const jobs = [], passed = []
  class Context { drawElementsInstanced(...a) { passed.push(a) } drawArrays() {} drawElements() {} }
  const scope = { WebGL2RenderingContext: Context, requestAnimationFrame: (f) => jobs.push(f) }
  installCounter(scope)
  const gl = new Context(), frame = (t) => jobs.shift()(t)
  frame(0)
  gl.drawElementsInstanced(4, 300, 0, 0, 50)
  gl.drawArrays(5, 0, 4)
  gl.drawArrays(1, 0, 100)
  frame(16)
  frame(33)
  assert.deepEqual(scope.__frames, [{ ms: 16, calls: 3, triangles: 5002 }, { ms: 17, calls: 0, triangles: 0 }])
  assert.deepEqual(passed, [[4, 300, 0, 0, 50]])
})
test('the summary uses the middle and the slow end', () => {
  const frames = Array.from({ length: 105 }, (_, i) => ({ ms: i < 5 ? 900 : i > 98 ? 50 : 10, calls: 4, triangles: 1000 })), s = summarise(frames)
  assert.deepEqual([s.frames, s.calls, s.medianMs, s.p95Ms], [100, 4, 10, 50])
  assert.equal(summarise([{ ms: 1, calls: 0, triangles: 0 }]), null)
  assert.match(toTable([{ view: 'desktop', size: 'x', ...s, crowd: null }]), /\| desktop \| x \| - \| 4 \| 1,000 \| - \| 10 ms \| 50 ms \|/)
})
