const { Command } = require('commander');
const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const superagent = require('superagent');

const program = new Command();

program
  .requiredOption('-h, --host <host>', 'Server host (required)')
  .requiredOption('-p, --port <port>', 'Server port (required)', (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0 || n > 65535) throw new Error('Invalid port');
    return n;
  })
  .requiredOption('-c, --cache <dir>', 'Cache directory (required)');

program.parse(process.argv);

const { host, port, cache } = program.opts();

// Гарантуємо, що тека кешу існує
const cacheDir = path.resolve(process.cwd(), cache);
if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
}

function getCodeFromUrl(urlPath) {
  const code = (urlPath || '').replace(/^\/+/, '');
  if (!/^\d{3}$/.test(code)) return null;
  return code;
}

const server = http.createServer(async (req, res) => {
  const code = getCodeFromUrl(req.url);

  // Дозволені методи: GET, PUT, DELETE; інші — 405
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method Not Allowed');
    return;
  }

  if (!code) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not Found');
    return;
  }

  const filePath = path.join(cacheDir, `${code}.jpg`);

  if (req.method === 'GET') {
    try {
      // 1) спроба читання з кешу
      const data = await fsp.readFile(filePath);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/jpeg');
      res.end(data);
      return;
    } catch (err) {
      if (!(err && err.code === 'ENOENT')) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Internal Server Error');
        return;
      }
      // 2) якщо в кеші немає — тягнемо з http.cat
      try {
        const url = `https://http.cat/images/${code}.jpg`;
        const resp = await superagent
          .get(url)
          .ok((r) => r.status === 200)
          .responseType('arraybuffer');

        const img = Buffer.from(resp.body);
        // 3) зберігаємо в кеш
        await fsp.writeFile(filePath, img);

        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/jpeg');
        res.end(img);
      } catch {
        // помилка або 404 на http.cat → повертаємо 404
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Not Found');
      }
      return;
    }
  }

  if (req.method === 'PUT') {
    try {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', async () => {
        const buffer = Buffer.concat(chunks);
        await fsp.writeFile(filePath, buffer);
        res.statusCode = 201; // Created
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Created');
      });
      req.on('error', () => {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Bad Request');
      });
    } catch {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Internal Server Error');
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      await fsp.unlink(filePath);
      res.statusCode = 200; // OK
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('OK');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Not Found');
      } else {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Internal Server Error');
      }
    }
    return;
  }
});

server.listen(port, host, () => {
  console.log(`Server listening at http://${host}:${port}`);
  console.log(`Cache directory: ${cacheDir}`);
});
