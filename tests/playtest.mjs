// Real-browser play test: serves the game, opens it at phone size, drives touch/mouse input like a player, plays a full run, checks the results and booth board.
// Run from a folder with puppeteer-core installed:  node playtest.mjs  (env: VW VH TAG)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer-core';
const ROOT='/downloads/tifo', SHOTS='/downloads/shots', PORT=8811;
const VW=Number(process.env.VW||390), VH=Number(process.env.VH||844), TAG=process.env.TAG||'', MODE=process.env.MODE||'patient';
fs.mkdirSync(SHOTS,{recursive:true});
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const server=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const f=path.join(ROOT,u==='/'?'/index.html':u);fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});r.end(d)})});
await new Promise(r=>server.listen(PORT,r));
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'],defaultViewport:{width:VW,height:VH,deviceScaleFactor:2,isMobile:true,hasTouch:true}});
const p=await b.newPage(); const errors=[];
p.on('pageerror',e=>errors.push('pageerror: '+e.message)); p.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text())}); p.on('requestfailed',r=>errors.push('requestfailed: '+r.url()));
await p.goto(`http://localhost:${PORT}/`,{waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,1800));
await p.screenshot({path:`${SHOTS}/c1-title${TAG}.png`});
await p.click('#startBtn');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
await sleep(350); await p.screenshot({path:`${SHOTS}/c2-opening${TAG}.png`});
await sleep(700); await p.screenshot({path:`${SHOTS}/c2b-opening${TAG}.png`});
const BX=Math.round(VW/2), BY=Math.round(VH-Math.min(VW*0.2,80)-Math.max(24,VH*0.03));
const LX=Math.round(VW*0.2), RX=Math.round(VW*0.8), LY=Math.round(VH*0.5);
const get=()=>p.evaluate(()=>{const g=window.__clutch;const s=g.snapshot();return {...s,threats:s.threats.map(t=>({id:t.id,lane:t.lane,real:t.real,revealed:t.revealed,done:t.done,age:g.time-t.born,tele:t.tele})),canHold:g.canHold,holding:g.holding}});
let holding=false, shots={threat:false,clutch:false,hold:false,fake:false}, tapped=new Set();
const t0=Date.now(); let lastRound=-1;
for(;;){
  const s=await get();
  if(s.phase==='over') break;
  if(s.round!==lastRound){lastRound=s.round;}
  if(s.phase==='play'){
    let acted=false;
    for(const t of s.threats){ if(t.done||tapped.has(t.id)) continue;
      const rv=t.tele*0.55;
      const go = MODE==='idle'?false : t.real && t.age>=rv+0.12 ;
      if(!shots.threat && t.age>t.tele*0.4){ await p.screenshot({path:`${SHOTS}/c3-threat${TAG}.png`}); shots.threat=true; }
      if(!shots.fake && !t.real && t.revealed){ await p.screenshot({path:`${SHOTS}/c4-fake${TAG}.png`}); shots.fake=true; }
      if(go){ if(holding){await p.mouse.up();holding=false;} await p.touchscreen.tap(t.lane<0?LX:RX,LY); tapped.add(t.id); acted=true; break; }
    }
    if(!acted && !holding && s.stun<=0){ await p.mouse.move(BX,BY); await p.mouse.down(); holding=true; if(!shots.hold && s.progress>0.15){} }
    if(holding && !shots.hold && s.progress>0.3){ await p.screenshot({path:`${SHOTS}/c5-defuse${TAG}.png`}); shots.hold=true; }
  }
  await sleep(40);
  if(Date.now()-t0>170000){errors.push('loop timeout');break;}
}
if(holding){await p.mouse.up();holding=false;}
await sleep(500); await p.screenshot({path:`${SHOTS}/c6-end${TAG}.png`});
await sleep(2800);
const res=await p.evaluate(()=>({resultsVisible:!document.getElementById('results').hidden,title:document.getElementById('resultTitle').textContent,score:document.getElementById('finalScore').textContent,stats:document.getElementById('finalStats').textContent}));
await p.screenshot({path:`${SHOTS}/c7-results${TAG}.png`});
await p.click('#arcadeName'); await p.type('#arcadeName','QSM'); await p.click('#saveBtn'); await sleep(300);
const board=await p.$$eval('#board li',ls=>ls.map(l=>l.textContent.trim()));
await p.screenshot({path:`${SHOTS}/c8-board${TAG}.png`});
await p.click('#againBtn'); await sleep(500);
const replay=await p.evaluate(()=>({hidden:document.getElementById('results').hidden,phase:window.__clutch.phase,score:window.__clutch.score}));
console.log(JSON.stringify({res,board,replay,errors,shots,secs:Math.round((Date.now()-t0)/1000)},null,1));
await b.close(); server.close();
