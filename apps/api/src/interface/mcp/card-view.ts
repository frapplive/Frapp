import { createHash } from 'node:crypto';

/**
 * The card Claude and ChatGPT draw a Frapp answer with (#8039): one page for
 * every question, since every answer has one shape (`app-answer.ts`). The app
 * runs it in a sandboxed frame and hands it the answer over postMessage, by
 * the MCP Apps protocol (2026-01-26).
 *
 * It loads nothing: no script, font, picture or request leaves the frame, so
 * the frame needs no network at all. Colours, corners and type come from the
 * app it sits in, so the card reads as part of the chat, light or dark. Every
 * word from the answer goes in as text, never as markup.
 */

/** Rows a card draws; the rest are counted beside its button. */
const ROWS = 5;

const CSS = `
:root{color-scheme:light dark;
--card:var(--color-background-primary,light-dark(#fff,#30302e));
--well:var(--color-background-secondary,light-dark(#f5f4ed,#262624));
--text:var(--color-text-primary,light-dark(#141413,#faf9f5));
--quiet:var(--color-text-secondary,light-dark(#5c5b56,#b6b4aa));
--late:var(--color-text-danger,light-dark(#7f2c28,#f0928e));
--line:var(--color-border-tertiary,light-dark(rgba(31,30,29,.16),rgba(222,220,209,.17)));
--round:var(--border-radius-lg,12px)}
*{box-sizing:border-box;margin:0;padding:0}
body{background:transparent;color:var(--text);font:400 15px/20px var(--font-sans,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);-webkit-font-smoothing:antialiased;overflow-wrap:anywhere}
main{background:var(--card);border:1px solid var(--line);border-radius:var(--round);overflow:hidden}
header{padding:14px 16px 10px}
h1{font-size:16px;line-height:22px;font-weight:600}
h2{padding:10px 16px 6px;border-top:1px solid var(--line);font-size:13px;line-height:18px;font-weight:600;color:var(--quiet)}
p{font-size:14px;line-height:20px;color:var(--quiet)}
ul{list-style:none}
li{display:flex;align-items:center;gap:12px;min-height:52px;padding:9px 16px;border-top:1px solid var(--line)}
h2+ul>li:first-child{border-top:0}
li>div{flex:1;min-width:0}
li b{display:block;font-weight:500}
li p{font-size:13.5px;line-height:18px}
time{flex:none;width:34px;text-align:center;font-size:12px;line-height:15px;color:var(--quiet)}
time b{font-size:18px;line-height:21px;font-weight:600;color:var(--text)}
i{flex:none;font-style:normal}
.who{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;border:1px solid var(--line);background:var(--well);color:var(--quiet);font-size:12px;font-weight:600}
.no{width:22px;text-align:right;font-size:14px;color:var(--quiet)}
.late{font-size:13.5px;font-weight:600;color:var(--late);white-space:nowrap}
.one li{border-top:0;padding:16px}
.one .who{width:48px;height:48px;font-size:16px}
svg{flex:none;display:block;color:var(--quiet)}
footer{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:10px 16px 14px;border-top:1px solid var(--line)}
button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:1px solid var(--line);border-radius:var(--border-radius-md,10px);background:transparent;color:var(--text);font:inherit;font-weight:600;cursor:pointer}
button:hover{background:var(--well)}
button:focus-visible{outline:2px solid var(--color-ring-primary,var(--text));outline-offset:2px}
button svg{color:inherit}
.wait{height:12px;border-radius:6px;background:var(--line)}
i.wait{width:28px;height:28px}
`;

/**
 * `soon`: this week's days are read by their weekday, and any other by its
 * month. `late` says so in words unless the whole card is late things.
 */
