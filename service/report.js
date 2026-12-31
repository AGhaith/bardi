// Reporting a mirage: a screen of its own, the same in the app and on a shared page. People mark what is wrong on the slide itself, then say why.
// Two pages: /<id>/report is ours and talks to the service. /<id>/marks is the mirage with a layer on top for marking; it stays locked in like /<id>/deck.

/** Runs on top of a mirage that somebody else made, so what it says is checked by whoever listens. A mark is a place on a slide, as parts of its width and height. */
const LAYER = String.raw`(() => {
  const all = () => [...document.querySelectorAll('.stage > .slide')], at = () => Math.max(0, all().findIndex(s => s.classList.contains('is-active'))), area = () => document.querySelector('.stage').getBoundingClientRect();
  const host = document.createElement('div'), root = host.attachShadow({ mode: 'closed' });
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;touch-action:none;cursor:crosshair';
  root.innerHTML = '<style>svg{position:absolute;inset:0;width:100%;height:100%;transition:opacity .35s}svg.none{opacity:0}div{position:absolute;box-sizing:border-box;border-radius:10px;pointer-events:none}.near{border:2px solid #ffd58a;box-shadow:0 0 0 1.5px #191917b3,inset 0 0 0 1.5px #191917b3;background:#ffd58a24;opacity:0;transition:left .16s cubic-bezier(.23,1,.32,1),top .16s cubic-bezier(.23,1,.32,1),width .16s cubic-bezier(.23,1,.32,1),height .16s cubic-bezier(.23,1,.32,1),opacity .16s}.near.on{opacity:1}.near.drag{transition:opacity .16s}.mark{border:3px solid #ffcb70;box-shadow:0 0 0 2px #191917cc,0 0 34px #ffcb7059}.new{animation:in .32s cubic-bezier(.23,1,.32,1)}b{position:absolute;left:-13px;top:-13px;min-width:26px;box-sizing:border-box;padding:0 7px;border-radius:13px;background:#ffcb70;color:#191917;font:700 14px/26px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #191917cc}@keyframes in{from{opacity:0;transform:scale(1.06)}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style><svg class="none"><mask id="m"><rect width="100%" height="100%" fill="#fff"/><g></g></mask><rect width="100%" height="100%" fill="#0b0a08" opacity=".62" mask="url(#m)"/></svg><section></section><div class="near"></div>';
  const [svg, list, near] = ['svg', 'section', '.near'].map(s => root.querySelector(s)), holes = svg.querySelector('g');
  let marks = [], locked = false, from = null, said = '', fresh = null;
  const box = m => { const s = area(); return { left: s.left + m.x * s.width, top: s.top + m.y * s.height, width: m.w * s.width, height: m.h * s.height }; };
  const put = (el, r) => { for (const k in r) el.style[k] = r[k] + 'px'; return el; };
  const draw = () => {
    const here = marks.map((m, k) => ({ m, k })).filter(({ m }) => m.slide === at() + 1);
    svg.classList.toggle('none', !here.length);
    if (here.length) holes.innerHTML = here.map(({ m }) => { const r = box(m); return '<rect x="' + r.left + '" y="' + r.top + '" width="' + r.width + '" height="' + r.height + '" rx="10" fill="#000"/>'; }).join('');
    list.replaceChildren(...here.map(({ m, k }) => { const el = put(document.createElement('div'), box(m)), n = document.createElement('b'); el.className = m === fresh ? 'mark new' : 'mark'; n.textContent = k + 1; for (const side of ['left', 'top']) n.style[side] = Math.max(-13, -parseFloat(el.style[side])) + 'px'; el.append(n); return el; }));
    fresh = null;
  };
  const tell = () => { const now = JSON.stringify({ slide: at() + 1, slides: all().length, marks }); if (now !== said) parent.postMessage(JSON.parse(said = now), '*'); };
  const as = r => { // inside the slide, with some air around it
    const s = area(), l = Math.max(s.left, r.left - 6), t = Math.max(s.top, r.top - 6), w = Math.min(s.right, r.right + 6) - l, h = Math.min(s.bottom, r.bottom + 6) - t;
    return { slide: at() + 1, x: (l - s.left) / s.width, y: (t - s.top) / s.height, w: Math.max(.01, w / s.width), h: Math.max(.01, h / s.height) };
  };
  const thing = (x, y) => { // what somebody means with a click there: a whole line, picture or panel, not one word in it and not the background
    const slide = all()[at()], s = area(), size = el => { const r = el.getBoundingClientRect(); return r.width * r.height / (s.width * s.height); };
    for (let el of document.elementsFromPoint(x, y)) {
      if (el === host || el === slide || !slide?.contains(el)) continue;
      const drawing = el.closest('svg');
      if (drawing && size(drawing) < .6) el = drawing;
      else while (!drawing && getComputedStyle(el).display.startsWith('inline') && !/^(IMG|VIDEO|CANVAS)$/.test(el.tagName) && el.parentElement !== slide) el = el.parentElement;
      if (size(el) > 0 && size(el) < .6) return as(el.getBoundingClientRect());
    }
    return as({ left: x - 60, right: x + 60, top: y - 40, bottom: y + 40 });
  };
  const over = e => { const s = area(); return marks.findLastIndex(m => m.slide === at() + 1 && (e.clientX - s.left) / s.width >= m.x && (e.clientX - s.left) / s.width <= m.x + m.w && (e.clientY - s.top) / s.height >= m.y && (e.clientY - s.top) / s.height <= m.y + m.h); };
  const dragged = e => from && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 10;
  const drawn = e => as({ left: Math.min(from.clientX, e.clientX) + 6, right: Math.max(from.clientX, e.clientX) - 6, top: Math.min(from.clientY, e.clientY) + 6, bottom: Math.max(from.clientY, e.clientY) - 6 });
  const hear = (name, work) => host.addEventListener(name, e => { e.stopPropagation(); if (!locked) work(e); });
  hear('pointerdown', e => { if (e.button) return; from = e; host.setPointerCapture(e.pointerId); });
  hear('pointermove', e => {
    if (!from && e.pointerType === 'touch') return;
    near.classList.toggle('drag', !!dragged(e));
    near.classList.toggle('on', !!dragged(e) || over(e) < 0 && marks.length < 8);
    put(near, box(dragged(e) ? drawn(e) : thing(e.clientX, e.clientY)));
  });
  hear('pointerup', e => {
    if (!from) return;
    const hit = dragged(e) ? -1 : over(e);
    if (hit > -1) marks.splice(hit, 1);
    else if (marks.length < 8) marks.push(fresh = dragged(e) ? drawn(e) : thing(e.clientX, e.clientY));
    from = null;
    near.classList.remove('on', 'drag');
    draw(); tell();
  });
  for (const name of ['pointercancel', 'pointerleave']) hear(name, () => { from = null; near.classList.remove('on', 'drag'); });
  for (const name of ['click', 'dblclick', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu', 'wheel']) host.addEventListener(name, e => e.stopPropagation());
  addEventListener('message', e => {
    if (e.source !== parent || !e.data) return;
    if ('locked' in e.data) { locked = e.data.locked; host.style.cursor = locked ? 'default' : 'crosshair'; near.classList.remove('on'); }
    if (e.data.marks) marks = e.data.marks;
    if (e.data.go) window.show?.(Math.min(all().length, Math.max(1, e.data.go)) - 1);
    draw(); tell();
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); parent.postMessage({ close: true }, '*'); } }, true);
  addEventListener('resize', draw);
  new MutationObserver(() => { if (JSON.parse(said || '{}').slide !== at() + 1) { near.classList.remove('on'); draw(); tell(); } }).observe(document.querySelector('.stage'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  document.documentElement.append(host);
  draw(); tell();
})()`;

