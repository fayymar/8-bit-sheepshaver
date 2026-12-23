// Статический сервер для Web-сборки: node serve.js <dir> [port]
const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon' };
function serve(dir, port = 0) {
  const root = path.resolve(dir);
  const server = http.createServer((q, s) => {
    const url = q.url.split('?')[0];
    let f = path.join(root, decodeURIComponent(url));
    if (url.endsWith('/')) f = path.join(f, 'index.html');
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(s);
  });
  return new Promise((ok, no) => { server.on('error', no); server.listen(port, '127.0.0.1', () => ok(server)); });
}
module.exports = serve;
if (require.main === module) serve(process.argv[2], Number(process.argv[3] || 8099)).then(s => console.log('http://127.0.0.1:' + s.address().port + '/'));