const SCRIPT = `
(function(){
var ROWS=${ROWS},root=document.documentElement,main=document.querySelector('main'),next=0,waiting={};
function send(m){m.jsonrpc='2.0';parent.postMessage(m,'*')}
function ask(method,params){return new Promise(function(ok,no){var id=++next;waiting[id]=[ok,no];send({id:id,method:method,params:params})})}
function el(tag,cls,kids){var n=document.createElement(tag);if(cls)n.className=cls;[].concat(kids==null?[]:kids).forEach(function(k){if(k)n.append(k)});return n}
var SHAPES={task:'M7 4h10a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V7a3 3 0 013-3zM8.5 12.2l2.4 2.4L15.500 10',event:'M4 6h16v14H4zM4 10h16M8 3.500v4M16 3.500v4',open:'M8 6h10v10M18 6L6 18'};
function icon(name,size,label){var s=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS('http://www.w3.org/2000/svg','path');
s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width',size);s.setAttribute('height',size);s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.8');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');
if(label){s.setAttribute('role','img');s.setAttribute('aria-label',label)}else s.setAttribute('aria-hidden','true');p.setAttribute('d',SHAPES[name]);s.append(p);return s}
function soon(iso){var t=new Date(),n=(Date.parse(iso)-Date.UTC(t.getFullYear(),t.getMonth(),t.getDate()))/864e5;return n>=0&&n<7}
function day(iso){var d=new Date(iso+'T00:00:00Z'),f=function(o){o.timeZone='UTC';return new Intl.DateTimeFormat('en-US',o).format(d)};
var t=el('time','',[f(soon(iso)?{weekday:'short'}:{month:'short'}),el('b','',f({day:'numeric'}))]);t.dateTime=iso;t.setAttribute('aria-label',f({weekday:'long',month:'long',day:'numeric'}));return t}
function who(name){var w=name.split(' ').filter(Boolean),n=el('i','who',(w[0]||'').charAt(0)+(w.length>1?w[w.length-1].charAt(0):''));n.setAttribute('aria-hidden','true');return n}
function late(n,owned){var days=n+(n===1?' day':' days');return el('i','late',owned?(n===0?'Today':days):(n===0?'Late':days+' late'))}
function row(x,i,owned){var lead=null,end=null;
if(x.kind==='agenda')lead=el('i','no',String(i+1));
else if(x.person)lead=who(x.person);
else if(x.kind==='event'||(x.kind==='task'&&!owned))lead=x.date?day(x.date):null;
if(x.days_late!==null)end=late(x.days_late,owned);
else if(x.kind==='event')end=icon('event',20,'Event');
else if(x.kind==='task')end=owned?(x.date?day(x.date):null):icon('task',20,'Task');
return el('li','',[lead,el('div','',[el('b','',x.name),x.detail?el('p','',x.detail):null]),end])}
function share(groups){var take=groups.map(function(){return 0}),left=ROWS,moved=true;
while(left>0&&moved){moved=false;groups.forEach(function(g,i){if(left>0&&take[i]<g.items.length){take[i]++;left--;moved=true}})}return take}
function draw(a){var take=share(a.groups),more=a.more,first=a.groups[0],kids=[],owned=a.groups.some(function(g){return g.items.some(function(x){return x.person})});
var one=a.groups.length===1&&first.items.length===1&&first.items[0].kind==='person';
main.className=one?'one':'';
if(!one)kids.push(el('header','',[el('h1','',a.title),a.detail?el('p','',a.detail):null]));
a.groups.forEach(function(g,i){more+=g.items.length-take[i];if(g.heading)kids.push(el('h2','',g.heading));
var list=el('ul','',g.items.slice(0,take[i]).map(function(x,n){return row(x,n,owned)}));list.setAttribute('role','list');kids.push(list)});
var b=el('button','',[a.open.label,icon('open',16)]);b.type='button';b.onclick=function(){ask('ui/open-link',{url:a.open.url}).catch(function(){window.open(a.open.url,'_blank','noopener')})};
kids.push(el('footer','',[b,more>0?el('p','',more+' more'):null]));
main.replaceChildren.apply(main,kids);main.removeAttribute('aria-busy')}
function say(words){main.className='';main.replaceChildren(el('header','',el('p','',words)));main.removeAttribute('aria-busy')}
function result(r){if(r&&!r.isError&&r.structuredContent)return draw(r.structuredContent);
var t=((r&&r.content)||[]).filter(function(c){return c.type==='text'})[0];say(t?t.text:"Frapp couldn't answer that just now.")}
function look(c){if(!c)return;if(c.theme){root.style.colorScheme=c.theme}
var v=c.styles&&c.styles.variables;if(v)Object.keys(v).forEach(function(k){if(v[k])root.style.setProperty(k,v[k])});
var f=c.styles&&c.styles.css&&c.styles.css.fonts;if(f){var s=document.getElementById('fonts')||document.head.appendChild(el('style'));s.id='fonts';s.textContent=f}}
addEventListener('message',function(e){if(e.source!==parent)return;var m=e.data;if(!m||m.jsonrpc!=='2.0')return;
if(!m.method){var w=waiting[m.id];if(!w)return;delete waiting[m.id];m.error?w[1](m.error):w[0](m.result);return}
if(m.method==='ui/notifications/tool-result')result(m.params);
else if(m.method==='ui/notifications/tool-cancelled')say('Stopped.');
else if(m.method==='ui/notifications/host-context-changed')look(m.params);
else if(m.id!==undefined)send({id:m.id,result:{}})});
ask('ui/initialize',{appInfo:{name:'frapp',version:'1.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'}).then(function(r){look(r.hostContext);send({method:'ui/notifications/initialized',params:{}});
new ResizeObserver(function(){var b=main.getBoundingClientRect();send({method:'ui/notifications/size-changed',params:{width:Math.ceil(b.width),height:Math.ceil(b.height)}})}).observe(main)});
})();
`;

const WAITING = [62, 48, 70]
  .map(
    (width) =>
      `<li><i class="wait"></i><div><div class="wait" style="width:${width}%"></div></div></li>`,
  )
  .join('');

export const CARD_VIEW_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Frapp</title>
<style>${CSS}</style>
</head>
<body>
<main aria-busy="true"><header><div class="wait" style="width:34%;margin:5px 0"></div></header><ul aria-hidden="true">${WAITING}</ul></main>
<script>${SCRIPT}</script>
</body>
</html>
`;

/** Named for what it holds, because an app keeps the page it read last. */
export const CARD_VIEW_URI = `ui://frapp/card-${createHash('sha256').update(CARD_VIEW_HTML).digest('hex').slice(0, 12)}.html`;

export const CARD_VIEW_MIME = 'text/html;profile=mcp-app';
