// Кандидат сборки: node scripts/v4/m17/package.js <папка win-сборки> <папка web-сборки> <куда> <версия>
// Обе сборки должны быть из одного чистого коммита. Ничего не удаляет и не публикует.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const [win, web, out, version] = process.argv.slice(2);
const repo = path.resolve(__dirname, '../../..');
const facts = dir => Object.fromEntries(fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => /^\w+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const a = facts(win), b = facts(web);
for (const [n, f] of [['win', a], ['web', b]]) if (f.uncommitted_files !== '0' || f.build_exit !== '0' || f.target !== n) throw new Error(n + ': not a clean build');
if (a.commit !== b.commit) throw new Error('builds are from different commits');
if (fs.existsSync(out)) throw new Error('already exists: ' + out);
fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(win, 'win'), path.join(out, 'Windows'), { recursive: true, filter: f => !/DoNotShip|DontShip/.test(f) });
fs.cpSync(path.join(web, 'web'), path.join(out, 'Web/game'), { recursive: true });
for (const f of ['play.js', 'START-WEB.cmd']) fs.copyFileSync(path.join(__dirname, f), path.join(out, 'Web', f));
fs.copyFileSync(path.join(repo, 'unity/Assets/StreamingAssets/CREDITS.txt'), path.join(out, 'CREDITS.txt'));
const settings = fs.readFileSync(path.join(repo, 'unity/ProjectSettings/ProjectSettings.asset'), 'utf8');
const field = n => settings.match(new RegExp(`^  ${n}: (.*)$`, 'm'))[1].trim();
fs.writeFileSync(path.join(out, 'README.txt'), '\uFEFF' + fs.readFileSync(path.join(__dirname, 'README.txt'), 'utf8').replaceAll('{VERSION}', version).replace('{COMPANY}', field('companyName') + '\\' + field('productName'))
  .replace('{LIMITS}', fs.readFileSync(path.join(__dirname, 'LIMITS.txt'), 'utf8').trimEnd()).replace(/\r?\n/g, '\r\n'));
const sizes = {};
for (const f of fs.readdirSync(path.join(out, 'Web/game/Build'))) {
  const p = path.join(out, 'Web/game/Build', f), raw = fs.readFileSync(p);
  const br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }), gz = zlib.gzipSync(raw, { level: 9 });
  if (!zlib.brotliDecompressSync(br).equals(raw) || !zlib.gunzipSync(gz).equals(raw)) throw new Error('compression check failed: ' + f);
  fs.writeFileSync(p + '.br', br); fs.writeFileSync(p + '.gz', gz);
  sizes[f] = [raw.length, br.length, gz.length];
}
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } })(out);
const sum = i => Object.values(sizes).reduce((s, x) => s + x[i], 0);
const lines = [`version=${version}`, `commit=${a.commit}`, `unity=${a.unity}`, `urp=${a.urp}`, `balance=${a.balance}`, `schema=${a.schema}`, `web_bytes_raw=${sum(0)}`, `web_bytes_brotli=${sum(1)}`, `web_bytes_gzip=${sum(2)}`, `files=${files.length}`, '',
  ...files.map(f => `${crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').toUpperCase()}  ${fs.statSync(f).size}  ${path.relative(out, f).replaceAll('\\', '/')}`)];
fs.writeFileSync(path.join(out, 'MANIFEST.txt'), lines.join('\r\n') + '\r\n');
console.log(lines.slice(0, 10).join('\n')); console.log(sizes);
