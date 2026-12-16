import { readdirSync, readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'

const root = new URL('../', import.meta.url)
let checked = 0
for (const path of readdirSync(new URL('src/', root), { recursive: true }).filter(path => path.endsWith('.vue'))) {
  const filename = `src/${path}`
  const { descriptor, errors } = parse(readFileSync(new URL(filename, root), 'utf8'), { filename })
  if (errors.length) throw new Error(`${filename}: ${errors.join('\n')}`)
  const bindings = descriptor.script || descriptor.scriptSetup ? compileScript(descriptor, { id: filename }).bindings : {}
  if (descriptor.template) {
    const result = compileTemplate({ id: filename, filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } })
    if (result.errors.length) throw new Error(`${filename}: ${result.errors.join('\n')}`)
  }
  checked++
}
console.log(`Vue SFC compilation: ${checked} components passed`)
