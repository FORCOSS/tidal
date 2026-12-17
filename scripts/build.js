import { copyFile, mkdir, writeFile } from 'node:fs/promises'

const out = new URL('../dist/', import.meta.url)
await mkdir(out, { recursive: true })
for (const name of ['index.html', 'style.css', 'mark.svg', 'main.js', 'field.js', 'world.js', 'audio.js']) {
  await copyFile(new URL('../site/' + name, import.meta.url), new URL(name, out))
}
await copyFile(new URL('../LICENSE', import.meta.url), new URL('LICENSE.txt', out))
await writeFile(new URL('.nojekyll', out), '')
