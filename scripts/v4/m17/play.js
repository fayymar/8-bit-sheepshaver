// Запуск Web-версии СТРИГАЛЬ на этом компьютере: node play.js [--no-open]. Ничего не устанавливает и наружу не отвечает.
// Порт постоянный: сейв браузера привязан к адресу, на другом порту прогресс не был бы виден.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = 8147, HOST = '127.0.0.1', URL_ = `http://${HOST}:${PORT}/`;
const root = path.join(__dirname, 'game');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const open = () => { if (!process.argv.includes('--no-open')) spawn('cmd', ['/c', 'start', '', URL_], { stdio: 'ignore', detached: true }).unref(); };

const server = http.createServer((q, s) => {
  const deny = code => { s.writeHead(code); s.end(); };
  if (q.method !== 'GET' && q.method !== 'HEAD') return deny(405);
  let name;
  try { name = decodeURIComponent(q.url.split('?')[0]); } catch { return deny(400); }
  if (name === '/strigal-alive') { s.writeHead(200); return s.end('strigal'); }
  let file = path.join(root, name.endsWith('/') ? name + 'index.html' : name);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return deny(404);
  const head = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  // рядом с большими файлами лежат сжатые копии
  const accepts = String(q.headers['accept-encoding'] || '');
  for (const [ext, coding] of [['.br', 'br'], ['.gz', 'gzip']])
    if (new RegExp(`\\b${coding}\\b`).test(accepts) && fs.existsSync(file + ext)) { file += ext; head['Content-Encoding'] = coding; break; }
  head['Content-Length'] = fs.statSync(file).size;
  s.writeHead(200, head);
  if (q.method === 'HEAD') return s.end();
  fs.createReadStream(file).pipe(s);
});
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') { console.log('Не получилось запустить: ' + e.code); process.exitCode = 1; return; }
  // вторая копия не нужна: если порт держит эта же игра, просто открываем её
  http.get(URL_ + 'strigal-alive', r => {
    let t = ''; r.on('data', d => t += d); r.on('end', () => {
      if (t === 'strigal') { console.log('Игра уже запущена, открываю её в браузере.'); open(); }
      else { console.log(`Порт ${PORT} занят другой программой. Закройте её и запустите снова.`); process.exitCode = 1; }
    });
  }).on('error', () => { console.log(`Порт ${PORT} занят другой программой.`); process.exitCode = 1; });
});
if (!fs.existsSync(path.join(root, 'index.html'))) { console.log('Рядом нет папки game. Распакуйте архив целиком.'); process.exit(1); }
server.listen(PORT, HOST, () => { console.log(`СТРИГАЛЬ: ${URL_}\nНе закрывайте это окно, пока играете. Чтобы закончить, закройте его.`); open(); });
