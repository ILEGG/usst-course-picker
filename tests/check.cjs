// node tests/check.cjs [path to Chrome or Edge]
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawnSync} = require('node:child_process');
const os = require('node:os');
const browser = process.argv[2] || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(f=>fs.existsSync(f));
if (!browser) throw Error('Please specify browser executable.');
const personal=process.argv[3]==='personal';
const here = path.resolve(__dirname,personal?'../准点选课-个人版/assets':'../extension');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'usst-test-'));
const html = fs.readFileSync(path.join(here,'demo.html'),'utf8')
  .replace('<meta charset="utf-8">','<meta charset="utf-8"><base href="'+pathToFileURL(here).href+'/">')
  .replace('<script src="panel.js">','<script>const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(opts){window.ui=attach.call(this,opts);return window.ui}</script><script src="panel.js">')
  .replace('</html>','<script>'+fs.readFileSync(path.join(__dirname,({personal:'personal.js',queue:'queue.js',watch:'watch.js',refresh:'refresh.js',exchange:'exchange.js',confirm:'confirm.js'})[process.argv[3]] || 'scenarios.js'),'utf8')+'</script></html>');
const file = path.join(dir,'test.html');
fs.writeFileSync(file,html);
const r = spawnSync(browser,['--headless=new','--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--disable-gpu','--user-data-dir='+path.join(dir,'profile'),
  '--virtual-time-budget=160000','--dump-dom',pathToFileURL(file).href],
  {encoding:'utf8',windowsHide:true,timeout:45000});
if (r.error) throw r.error;
const out = r.stdout.match(/<pre id="tests">([^<]*)<\/pre>/)?.[1];
console.log(out || 'Browser test did not finish',r.status);
if (!out?.endsWith('PASS')) {
  console.error(r.stderr.slice(-900),r.stdout.slice(-550));
  process.exitCode=1;
}
