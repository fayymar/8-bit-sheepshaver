const {spawn}=require('child_process'),fs=require('fs');
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ch=spawn(edge,['--headless=new','--remote-debugging-port=9333','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist','--user-data-dir='+process.env.TEMP+'\\edge_cdp','--window-size=800,600','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let tabs;for(let i=0;i<30;i++){try{tabs=await (await fetch('http://127.0.0.1:9333/json')).json();if(tabs.length)break}catch(e){}await sleep(500)}
 const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const send=(m,p={})=>new Promise(r=>{const i=++id;const h=e=>{const d=JSON.parse(e.data);if(d.id===i){ws.removeEventListener('message',h);r(d.result)}};ws.addEventListener('message',h);ws.send(JSON.stringify({id:i,method:m,params:p}))});
 const logs=[];ws.addEventListener('message',e=>{const d=JSON.parse(e.data);if(d.method==='Runtime.consoleAPICalled')logs.push(d.params.type+': '+d.params.args.map(a=>a.value||a.description).join(' '));if(d.method==='Runtime.exceptionThrown')logs.push('EXC: '+JSON.stringify(d.params.exceptionDetails.text))});
 await send('Runtime.enable');await send('Page.enable');await send('Page.navigate',{url:'http://127.0.0.1:8099/index.html'});
 const t0=Date.now();let ok=false;while(Date.now()-t0<120000){if(logs.some(l=>l.includes('SMOKE_OK'))){ok=true;break}await sleep(1000)}
 console.log('elapsed_s',Math.round((Date.now()-t0)/1000),'ok',ok);
 const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('logs/web_run.png',Buffer.from(shot.data,'base64'));
 console.log(logs.filter(l=>/SMOKE|rror|EXC|WebGL/i.test(l)).slice(0,10).join('\n'));
 ch.kill();process.exit(0);
})();
