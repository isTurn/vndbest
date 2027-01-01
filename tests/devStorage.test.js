import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { cleanupTargets, cleanWorkspace, validateTarget, directorySize, parseArguments, cacheLocations } from '../scripts/dev-storage.mjs'

test('developer cleanup defaults to a preview and preserves installers, dependencies and profiles', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vndbest-storage-'))
  try {
    for (const path of ['dist', 'desktop/bin/packages', 'node_modules/kept', '.shots', 'Profile']) {
      await mkdir(join(root, path), { recursive: true })
      await writeFile(join(root, path, 'keep'), 'data')
    }
    const preview = await cleanWorkspace(root)
    assert.equal(preview.length, 1)
    assert.equal(preview[0].bytes, 4)
    assert.equal(await readFile(join(root, 'dist/keep'), 'utf8'), 'data')
    await cleanWorkspace(root, { clean: true })
    await assert.rejects(readFile(join(root, 'dist/keep')), { code: 'ENOENT' })
    for (const path of ['desktop/bin/packages', 'node_modules/kept', '.shots', 'Profile']) assert.equal(await readFile(join(root, path, 'keep'), 'utf8'), 'data')
    assert.ok(cleanupTargets(root, { packages: true }).includes(join(root, 'desktop/bin')))
    await assert.rejects(validateTarget(root, root), /outside/)
    await assert.rejects(validateTarget(root, join(root, '..')), /outside/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('developer cleanup refuses junctions and linked ancestors without reading their contents', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vndbest-storage-'))
  const outside = await mkdtemp(join(tmpdir(), 'vndbest-kept-'))
  try {
    await writeFile(join(outside, 'keep'), 'untouched')
    await symlink(outside, join(root, 'dist'), process.platform === 'win32' ? 'junction' : 'dir')
    assert.equal((await directorySize(join(root, 'dist'))).bytes, 0)
    await assert.rejects(cleanWorkspace(root, { clean: true }), /Linked/)
    await assert.rejects(validateTarget(root, join(root, 'dist/keep')), /Linked/)
    assert.equal(await readFile(join(outside, 'keep'), 'utf8'), 'untouched')
  } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) }
})

test('developer storage command only accepts explicit flags and shared cache paths stay inventory-only', () => {
  assert.equal(parseArguments([]).clean, false)
  assert.deepEqual(parseArguments(['--clean', '--include-packages']), { clean: true, packages: true, json: false, help: false })
  assert.throws(() => parseArguments(['--path=C:/']), /supported/)
  const locations = cacheLocations({ GRADLE_USER_HOME: 'D:/gradle', NUGET_PACKAGES: 'D:/nuget' }, 'D:/home')
  assert.ok(locations.every(item => item.removable === false))
  assert.equal(locations.find(item => item.name === 'Gradle cache').path, resolve('D:/gradle', 'caches'))
})

test('cache inventory respects platform defaults and Playwright local installation', () => {
  const home = resolve('fixture-home'), root = resolve('fixture-workspace')
  const paths = platform => Object.fromEntries(cacheLocations({}, home, platform, root).map(item => [item.name, item.path]))
  assert.equal(paths('linux')['npm cache'], join(home, '.npm'))
  assert.equal(paths('linux')['Android SDK'], join(home, 'Android/Sdk'))
  assert.equal(paths('darwin')['Android SDK'], join(home, 'Library/Android/sdk'))
  assert.equal(paths('darwin')['Playwright browsers'], join(home, 'Library/Caches/ms-playwright'))
  assert.equal(paths('win32')['npm cache'], join(home, 'AppData/Local/npm-cache'))
  assert.equal(cacheLocations({PLAYWRIGHT_BROWSERS_PATH:'0'}, home, 'linux', root).find(item => item.name === 'Playwright browsers').path, join(root, 'node_modules/playwright-core/.local-browsers'))
})

test('cleanup keeps the installed WiX tool and refuses configured caches inside build output before deleting anything', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vndbest-storage-'))
  try {
    for (const path of ['dist', 'desktop/obj/wix-5.0.2', 'desktop/obj/Release']) {
      await mkdir(join(root, path), { recursive: true })
      await writeFile(join(root, path, 'keep'), 'data')
    }
    await assert.rejects(cleanWorkspace(root, {clean:true, env:{NUGET_PACKAGES:join(root,'desktop/obj/Release/nuget')}}), /preserved cache/)
    assert.equal(await readFile(join(root, 'dist/keep'), 'utf8'), 'data')
    await cleanWorkspace(root, {clean:true, env:{}})
    assert.equal(await readFile(join(root, 'desktop/obj/wix-5.0.2/keep'), 'utf8'), 'data')
    await assert.rejects(readFile(join(root, 'desktop/obj/Release/keep')), {code:'ENOENT'})
  } finally { await rm(root, { recursive: true, force: true }) }
})
