// The tests run in a real Phurmur, from a copy of its repository. See README.md.
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const phurmur = process.cwd()
const own = fileURLToPath(new URL('..', import.meta.url))
const { zipSync } = createRequire(join(phurmur, 'package.json'))('fflate')
const { testForum } = await import(pathToFileURL(join(phurmur, 'test', 'helpers.ts')))

const packed = ['phurmur.json', 'index.js', 'assets', 'languages', 'migrations']
const files = readdirSync(own, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name).slice(own.length)).filter((f) => packed.includes(f.split('/')[0]))

/** A forum with this extension turned on. */
export async function start(settings) {
  const f = await testForum()
  const { id } = JSON.parse(readFileSync(join(own, 'phurmur.json'), 'utf8'))
  await f.admin.upload('/admin/extensions/install', zipSync(Object.fromEntries(files.map((name) => [name, new Uint8Array(readFileSync(join(own, name)))]))))
  if (settings) await f.admin.post(`/admin/extensions/${id}/settings`, settings)
  await f.admin.post(`/admin/extensions/${id}/on`, {})
  return f
}

/** Every text in index.js and phurmur.json that languages/<code>.json has to have. */
export function texts() {
  const code = readFileSync(join(own, 'index.js'), 'utf8')
  const found = [...code.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g), ...code.matchAll(/\btn\('(?:[^'\\]|\\.)*', '((?:[^'\\]|\\.)*)'/g), ...code.matchAll(/\b(?:label|name|description|default): '([A-Z](?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
  const singles = [...code.matchAll(/\btn\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
  const manifest = JSON.parse(readFileSync(join(own, 'phurmur.json'), 'utf8'))
  return [...new Set([...found, ...singles, manifest.name, manifest.description, ...manifest.settings.flatMap((s) => [s.label, s.help].filter(Boolean))])].filter(Boolean)
}
export const language = (code) => JSON.parse(readFileSync(join(own, 'languages', `${code}.json`), 'utf8'))