const inScript = value => JSON.stringify(value).replaceAll('<', '\\u003c');

/** The mirage with the layer. It is fetched and written into this page, so that nothing has to be unpacked here. */
export const marksPage = id => `<!doctype html><meta charset="utf-8"><style>html{background:#151513}</style><script>fetch('/${id}/deck').then(r=>{if(!r.ok)throw 0;return r.text()}).then(t=>{document.open();document.write(t+'<script>'+${inScript(LAYER)}+'<\\/script>');document.close()}).catch(()=>parent.postMessage({failed:true},'*'))</script>`;

/** The screen around it. `title` is already safe to put into a page. */
export const reportPage = ({ id, title, service, nonce }) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Report ${title}</title><style>
@font-face{font-family:Bricolage;src:url(/bricolage-grotesque-latin.woff2) format("woff2");font-weight:200 800;font-display:swap}
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}html,body{height:100%;overflow:hidden}
body{--ease:cubic-bezier(.32,.72,0,1);--w:min(100vw - 64px,(100dvh - 212px)*16/9);background:radial-gradient(120% 90% at 50% 112%,#4a3520 0,#241c15 42%,#171411 78%);color:#fbf3e6;font:400 16px/1.45 Bricolage,system-ui,sans-serif;-webkit-text-size-adjust:100%}
h1{font-size:clamp(24px,2.6vw,36px);line-height:1.05;letter-spacing:-.025em;font-weight:600;text-wrap:balance}h1:focus{outline:0}p{color:#d6c8b4;text-wrap:pretty}
button{font:600 15px/1 Bricolage,system-ui,sans-serif;color:inherit;background:none;border:0;height:46px;padding:0 22px;border-radius:23px;cursor:pointer;white-space:nowrap;transition:background .18s,transform .16s cubic-bezier(.23,1,.32,1),opacity .18s}button:active{transform:scale(.97)}button:disabled{opacity:.35;cursor:default}
:focus-visible{outline:2px solid #ebbe70;outline-offset:3px}.main{background:#ebbe70;color:#191917}.line{border:1px solid #ffe8c840}
@media(hover:hover){.main:hover:not(:disabled){background:#f3d194}.line:hover:not(:disabled),.round:hover:not(:disabled){background:#ffecd01f}}
.round{width:46px;padding:0;display:grid;place-items:center;flex:none}.round svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
header{position:fixed;inset:0 0 auto;height:104px;padding:0 84px;display:grid;align-content:center;justify-items:center;gap:6px;text-align:center}#close{position:fixed;right:20px;top:20px;z-index:3}
#stage{position:fixed;left:50%;top:104px;width:var(--w);aspect-ratio:16/9;margin-left:calc(var(--w)/-2);border-radius:16px;overflow:hidden;background:#151513;box-shadow:0 0 0 1px #ffe8c82e,0 40px 90px -30px #000c;transform-origin:0 0;transition:transform .62s var(--ease)}
#stage iframe{width:100%;height:100%;border:0;display:block;opacity:0;transition:opacity .5s}#stage.here iframe{opacity:1}#stage .wait{position:absolute;inset:0;display:grid;place-content:center}.here .wait{display:none!important}
nav{position:fixed;inset:auto 0 0;height:108px;padding:0 32px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px}nav div{display:flex;align-items:center;gap:6px}#at{min-width:64px;text-align:center;font-variant-numeric:tabular-nums}#next{justify-self:end}
header,nav{transition:opacity .3s,transform .5s var(--ease)}
form{position:fixed;right:0;top:0;bottom:0;width:min(420px,40vw);padding:84px 40px 40px 8px;display:grid;align-content:safe center;gap:18px;overflow-y:auto;scrollbar-width:none;opacity:0;visibility:hidden;transform:translateX(48px);transition:opacity .3s,transform .5s var(--ease),visibility 0s .5s}
.say header,.say nav{opacity:0;visibility:hidden;transition:opacity .2s,visibility 0s .2s}.say form{opacity:1;visibility:visible;transform:none;transition:opacity .4s .16s,transform .62s var(--ease)}
.say #stage{transform:translate(var(--dx),var(--dy)) scale(var(--s))}
textarea{width:100%;height:168px;padding:14px 16px;border:1px solid #ffe8c859;border-radius:16px;background:#ffecd014;color:inherit;font:inherit;resize:none}textarea::placeholder{color:#c3b49e}textarea:focus{outline:2px solid #ebbe70;outline-offset:-1px}
ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}li{display:flex;align-items:center;border-radius:18px;background:#ffecd01c}li button{height:36px;font-size:14px}li button:first-child{padding:0 4px 0 6px;display:flex;align-items:center;gap:8px}li b{min-width:24px;padding:0 6px;border-radius:12px;background:#ffcb70;color:#191917;font-size:13px;line-height:24px}li button:last-child{width:36px;padding:0 4px 2px 0;font-size:20px;font-weight:400}
.row{display:flex;gap:8px}#error{color:#ffb5a0}#error:empty{display:none}small{font-size:14px;line-height:1.4;color:#c3b49e}
.tick{width:64px;height:64px;fill:none;stroke:#ebbe70;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.tick circle{opacity:.35}.tick path{stroke-dasharray:32;animation:tick .6s .2s cubic-bezier(.23,1,.32,1) backwards}@keyframes tick{from{stroke-dashoffset:32}}
@media(max-width:760px),(max-aspect-ratio:1/1){body{--w:100vw}header{height:128px;padding:16px 64px 0 20px;justify-items:start;text-align:left}#close{right:10px;top:12px}#stage{top:136px;border-radius:0}nav{height:auto;padding:0 16px max(20px,env(safe-area-inset-bottom));grid-template-columns:auto 1fr}nav span:empty{display:none}
form{left:0;top:calc(136px + 56.25vw);width:auto;padding:22px 20px max(20px,env(safe-area-inset-bottom));align-content:start}.say #stage{transform:translateY(-68px)}.say form{transform:translateY(-68px);bottom:-68px}textarea{height:112px}}
@media(max-width:360px){nav{padding-inline:8px 12px;gap:4px}#at{min-width:52px}#next{padding:0 16px}}
@media(max-height:480px) and (min-aspect-ratio:1/1){body{--w:min(100vw - 64px,(100dvh - 140px)*16/9)}header{height:68px;gap:2px}header h1{font-size:22px}header p{font-size:14px}#close{top:10px}#stage{top:72px}nav{height:68px}form{padding:20px 72px 20px 8px;gap:12px}form h1{font-size:22px}textarea{height:84px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition-duration:.01s!important;transition-delay:0s!important}}
</style><body>
<header><h1 id="ask" tabindex="-1">Show us what is wrong</h1><p>Point at anything on the slide, or draw a box around it.</p></header>
<button id="close" class="round" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
<div id="stage"><p class="wait" role="status">Opening the mirage</p><iframe src="/${id}/marks" title="${title}" sandbox="allow-scripts"></iframe></div>
<nav aria-label="Slides"><span></span><div><button id="prev" class="round" aria-label="Slide before" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><span id="at" aria-live="polite"></span><button id="forth" class="round" aria-label="Next slide" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div><button id="next" class="line">Skip marking</button></nav>
<form><h1 id="why" tabindex="-1">What is wrong with it?</h1><ul id="marks" aria-label="What you marked"></ul><textarea maxlength="1000" required aria-labelledby="why" placeholder="It uses my photo without asking"></textarea><p id="error" role="alert"></p><div class="row"><button class="main" id="send">Send report</button><button type="button" class="line" id="again">Back</button></div><small>Only the people who run Bardi read this. We do not keep who you are.</small></form>
<script nonce="${nonce}">
const $=s=>document.querySelector(s),frame=$('iframe'),stage=$('#stage'),text=$('textarea'),form=$('form'),part=n=>typeof n==='number'&&n>=0&&n<=1,whole=n=>Number.isInteger(n)&&n>0&&n<1000;
let marks=[],slide=1,slides=1,done=false;
const tell=data=>frame.contentWindow.postMessage(data,'*'),close=()=>parent===window?location.assign('/${id}'):parent.postMessage({report:'close'},'*');
const place=()=>{const w=stage.offsetWidth,h=stage.offsetHeight,room=innerWidth-Math.min(420,innerWidth*.4)-72,s=Math.min(1,room/w);for(const[k,v]of Object.entries({'--s':s,'--dx':32+(room-w*s)/2-stage.offsetLeft+'px','--dy':(innerHeight-h*s)/2-stage.offsetTop+'px'}))document.body.style.setProperty(k,v)};
const draw=()=>{$('#at').textContent=stage.classList.contains('here')?slide+' / '+slides:'';$('#prev').disabled=slide<2;$('#forth').disabled=slide>=slides;const n=$('#next');n.textContent=marks.length?'Continue':'Skip marking';n.className=marks.length?'main':'line';
$('#marks').hidden=!marks.length;$('#marks').replaceChildren(...marks.map((m,k)=>{const li=document.createElement('li'),go=document.createElement('button'),b=document.createElement('b'),off=document.createElement('button');go.type=off.type='button';b.textContent=k+1;go.append(b,'Slide '+m.slide);go.onclick=()=>tell({go:m.slide});off.textContent='\\u00d7';off.setAttribute('aria-label','Remove mark '+(k+1));off.onclick=()=>{tell({marks:marks.filter(o=>o!==m)});text.focus()};li.append(go,off);return li}))};
const say=on=>{place();document.body.classList.toggle('say',on);tell({locked:on});setTimeout(()=>(on?text:$('#ask')).focus({preventScroll:true}),on?320:0)};
addEventListener('message',e=>{if(e.source!==frame.contentWindow||!e.data)return;const d=e.data;if(d.close)return close();if(d.failed){$('.wait').textContent='The mirage could not be opened. You can still write to us.';return}
if(!whole(d.slide)||!whole(d.slides)||!Array.isArray(d.marks))return;const first=!stage.classList.contains('here');stage.classList.add('here');({slide,slides}=d);marks=d.marks.filter(m=>m&&whole(m.slide)&&[m.x,m.y,m.w,m.h].every(part)).slice(0,8).map(({slide,x,y,w,h})=>({slide,x,y,w,h}));draw();if(first&&document.body.classList.contains('say'))tell({locked:true})});
$('#prev').onclick=()=>tell({go:slide-1});$('#forth').onclick=()=>tell({go:slide+1});$('#next').onclick=()=>say(true);$('#again').onclick=()=>say(false);$('#close').onclick=close;addEventListener('resize',place);
addEventListener('keydown',e=>{if(e.key==='Escape')close();else if(!document.body.classList.contains('say')&&/^Arrow(Left|Right)$/.test(e.key))tell({go:slide+(e.key==='ArrowLeft'?-1:1)})});
form.onsubmit=async e=>{e.preventDefault();if(done)return close();const send=$('#send');send.disabled=true;send.textContent='Sending';$('#error').textContent='';
try{const r=await fetch('${service}/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({object:'${id}',why:text.value,marks})});if(!r.ok)throw new Error((await r.json()).message);
done=true;parent.postMessage({report:'sent'},'*');form.innerHTML='<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5"/><path d="M7 12.5l3.4 3.4L17 9"/></svg><h1 tabindex="-1">Thank you</h1><p role="status">Your report was sent. We will look at it.</p><div class="row"><button class="main">Close</button></div>';form.querySelector('.main').focus()}
catch(x){send.disabled=false;send.textContent='Send report';$('#error').textContent=x instanceof TypeError?'The report could not be sent. Check your connection.':x.message}};
draw();place();
</script></body></html>`;
