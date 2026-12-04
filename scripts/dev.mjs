import http from 'node:http';
import fs from 'node:fs/promises';
await import('./build.mjs');
const {default:worker} = await import('../dist/server/index.js');
const env = {...process.env};
try { for (const line of (await fs.readFile(new URL('../.env.local', import.meta.url),'utf8')).split('\n')) { const i=line.indexOf('='); if(i>0) env[line.slice(0,i)]=line.slice(i+1).trim(); } } catch {}
http.createServer(async(req,res)=>{
  try {
    const buffers=[]; for await(const part of req) buffers.push(part);
    const origin='http://'+req.headers.host;
    const request=new Request(origin+req.url,{method:req.method,headers:req.headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(buffers)})});
    const response=await worker.fetch(request,env,{});
    res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
  } catch { res.writeHead(500); res.end('Preview request failed'); }
}).listen(Number((process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:null)||process.env.PORT||3000),'0.0.0.0',()=>console.log('Pipeworks preview ready'));
