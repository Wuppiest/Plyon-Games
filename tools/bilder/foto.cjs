// Aufnahmen für bau.cjs aus Spielen mit assets/welt.js: node tools/bilder/foto.cjs <name> <h|q> [ziel.jpg], landet sonst in roh/.
// Spiele mit party.js laufen von selbst los, andere brauchen vor: () => {…} (Spiel starten und hinstellen).
// Vorher im Hauptordner: python3 -m http.server 8170. Die Szenen (Figuren hinstellen, [Kamera, Blick]) stehen in szenen.cjs. KEIM=11 baut eine andere Strecke.
const {chromium}=require('playwright');const fs=require('fs');
const SZ=require('./szenen.cjs');
(async()=>{const [,,name,art,ziel]=process.argv,s=SZ[name],g=s.spiel,[b,h]=art==='h'?[840,1260]:[1680,945];
const br=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const c=await br.newContext({viewport:{width:b,height:h},deviceScaleFactor:1});const p=await c.newPage();p.on('pageerror',e=>console.log('FEHLER',e.message.slice(0,200)));
await p.goto('http://127.0.0.1:8170/games/'+g+'.html');await p.waitForSelector('.sp-start .haupt',{timeout:30000});
if(s.vor){await p.evaluate(f=>{const e=W.bild;window.echt=e;eval('('+f+')')()},s.vor.toString());await p.waitForTimeout(s.warte??1200)}else{await p.evaluate(([e])=>{const G=Party.da,W=G.W,echt=W.bild;G.test.auto=true;Spiel.da.eile=e;window.echt=echt;W.bild=()=>{}},[4]);await p.click('.sp-start .haupt');await p.evaluate(([r,k])=>{Party.da.max=9;Party.da.test.runde(r,k)},[s.runde??1,s.keim??+(process.env.KEIM??7)]);
await p.waitForFunction(t=>Party.da.phase==='lauf'&&Party.da.t>=t,s.t??3,{timeout:50000,polling:10});}
await p.addStyleTag({content:'.sp,.sp *,.schweb,body>*:not(canvas){visibility:hidden!important}'});
await p.evaluate(([f,art])=>{const G=window.Party?.da??{},W=G.W??(0,eval)('W'),k=W.kamera;Spiel.da.eile=0;G.demo=true;W.S.traverse(o=>{if(o.isSprite||o.name==='ziele')Object.defineProperty(o,'visible',{get:()=>false,set(){}})});W.wackeln=()=>{};W.schweb=()=>{};const o=eval('('+f+')')(G,W,art);W.kamera=()=>k.call(W,0,o[0],o[1]);W.zoom(o[2]??1);W.zoom=()=>{};if(o[3])W.folge(...o[3]);W.folge=()=>{};W.springe();const e=window.echt;W.bild=dt=>e.call(W,dt)},[s[art].toString(),art]);
await p.waitForTimeout(3500);await p.screenshot({path:ziel??`${__dirname}/roh/${name}-${art}.jpg`,type:'jpeg',quality:94});await br.close()})().catch(e=>{console.log('ABBRUCH',e.message.slice(0,300));process.exit(1)})
