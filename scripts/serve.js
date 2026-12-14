import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { extname } from 'node:path'

const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html' }

export function serve(folder, port, prefix = '/') {
  const root = new URL('../' + folder + '/', import.meta.url)
  return createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    const file = path.slice(prefix.length) || 'index.html'
    try {
      if (!path.startsWith(prefix) || !/^[\w-]+\.[a-z]+$/.test(file)) throw Error()
      const data = await readFile(new URL(file, root))
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' }).end(data)
    } catch {
      res.writeHead(404).end()
    }
  }).listen(port, '127.0.0.1')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = serve('site', Number(process.env.PORT ?? 4173))
  server.on('listening', () => console.log('http://127.0.0.1:' + server.address().port))
}
