// Shows shared decks. A deck can run any script, so this Worker has no keys, no accounts and its own address,
// and the deck sits in a frame that has no origin, cannot reach the network and cannot leave the page.
const HOME = 'https://aghaith.github.io/bardi/';
const MARK = 'M326 212H554A146 146 0 0 1 635.7 479H604C492 479 500 622 300 622V238A26 26 0 0 1 326 212ZM651.2 513A160 160 0 0 1 572 812H326A26 26 0 0 1 300 786V658C500 658 492 513 604 513Z';
const safe = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).replaceAll('&#60;', '&lt;').replaceAll('&#62;', '&gt;');
const COMMON = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' };
const DECK = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; connect-src data: blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'self' tauri://localhost http://tauri.localhost https://tauri.localhost"; // the app shows store decks itself

const page = (status, title, body, more = '', by = '') => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${title}</title><meta property="og:title" content="${title}"><meta property="og:description" content="${by ? `${by} with Bardi` : 'A mirage made with Bardi'}"><meta name="theme-color" content="#151513"><style>
*{box-sizing:border-box;margin:0}html,body{height:100%}body{display:grid;grid-template-rows:1fr auto;background:#151513;color:#fdfcf9;font:400 14px/1.4 system-ui,sans-serif;-webkit-text-size-adjust:100%}
iframe{width:100%;height:100%;border:0;display:block;background:#151513}
footer{display:flex;align-items:center;gap:4px 18px;min-height:44px;padding:0 max(16px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(16px,env(safe-area-inset-left));border-top:1px solid #3a3a35;color:#b0afa5}
footer div{min-width:0;display:grid;line-height:1.25}footer b,footer small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}footer b{color:#fdfcf9;font-weight:600}footer small{font-size:12px}footer span{white-space:nowrap}footer i{font-style:normal}footer a{margin-left:auto}button{font:inherit;color:inherit;background:none;border:0;min-height:44px;cursor:pointer}footer button{padding:0}
dialog{margin:auto;width:min(420px,calc(100vw - 32px));padding:24px;border:1px solid #3a3a35;border-radius:16px;background:#1f1f1c;color:#fdfcf9}dialog::backdrop{background:#0009}h2{font-size:20px;letter-spacing:-.01em}dialog p{font-size:14px;margin:6px 0 14px}dialog p:empty{margin:0 0 14px}dialog [hidden]{display:none!important}textarea{display:block;width:100%;padding:10px 12px;border:1px solid #6b6a61;border-radius:10px;background:#151513;color:inherit;font:inherit;font-size:16px;resize:none}dialog div{display:flex;gap:8px}dialog button{padding:0 18px;border-radius:10px}dialog .main{background:#ebbe70;color:#191917;font-weight:600}dialog [role=status]{color:#fdfcf9;margin:12px 0}
a{color:inherit;display:inline-flex;align-items:center;gap:7px;min-height:44px;white-space:nowrap;text-decoration:none}a:hover,footer button:hover{color:#fdfcf9}:focus-visible{outline:2px solid #ebbe70;outline-offset:2px}
svg{width:15px;height:18px;fill:#ebbe70}.touch{display:none}@media(pointer:coarse){.keys{display:none}.touch{display:inline}}@media(max-width:560px){footer .keys,footer .touch,footer i{display:none}}@media(max-height:460px){footer{display:none}}
main{place-self:center;padding:32px;max-width:480px}h1{font-size:34px;line-height:1.1;letter-spacing:-.02em;margin-bottom:12px}p{color:#b0afa5;font-size:17px}
</style>${body}</html>`, { status, headers: { ...COMMON, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'${more}` } });
const made = `<a href="${HOME}"><svg viewBox="300 212 432 600" aria-hidden="true"><path d="${MARK}"/></svg><span><i>Made with </i>Bardi</span></a>`;

export default {
  async fetch(request, env) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Not possible.', { status: 405 });
    const { pathname } = new URL(request.url);
    if (pathname === '/') return Response.redirect(HOME, 302);
    const [, name, deck] = /^\/([a-z2-9]{10})(\/deck)?\/?$/i.exec(pathname) || [], id = name?.toLowerCase(); // the code holds the address in capitals, which makes it simpler
    const gone = () => page(404, 'Nothing here', `<main><h1>This mirage is not shared</h1><p>The link may be mistyped, or its owner stopped sharing.</p></main><footer>${made}</footer>`);
    if (!id) return gone();
    if (deck) {
      if (request.headers.get('Sec-Fetch-Dest') === 'document') return new Response(null, { status: 302, headers: { Location: `/${id}` } });
      const file = await env.SHARED.get(id);
      return file ? new Response(file.body, { encodeBody: 'manual', headers: { ...COMMON, 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip', 'Content-Security-Policy': DECK } }) : gone();
    }
    const file = await env.SHARED.head(id);
    if (!file) return gone();
    const title = safe(decodeURIComponent(file.customMetadata?.title || '') || 'A Bardi mirage'), by = file.customMetadata?.by ? `Made by @${safe(file.customMetadata.by)}` : '', nonce = crypto.randomUUID();
    return page(200, title, `<iframe src="/${id}/deck" title="${title}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" allow="fullscreen"></iframe>
<footer><div><b>${title}</b>${by && `<small>${by}</small>`}</div><span class="keys">Arrow keys to move, F for full screen</span><span class="touch">Swipe to move</span>${made}<button id="report">Report</button></footer>
<dialog aria-labelledby="ask"><form><h2 id="ask">Report this mirage</h2><p id="what">What is wrong with it? Only the people who run Bardi read this.</p><textarea rows="4" maxlength="1000" required aria-labelledby="ask"></textarea><p role="status"></p><div><button class="main">Send report</button><button type="button">Cancel</button></div></form></dialog>
<script nonce="${nonce}">const $=s=>document.querySelector(s),f=$('iframe'),d=$('dialog'),t=$('textarea'),say=$('[role=status]'),go=$('.main'),no=$('dialog [type=button]');f.onload=()=>f.focus();
$('#report').onclick=()=>{say.textContent='';t.hidden=go.hidden=go.disabled=$('#what').hidden=false;no.textContent='Cancel';d.showModal();t.focus()};no.onclick=()=>d.close();d.onclose=()=>f.focus();
$('form').onsubmit=async e=>{e.preventDefault();go.disabled=true;say.textContent='Sending';try{const r=await fetch('${env.SERVICE_URL}/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({object:'${id}',why:t.value})});if(!r.ok)throw new Error((await r.json()).message);t.value='';t.hidden=go.hidden=$('#what').hidden=true;no.textContent='Close';say.textContent='Thank you. Your report was sent.'}catch(x){go.disabled=false;say.textContent=x instanceof TypeError?'The report could not be sent. Check your connection.':x.message}}</script>`, `; script-src 'nonce-${nonce}'; connect-src ${env.SERVICE_URL}`, by);
  },
};
