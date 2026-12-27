import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../dist');
const port=Number(process.env.PORT || 4173);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.glb':'model/gltf-binary','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  try {
    const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const path=resolve(root,'.'+(name==='/'?'/index.html':name));
    if(!path.startsWith(root+sep)){res.writeHead(403);res.end('Forbidden');return;}
    if(!(await stat(path)).isFile())throw new Error('Not a file');
    const data=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(data);
  } catch {res.writeHead(404,{'Content-Type':'text/plain'});res.end('Not found. Ensure the dist folder exists beside tools.');}
});
server.on('error',error=>{console.error('Could not start the local game server:',error.message);console.error('Close any existing server on port '+port+', or set PORT to another free port.');process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>{
  const url=`http://localhost:${port}/`;
  console.log(`\nRIFT//RUNNER — Fracture Circuit\n\nOpen ${url}\n\nKeep this window open while playing. Press Ctrl+C to stop.\n`);
  if(process.argv.includes('--open')){
    const command=process.platform==='win32'?'cmd':process.platform==='darwin'?'open':'xdg-open';
    const args=process.platform==='win32'?['/c','start','',url]:[url];
    const child=spawn(command,args,{stdio:'ignore'});child.on('error',()=>console.log('Open the URL above in your browser.'));child.unref();
  }
});
