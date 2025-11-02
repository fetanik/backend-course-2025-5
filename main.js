const { Command } = require('commander');
const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const superagent = require('superagent');

// CLI обов'язкові параметри
const program = new Command();
program
  .requiredOption('-h, --host <host>', 'Server host')
  .requiredOption('-p, --port <port>', 'Server port')
  .requiredOption('-c, --cache <dir>', 'Cache directory');
program.parse(process.argv);

const { host, port, cache } = program.opts();

// готуємо теку кешу
const cacheDir = path.resolve(process.cwd(), cache);
if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

// дістаємо код зі шляху, рівно 3 цифри
function codeFromUrl(u) {
  const c = (u || '/').slice(1);
  return /^\d{3}$/.test(c) ? c : null;
}

// HTTP-сервер, підтримуємо GET / PUT / DELETE
const server = http.createServer(async (req, res) => {
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) {
    res.statusCode = 405; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Method Not Allowed'); return;
  }

  const code = codeFromUrl(req.url);
  if (!code) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Not Found'); return; }

  const filePath = path.join(cacheDir, `${code}.jpg`);

  if (req.method === 'GET') {
    // 1) спроба з кешу
    try {
      const img = await fsp.readFile(filePath);
      res.statusCode = 200; res.setHeader('Content-Type', 'image/jpeg'); res.end(img); return;
    } catch (e) {
      if (!e || e.code !== 'ENOENT') { res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Internal Server Error'); return; }
    }
    // 2) якщо нема тоді тягнемо з http.cat і кешуємо
    try {
      const r = await superagent.get(`https://http.cat/images/${code}.jpg`).responseType('arraybuffer');
      const img = Buffer.from(r.body);
      await fsp.writeFile(filePath, img);
      res.statusCode = 200; res.setHeader('Content-Type', 'image/jpeg'); res.end(img);
    } catch {
      res.statusCode = 404; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Not Found');
    }
    return;
  }

  if (req.method === 'PUT') {
    // приймаємо тіло та зберігаємо
    const chunks = [];
    req.on('data', (ch) => chunks.push(ch));
    req.on('end', async () => {
      try {
        await fsp.writeFile(filePath, Buffer.concat(chunks));
        res.statusCode = 201; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Created');
      } catch {
        res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Internal Server Error');
      }
    });
    req.on('error', () => { res.statusCode = 400; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Bad Request'); });
    return;
  }

  if (req.method === 'DELETE') {
    // видаляємо з кешу
    try {
      await fsp.unlink(filePath);
      res.statusCode = 200; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('OK');
    } catch (e) {
      if (e && e.code === 'ENOENT') { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Not Found'); }
      else { res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Internal Server Error'); }
    }
  }
});

// запуск 
server.listen(Number(port), host, () => {
  console.log(`Server listening at http://${host}:${port}`);
  console.log(`Cache directory: ${cacheDir}`);
});
