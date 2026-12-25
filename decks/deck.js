// Fit the fixed slide stage into the window, or the area reserved by the editor.
function fitStage() {
  const [x, y, w, h] = window.stageArea?.() || [0, 0, innerWidth, innerHeight];
  const k = Math.min(w / 1920, h / 1080);
  const style = document.documentElement.style;
  style.setProperty('--stage-k', k);
  style.setProperty('--stage-x', x + (w - 1920 * k) / 2 + 'px');
  style.setProperty('--stage-y', y + (h - 1080 * k) / 2 + 'px');
}
window.fitStage = fitStage;
fitStage();
addEventListener('resize', fitStage);

// Slide navigation shared by every deck. Expects #cur, #tot, #bar and #aurora in the page.
// slides are looked up on every call: the edit toolkit can add, reorder and delete them
const all = () => [...document.querySelectorAll('.slide')];
const cur = document.getElementById('cur');
const bar = document.getElementById('bar');
const aurora = document.getElementById('aurora');
const pad = n => String(n).padStart(2, '0');
let i = 0;

function show(n) {
  const slides = all();
  i = Math.max(0, Math.min(slides.length - 1, n));
  slides.forEach((s, k) => {
    s.classList.toggle('is-active', k === i);
    s.classList.toggle('is-past', k < i);
    s.setAttribute('aria-hidden', k !== i);
    s.querySelectorAll('svg').forEach(g => k === i ? g.unpauseAnimations() : g.pauseAnimations()); // SMIL packets only run on the shown slide
  });
  slides[i].scrollTop = 0;
  cur.textContent = pad(i + 1);
  document.getElementById('tot').textContent = pad(slides.length);
  bar.style.width = ((i + 1) / slides.length * 100) + '%';
  aurora.style.transform = `translate(${-i * 3}vw, ${i % 2 ? 4 : -4}vh) rotate(${i * 6}deg)`;
  history.replaceState(history.state, '', '#' + (i + 1)); // keep the toolkit's Back-to-menu marker
}

document.addEventListener('keydown', e => {
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) show(i + 1);
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) show(i - 1);
  else if (e.key === 'Home') show(0);
  else if (e.key === 'End') show(all().length - 1);
  else return;
  e.preventDefault();
});

// phones and tablets have no arrow keys: tap to go on, tap the left quarter to go back
let down = null;
addEventListener('pointerdown', e => { down = e; });
addEventListener('pointerup', e => {
  if (e.pointerType !== 'touch' || !down || document.body.classList.contains('kit-edit')) return;
  if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 12 || !e.target.closest?.('.stage')) return;
  show(i + (e.clientX < innerWidth / 4 ? -1 : 1));
});

show((parseInt(location.hash.slice(1), 10) || 1) - 1);

// long code lines shrink to fit their panel instead of being cut off
function fitCode() {
  document.querySelectorAll('.stage > .slide pre').forEach(p => {
    p.style.fontSize = '';
    if (p.scrollWidth > p.clientWidth + 1) {
      const size = parseFloat(getComputedStyle(p).fontSize);
      p.style.fontSize = Math.max(10, size * p.clientWidth / p.scrollWidth * 0.98).toFixed(1) + 'px';
    }
  });
}
document.fonts.ready.then(fitCode);
addEventListener('resize', fitCode);
