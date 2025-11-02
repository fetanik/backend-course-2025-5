const { Command } = require('commander');
const http = require('http');
const fs = require('fs');
const path = require('path');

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

// Мінімальний веб-сервер (перевірка Частини 1)
const server = http.createServer((req, res) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(`Server is running.\nMethod: ${req.method}\nURL: ${req.url}\nCache: ${cacheDir}\n`);
});

server.listen(port, host, () => {
  console.log(`Server listening at http://${host}:${port}`);
  console.log(`Cache directory: ${cacheDir}`);
});