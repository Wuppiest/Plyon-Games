// Kleine Verwaltungsseite unter /admin
export default `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plyon Verwaltung</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#f3e9d2;font:16px/1.5 system-ui,sans-serif}main{max-width:760px;margin:auto;padding:24px 16px 60px}
h1{font-size:24px;margin:0 0 16px}input,button{font:inherit;min-height:44px;padding:0 14px;border:2px solid #2c3b69;background:#161d37;color:inherit}button{cursor:pointer}button:hover{border-color:#6fe8d5}
button.red{border-color:#a8423c}form,.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}input{flex:1;min-width:200px}ul{list-style:none;padding:0}li{border-top:2px solid #2c3b69;padding:14px 0}
li p{margin:4px 0 10px;white-space:pre-line;overflow-wrap:anywhere}small{color:#a3aecb}.warn{color:#ff9d8f}[hidden]{display:none!important}
</style><main><h1>Plyon Verwaltung</h1>
<form id="login"><input id="key" type="password" placeholder="Admin-Passwort" autocomplete="current-password" aria-label="Admin-Passwort"><button>Anmelden</button></form>
<div id="tools" class="row" hidden><button id="acc">Accounts</button><button id="all">Alle Kommentare</button><button id="rep">Gemeldete</button><button id="bug">Probleme</button><button id="pts">Bestenlisten</button><button id="bak">Sicherungen</button></div>
<p id="msg" role="status"></p><ul id="list"></ul><button id="more" hidden>Ältere laden</button></main>
<script>
const $=i=>document.getElementById(i);let key='',last=0,next=null;
async function api(p,method='GET',body){const r=await fetch('/api/admin/'+p,{method,headers:{authorization:'Bearer '+key,...(body&&{'content-type':'application/json'})},body:body&&JSON.stringify(body)});const j=await r.json();if(!r.ok)throw new Error(j.error);return j}
const run=f=>async e=>{e&&e.preventDefault();$('msg').textContent='';try{await f(e)}catch(x){$('msg').textContent=x.message}};
function item(c){const li=document.createElement('li'),h=document.createElement('strong'),s=document.createElement('small'),p=document.createElement('p'),d=document.createElement('div');
h.textContent=c.name+' ';s.textContent=c.game+' · '+new Date(c.at).toLocaleString('de');p.textContent=c.text;d.className='row';
const del=document.createElement('button');del.textContent='Löschen';del.className='red';del.onclick=run(async()=>{if(!confirm('Kommentar von '+c.name+' endgültig löschen?'))return;await api('comments/'+c.id,'DELETE');li.remove()});d.append(del);
if(c.reports||c.hidden){const w=document.createElement('span');w.className='warn';w.textContent=c.reports+'× gemeldet'+(c.hidden?', ausgeblendet':'');const ok=document.createElement('button');ok.textContent='In Ordnung, anzeigen';ok.onclick=run(async()=>{await api('comments/'+c.id,'POST');w.remove();ok.remove()});d.append(ok,w)}
li.append(h,s,p,d);return li}
const el=(t,p,...k)=>{const n=Object.assign(document.createElement(t),p);n.append(...k);return n},file=(d,day)=>{const a=el('a',{href:URL.createObjectURL(new Blob([JSON.stringify(d,null,1)],{type:'application/json'})),download:'plyon-sicherung-'+day+'.json'});a.click()};
function points(s){const li=el('li',{},el('strong',{textContent:s.name+' '}),el('small',{textContent:s.game+(s.mode?' ('+s.mode+')':'')+' · '+new Date(s.at).toLocaleString('de')}),el('p',{textContent:s.pts<0?(-s.pts/1000).toLocaleString('de')+' Sekunden':s.pts.toLocaleString('de')}));
li.append(el('div',{className:'row'},el('button',{className:'red',textContent:'Löschen',onclick:run(async()=>{if(!confirm('Eintrag von '+s.name+' löschen?'))return;await api('scores/'+s.id,'DELETE');li.remove()})})));return li}
const bugText=b=>b.game+' ('+new Date(b.at).toLocaleString('de')+')\\n'+b.text+'\\n'+b.info;
function count(n){$('bug').textContent='Probleme'+(n?' ('+n+')':'')}
async function bugs(){let l=await api('bugs');count(l.length);$('more').hidden=true;$('list').replaceChildren();if(!l.length){$('msg').textContent='Keine offenen Meldungen.';return}
$('list').append(el('li',{},el('div',{className:'row'},el('button',{textContent:'Liste kopieren',onclick:run(async()=>{await navigator.clipboard.writeText(l.map(bugText).join('\\n\\n'));$('msg').textContent='Kopiert.'})}))),
...l.map(b=>{const li=el('li',{},el('strong',{textContent:b.game+' '}),el('small',{textContent:new Date(b.at).toLocaleString('de')}),el('p',{textContent:b.text}),el('p',{},el('small',{textContent:b.info})),
el('div',{className:'row'},el('button',{textContent:'Erledigt',onclick:run(async()=>{await api('bugs/'+b.id,'DELETE');li.remove();l=l.filter(x=>x!==b);count(l.length)})})));return li}))}
async function board(before){const l=await api('scores?before='+(before||''));if(!before)$('list').replaceChildren();$('list').append(...l.map(points));last=l.length?l[l.length-1].id:0;$('more').hidden=l.length<100;next=()=>board(last);if(!before&&!l.length)$('msg').textContent='Noch keine Einträge.'}
async function saves(now){const l=await api('backups',now?'POST':'GET');$('more').hidden=true;$('list').replaceChildren(el('li',{},el('p',{textContent:'Jeden Tag wird automatisch gesichert, 14 Tage lang. Die Sicherungen liegen auch bei Cloudflare. Lad dir ab und zu eine herunter, dann hast du sie auch woanders. Darin stehen auch Namen und E-Mail-Adressen aller Accounts, gib sie also nicht weiter.'}),el('div',{className:'row'},el('button',{textContent:'Jetzt sichern',onclick:run(()=>saves(true))}))),
...l.map(b=>el('li',{},el('strong',{textContent:new Date(b.at).toLocaleString('de')}),el('p',{textContent:b.info}),el('div',{className:'row'},el('button',{textContent:'Herunterladen',onclick:run(async()=>file(await api('backups/'+b.day),b.day))}),
el('button',{textContent:'Fehlendes zurückholen',onclick:run(async()=>{if(!confirm('Alles zurückholen, was seit dieser Sicherung fehlt? Auch Kommentare, die inzwischen gelöscht wurden, tauchen dann wieder auf.'))return;await api('backups/'+b.day,'POST');$('msg').textContent='Zurückgeholt.'})})))))}
const act=(textContent,f,red)=>el('button',{textContent,className:red?'red':'',onclick:run(f)});
function person(a){const li=el('li'),post=async b=>{const r=await api('accounts/'+a.id,'POST',b);Object.assign(a,r,{banned:!!r.ban});draw();return r};
function draw(){li.replaceChildren(el('strong',{textContent:a.nick+' '}),el('small',{textContent:(a.op?'Operator · ':'')+(a.banned?'gesperrt · ':'')+'ID '+a.gid}),el('p',{textContent:a.first+' '+a.last+'\\n'+a.email+'\\nDabei seit '+new Date(a.at).toLocaleDateString('de')}),
el('div',{className:'row'},act(a.op?'Operator-Rechte wegnehmen':'Zum Operator machen',async()=>{if(confirm(a.op?a.nick+' die Operator-Rechte wegnehmen?':a.nick+' zum Operator machen? Der Account sieht dann alle Namen und E-Mail-Adressen und kann Accounts sperren und löschen.'))await post({op:!a.op})}),
act('Neues Passwort',async()=>{if(!confirm('Neues Passwort für '+a.nick+'? Das alte geht dann nicht mehr.'))return;const r=await post({newpass:true});$('msg').textContent='Neues Passwort für '+a.nick+': '+r.password})))}draw();return li}
async function people(before){const r=await api('accounts?before='+(before||'')),l=r.list;if(!before)$('list').replaceChildren();$('list').append(...l.map(person));last=l.length?l[l.length-1].id:0;$('more').hidden=l.length<100;next=()=>people(last);if(!before)$('msg').textContent=r.count?r.count+(r.count===1?' Account':' Accounts'):'Noch keine Accounts.'}
async function load(rep,before){next=()=>load(false,last);const l=await api('comments?'+(rep?'reported=1':'before='+(before||'')));if(!before)$('list').replaceChildren();$('list').append(...l.map(item));last=l.length?l[l.length-1].id:0;$('more').hidden=rep||l.length<100;if(!before&&!l.length)$('msg').textContent=rep?'Nichts gemeldet.':'Noch keine Kommentare.';$('login').hidden=true;$('tools').hidden=false}
$('login').onsubmit=run(async()=>{key=$('key').value;await load(false);count((await api('bugs')).length)});$('bug').onclick=run(()=>bugs());$('acc').onclick=run(()=>people());$('all').onclick=run(()=>load(false));$('rep').onclick=run(()=>load(true));$('more').onclick=run(()=>next());$('pts').onclick=run(()=>board());$('bak').onclick=run(()=>saves());
</script></html>`;
