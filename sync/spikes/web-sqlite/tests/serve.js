// node serve.js <dist folder> <port>. Also serves this folder's files, /seed.json and prints what a page POSTs to /report.
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css' };
http.createServer((req, res) => {
  if (req.method === 'POST') { let body = ''; req.on('data', d => (body += d)); req.on('end', () => { console.log(body); res.end(); }); return; }
  const url = req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0];
  if (url === '/seed.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(require('./seed').seed)); }
  const own = path.join(__dirname, path.basename(url));
  const file = fs.existsSync(path.join(root, path.normalize(url))) ? path.join(root, path.normalize(url)) : own;
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(Number(process.argv[3]), '127.0.0.1');
