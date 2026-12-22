const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(process.argv[2]);
const mt={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm','.data':'application/octet-stream','.css':'text/css','.png':'image/png','.ico':'image/x-icon'};
http.createServer((q,s)=>{let f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(f.endsWith(path.sep))f+='index.html';if(!f.startsWith(root)||!fs.existsSync(f)){s.writeHead(404);return s.end();}
s.writeHead(200,{'Content-Type':mt[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s);}).listen(8099,'127.0.0.1',()=>console.log('listening'));
