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
  const embed = () => root.classList.contains('kit-embed'); // a preview in the menu
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let painted = new WeakSet(), gl = null, env = null, frame = 0, scale = 1, slow = 0, last = 0;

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
    img.decode().then(() => createImageBitmap(img, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(bitmap => {
      map.image = bitmap;
      map.needsUpdate = true;
      gl?.initTexture(map); // now, not when the thing wearing it first comes into view
      painted = new WeakSet();
      wake();
      later(paintNext);
    }, () => console.error(`3D scene: the picture "${id}" did not load`));
    return map;
  };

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
      painted.add(canvas);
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
      list.forEach(c => draw(c, scenes.get(c.dataset.scene)?.still, embed() ? .5 : 1));
      if (embed()) letGo();
      return window.refreshThumb?.(list[0].closest('.slide'));
    }
    list.forEach(c => draw(c, (c.getAnimations()[0]?.currentTime || 0) / 1000, scale));
    // a slow graphics card gets fewer pixels instead of fewer frames
    slow = now - last > 24 && now - last < 200 ? slow + 1 : Math.max(0, slow - 1);
    last = now;
    if (slow > 20 && scale > .5) { scale -= .125; slow = 0; }
    frame = requestAnimationFrame(tick);
  };
  // a menu preview is one still picture, so it gives its graphics memory back; a new theme starts it again
  let leaving = 0;
  const letGo = () => {
    clearTimeout(leaving);
    leaving = setTimeout(() => { env?.dispose(); gl?.dispose(); gl?.forceContextLoss(); gl = env = null; }, 2500);
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };

  // finished pictures for slides not opened yet, one at a time while nothing else is happening
  const later = window.requestIdleCallback || (fn => setTimeout(fn, 200));
  const paintNext = () => {
    const next = [...document.querySelectorAll('.stage > .slide:not(.is-active) canvas[data-scene]')].find(c => !painted.has(c) && scenes.has(c.dataset.scene));
    if (!next) return;
    draw(next, scenes.get(next.dataset.scene).still);
    painted.add(next);
    window.refreshThumb?.(next.closest('.slide'));
    later(paintNext);
  };

  window.scene3d = (name, build, { still = 6 } = {}) => { scenes.set(name, { build, still }); wake(); };
  addEventListener('load', () => {
    wake();
    if (!embed()) setTimeout(() => later(paintNext), 600);
    // another slide, theme or mode, or slides put back by undo
    let queued = false;
    new MutationObserver(() => {
      wake();
      if (!queued && !embed()) { queued = true; setTimeout(() => { queued = false; later(paintNext); }, 400); }
    }).observe(document.querySelector('.stage'), { subtree: true, childList: true, attributeFilter: ['class'] });
    new MutationObserver(wake).observe(document.body, { attributeFilter: ['class'] });
    new MutationObserver(wake).observe(root, { attributeFilter: ['data-theme'] });
  });
})();
