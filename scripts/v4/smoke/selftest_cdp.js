// Проверяет, что cdp_smoke.js падает там, где должен: node selftest_cdp.js <рабочая папка>
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = process.argv[2];
if (!root) { console.error('usage: selftest_cdp.js <workDir>'); process.exit(2); }
const start = 'console.log("SMOKE_START unity=X platform=WebGLPlayer pipeline=UniversalRenderPipelineAsset verts=1");';
const ok = 'console.log("SMOKE_OK frames=120");';
const cases = [
  ['pass', start + ok, 0],
  ['no_ok', start, 1],
  ['no_start', ok, 1],
  ['wrong_version', (start + ok).replace('unity=X', 'unity=Y'), 1],
  ['wrong_platform', (start + ok).replace('WebGLPlayer', 'WindowsPlayer'), 1],
  ['wrong_pipeline', (start + ok).replace('UniversalRenderPipelineAsset', 'builtin'), 1],
  ['console_error', start + 'console.error("boom");' + ok, 1],
  ['exception', start + 'setTimeout(()=>{throw new Error("boom")});' + ok, 1],
  ['missing_file', start + ok + '</script><script src="nope.js">', 1],
];
const checker = path.join(__dirname, 'cdp_smoke.js');
let bad = 0;
const check = (name, status, want) => {
  if (status !== want) bad++;
  console.log(`${status === want ? 'PASS' : 'FAIL'} ${name}: exit ${status}, expected ${want}`);
};
for (const [name, js, want] of cases) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><link rel="icon" href="data:,"><script>${js}</script>`);
  check(name, spawnSync(process.execPath, [checker, dir, 'X', path.join(dir, 'out'), '8']).status, want);
}
check('missing_build', spawnSync(process.execPath, [checker, path.join(root, 'missing'), 'X', path.join(root, 'out')]).status, 2);
process.exit(bad ? 1 : 0);
