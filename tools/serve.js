// Tiny static file server for local development: `npm start` or `node tools/serve.js [port]`.
// ES modules do not load from file:// URLs in most browsers, so the app needs a server.
// Any static server works (python -m http.server, VS Code Live Server...); this one only
// exists so the project has no dependencies.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

// Only listens on 127.0.0.1: this is a development server, not something to expose on a network.
const host = '127.0.0.1';
const headers = (type) => ({ 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });

createServer(async (req, res) => {
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    // A malformed escape such as "/%E0%A4%A" would otherwise crash the server.
    res.writeHead(400, headers('text/plain')).end('Bad request');
    return;
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  // Refuse paths that try to escape the project folder (../../etc/passwd).
  if (!file.startsWith(normalize(root + sep)) && file !== normalize(root)) {
    res.writeHead(403, headers('text/plain')).end('Forbidden');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, headers(types[extname(file)] ?? 'application/octet-stream')).end(body);
  } catch {
    res.writeHead(404, headers('text/plain')).end('Not found');
  }
}).listen(port, host, () => console.log(`Network Toolkit on http://${host}:${port}/`));
