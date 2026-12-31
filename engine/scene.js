// Real 3D on a slide. Load after three.js, then describe each scene once:
//
//   <canvas data-scene="planet" width="1920" height="1080"></canvas>
//   scene3d('planet', ({ THREE, scene, camera }) => {
//     ...build it once...
//     return t => { ...place everything for second t... };
//   }, { still: 6 });
//
// Only the slide on screen renders, and one WebGL context serves the whole deck. Thumbnails, edit mode and reduced
// motion show second `still`, so pick a moment when everything has arrived. Nothing is written to the page.
(() => {
  const scenes = new Map(), root = document.documentElement;
  const embed = () => !!window.frameElement || root.classList.contains('kit-embed'); // a preview in the menu; kit.js, which sets the class, comes later than the first picture
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let painted = new WeakMap() /* canvas: the theme of its still picture */, gl = null, env = null, loading = 0, frame = 0, scale = 1, slow = 0, last = 0;

  const renderer = () => {
    if (gl) return gl;
    gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    gl.setPixelRatio(1);
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    const make = new THREE.PMREMGenerator(gl);
    env = make.fromScene(new THREE.RoomEnvironment(), .04).texture; // soft studio light for every material
    make.dispose();
    return gl;
  };

  // a picture on the slide, <img id="map" src="img/map.webp" alt="" hidden>, as a texture; the scene is drawn again once it is there
  const picture = id => {
    const map = new THREE.Texture(), img = document.getElementById(id);
    map.anisotropy = 8;
    map.flipY = false; // turned over while decoding, which happens off the main thread
    loading++;
    const unpack = from => createImageBitmap(from, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    // straight from the file, because the browser keeps an unpacked copy of an <img>; a deck opened without a server cannot fetch
    fetch(img.src).then(r => r.blob()).then(unpack).catch(() => img.decode().then(() => unpack(img))).then(bitmap => {
      map.image = bitmap;
      map.needsUpdate = true;
      gl.initTexture(map); // now, not when the thing wearing it first comes into view
      bitmap.close(); // the graphics card has it; a second copy is a hundred megabytes
      painted = new WeakMap();
      loading--;
      wake();
      later(paintNext);
    }).catch(() => { loading--; console.error(`3D scene: the picture "${id}" did not load`); });
    return map;
  };

  const theme = () => root.dataset.theme || '';
  const draw = (canvas, t, size = 1) => {
    const s = scenes.get(canvas.dataset.scene), w = canvas.width, h = canvas.height;
    if (!s || s.broken) return;
    try {
      renderer();
      if (!s.scene) {
        s.scene = new THREE.Scene();
        s.scene.environmentIntensity = .4;
        s.camera = new THREE.PerspectiveCamera(35, w / h, .1, 200);
        s.camera.position.set(0, 0, 10);
        s.update = s.build({ THREE, scene: s.scene, camera: s.camera, renderer: gl, picture }) || (() => {});
        gl.compile(s.scene, s.camera); // also what is hidden at `still`
      }
      s.scene.environment = env;
      s.update(t, root.dataset.theme === 'light');
      gl.setSize(Math.round(w * size), Math.round(h * size), false);
      gl.render(s.scene, s.camera);
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, w, h);
      g.drawImage(gl.domElement, 0, 0, w, h);
      painted.set(canvas, t === s.still ? theme() : 'moving');
    } catch (err) {
      s.broken = true; // no WebGL, or a mistake in the scene: the rest of the deck still works
      console.error(`3D scene "${canvas.dataset.scene}":`, err);
    }
  };

  const active = () => document.querySelectorAll('.stage > .is-active canvas[data-scene]');
  const still = () => {
    const c = document.body.classList;
    return embed() || calm.matches || (c.contains('kit-edit') && !c.contains('kit-play'));
  };
  const tick = now => {
    frame = 0;
    const list = active();
    if (!list.length) return;
    if (still()) {
      if (![...list].some(stale)) return;
      list.forEach(c => draw(c, scenes.get(c.dataset.scene)?.still, embed() ? .5 : 1));
      letGo();
      return window.refreshThumb?.(list[0].closest('.slide'));
    }
    const times = [...list].map(c => (c.getAnimations()[0]?.currentTime || 0) / 1000);
    // once everything has arrived, what is left moves slowly: 30 pictures a second look the same and cost half
    const settled = times.every((t, k) => t > (scenes.get(list[k].dataset.scene)?.still ?? Infinity));
    if (settled && now - last < 30) return void (frame = requestAnimationFrame(tick));
    list.forEach((c, k) => draw(c, times[k], scale));
    // a slow graphics card gets fewer pixels instead of fewer frames
    slow = now - last > (settled ? 40 : 24) && now - last < 200 ? slow + 1 : Math.max(0, slow - 1);
    last = now;
    if (slow > 20 && scale > .5) { scale -= .125; slow = 0; }
    frame = requestAnimationFrame(tick);
  };
  // still pictures need no 3D engine: a while after they are drawn it gives its memory back, and every scene is built again when it is needed.
  // Not at once: a deck that was just made or changed is played next, and scenes that are built during the talk make it stutter
  let leaving = 0;
  const letGo = () => {
    clearTimeout(leaving);
    leaving = setTimeout(() => {
      if (!gl || !still()) return;
      if (loading) return letGo();
      env.dispose();
      gl.dispose();
      gl.forceContextLoss();
      gl = env = null;
      soon = false;
      scenes.forEach(s => { s.scene = s.camera = s.update = null; });
    }, embed() ? 2500 : 45000);
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };

  // finished pictures for slides not opened yet, one at a time while nothing else is happening
  let soon = false; // somebody is about to present
  const later = window.requestIdleCallback || (fn => setTimeout(fn, 200));
  // a still picture must be there in this theme; to present, the scene must also be built, so that nothing waits on stage
  const stale = c => {
    const s = scenes.get(c.dataset.scene);
    return s && !s.broken && (still() ? painted.get(c) !== theme() || soon && !s.scene : !painted.has(c) || !s.scene);
  };
  const paintNext = () => {
    const next = [...document.querySelectorAll('.stage > .slide:not(.is-active) canvas[data-scene]')].find(stale);
    if (!next) return;
    draw(next, scenes.get(next.dataset.scene).still);
    if (still()) letGo();
    window.refreshThumb?.(next.closest('.slide'));
    later(paintNext);
  };

  window.scenesReady = () => !loading && ![...active()].some(stale); // for picture.js
  // for look.js: the scenes on this slide at second t, at once. `end`: when everything has arrived
  window.scenesAt = t => {
    clearTimeout(leaving);
    const list = [...active()].filter(c => scenes.has(c.dataset.scene));
    list.forEach(c => draw(c, t, .5));
    return { ready: !loading, end: Math.max(0, ...list.map(c => scenes.get(c.dataset.scene).still)) };
  };
  window.scene3d = (name, build, { still = 6 } = {}) => { scenes.set(name, { build, still }); wake(); };
  addEventListener('load', () => {
    wake();
    if (!embed()) addEventListener('pointerover', e => { if (!gl && e.target.closest?.('[data-mode="present"]')) { soon = true; later(paintNext); } });
    if (!embed()) setTimeout(() => later(paintNext), 600);
    // another slide, theme or mode, or slides put back by undo
    let queued = false;
    const changed = new MutationObserver(() => {
      wake();
      if (!queued && !embed()) { queued = true; setTimeout(() => { queued = false; later(paintNext); }, 400); }
    });
    changed.observe(document.querySelector('.stage'), { subtree: true, childList: true, attributeFilter: ['class'] });
    changed.observe(document.body, { attributeFilter: ['class'] });
    changed.observe(root, { attributeFilter: ['data-theme', 'data-look'] });
  });
})();
