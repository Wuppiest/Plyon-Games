// Kleine Verwaltungsseite unter /admin
export default `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plyon Verwaltung</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#f3e9d2;font:16px/1.5 system-ui,sans-serif}main{max-width:760px;margin:auto;padding:24px 16px 60px}
h1{font-size:24px;margin:0 0 16px}input,button{font:inherit;min-height:44px;padding:0 14px;border:2px solid #2c3b69;background:#161d37;color:inherit}button{cursor:pointer}button:hover{border-color:#6fe8d5}
button.red{border-color:#a8423c}form,.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}input{flex:1;min-width:200px}ul{list-style:none;padding:0}li{border-top:2px solid #2c3b69;padding:14px 0}
li p{margin:4px 0 10px;white-space:pre-line;overflow-wrap:anywhere}small{color:#a3aecb}.warn{color:#ff9d8f}[hidden]{display:none!important}
</style><main><h1>Plyon Verwaltung</h1>
<form id="login"><input id="key" type="password" placeholder="Admin-Passwort" autocomplete="current-password" aria-label="Admin-Passwort"><button>Anmelden</button></form>
<div id="tools" class="row" hidden><button id="all">Alle Kommentare</button><button id="rep">Gemeldete</button><button id="save">Sicherung herunterladen</button></div>
<p id="msg" role="status"></p><ul id="list"></ul><button id="more" hidden>Ältere laden</button></main>
<script>
const $=i=>document.getElementById(i);let key='',last=0;
async function api(p,method='GET'){const r=await fetch('/api/admin/'+p,{method,headers:{authorization:'Bearer '+key}});const j=await r.json();if(!r.ok)throw new Error(j.error);return j}
const run=f=>async e=>{e&&e.preventDefault();$('msg').textContent='';try{await f(e)}catch(x){$('msg').textContent=x.message}};
function item(c){const li=document.createElement('li'),h=document.createElement('strong'),s=document.createElement('small'),p=document.createElement('p'),d=document.createElement('div');
h.textContent=c.name+' ';s.textContent=c.game+' · '+new Date(c.at).toLocaleString('de');p.textContent=c.text;d.className='row';
const del=document.createElement('button');del.textContent='Löschen';del.className='red';del.onclick=run(async()=>{if(!confirm('Kommentar von '+c.name+' endgültig löschen?'))return;await api('comments/'+c.id,'DELETE');li.remove()});d.append(del);
if(c.reports||c.hidden){const w=document.createElement('span');w.className='warn';w.textContent=c.reports+'× gemeldet'+(c.hidden?', ausgeblendet':'');const ok=document.createElement('button');ok.textContent='In Ordnung, anzeigen';ok.onclick=run(async()=>{await api('comments/'+c.id,'POST');w.remove();ok.remove()});d.append(ok,w)}
li.append(h,s,p,d);return li}
async function load(rep,before){const l=await api('comments?'+(rep?'reported=1':'before='+(before||'')));if(!before)$('list').replaceChildren();$('list').append(...l.map(item));last=l.length?l[l.length-1].id:0;$('more').hidden=rep||l.length<100;if(!before&&!l.length)$('msg').textContent=rep?'Nichts gemeldet.':'Noch keine Kommentare.';$('login').hidden=true;$('tools').hidden=false}
$('login').onsubmit=run(()=>{key=$('key').value;return load(false)});$('all').onclick=run(()=>load(false));$('rep').onclick=run(()=>load(true));$('more').onclick=run(()=>load(false,last));
$('save').onclick=run(async()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(await api('backup'),null,1)],{type:'application/json'}));a.download='plyon-sicherung-'+new Date().toISOString().slice(0,10)+'.json';a.click()});
</script></html>`;
