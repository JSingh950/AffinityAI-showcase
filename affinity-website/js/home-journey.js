(() => {
  const journey = document.querySelector('.home-journey');
  const stage = journey.querySelector('.home-journey__stage');
  const film = journey.querySelector('video');
  const canvas = journey.querySelector('canvas');
  const context = canvas.getContext('2d', { alpha: false });
  const jump = journey.querySelector('.home-journey__jump');
  const shortcuts = journey.querySelector('.home-journey__shortcuts');
  const products = journey.querySelector('.home-journey__products');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = t => Math.max(0, Math.min(1, t));
  function ease(from, to, p) {
    const t = clamp((p - from) / (to - from));
    return t * t * (3 - 2 * t);
  }

  let frames, pending, lastTime, tour;
  let start, travel, aspect;
  let progress = 0;
  let velocity = 0;
  let shown = -1;
  let failed = false;
  let world, live, generation = 0;
  let lastDraw = 0, lastPose = -1;
  let onScreen = true;

  function disposeScene() {
    generation++;
    world?.dispose();
    live?.remove();
    world = live = null;
  }

  function videoFallback() {
    disposeScene();
    if (!context) {
      failed = true;
      reset();
      return;
    }
    frames = journeyFrames(film, schedule, () => {
      failed = true;
      reset();
    });
    measure();
  }

  async function startScene() {
    const version = generation;
    live = document.createElement('canvas');
    live.className = 'home-journey__world';
    live.setAttribute('aria-hidden', 'true');
    live.hidden = true;
    stage.prepend(live);
    live.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      if (generation === version) videoFallback();
    });
    try {
      const scene = await createBasin(live);
      if (generation !== version) return scene.dispose();
      world = scene;
      measure();
    } catch (error) {
      if (generation !== version) return;
      console.warn('Using the pre-rendered basin', error);
      videoFallback();
    }
  }

  function schedule() {
    if (!pending && !document.hidden) pending = requestAnimationFrame(update);
  }

  function measure() {
    start = journey.getBoundingClientRect().top + scrollY;
    // Leave a short landing zone so momentum doesn't carry the links away.
    travel = Math.max(1, journey.offsetHeight - stage.offsetHeight * 1.42);
    aspect = stage.clientWidth / stage.clientHeight;
    world?.resize(stage.clientWidth, stage.clientHeight);
    compose(world ? progress : shown < 0 ? 0 : shown / (frames.length - 1));
    schedule();
  }

  // All overlays follow the last *painted* frame, even when decoding stalls.
  function compose(p) {
    const still = reduced.matches || failed;
    const cover = Math.max(aspect / (16 / 9), (16 / 9) / aspect);
    // Pull back at a consistent apparent speed. Keep the three plinths
    // inside the viewport on phones and near-square tablets.
    const wide = aspect < 16 / 9 ? ease(.65, .965, p) : 0;
    const scale = cover * Math.pow(Math.min(1, 1.065 / cover), wide);
    journey.toggleAttribute('data-wide', aspect < 1.65 && p > .62);
    canvas.style.setProperty('--shot-scale', scale);
    canvas.style.setProperty('--edge', (14 * ease(.62, .91, p) * Math.max(0, 1 - aspect / 1.65)) + 'vw');
    journey.style.setProperty('--plate', world ? 0 : 1 - ease(0, .023, p));
    journey.style.setProperty('--intro', 1 - ease(.036, .125, p));
    journey.style.setProperty('--cue', 1 - ease(.003, .043, p));
    journey.style.setProperty('--journey-shade', .46 * ease(.03, .15, p) + .54 * ease(.81, .98, p));
    journey.style.setProperty('--arrival', still ? 1 : ease(.89, .989, p));
    journey.toggleAttribute('data-opening', p < .125);
    journey.toggleAttribute('data-reveal', !still && p > .89);
    shortcuts.inert = p >= .043;
    products.hidden = !still && p <= .89;
    products.inert = !still && p < .925;
    canvas.hidden = !frames || shown < 0;
  }

  function reset() {
    disposeScene();
    frames?.close();
    frames = null;
    tour = null;
    progress = velocity = lastTime = 0;
    shown = -1;
    const still = failed || reduced.matches;
    journey.toggleAttribute('data-static', still);
    jump.hidden = still;
    if (!still) {
      if (window.THREE && AffinityMotion.webgl()) startScene();
      else videoFallback();
    }
    measure();
  }

  // A critically damped response in seconds, independent of display refresh.
  // Cap speed on large wheel bursts, but let scrollbar jumps settle quickly.
  function follow(goal, dt) {
    const gap = goal - progress;
    const rate = 15;
    const decay = Math.exp(-rate * dt);
    const slope = velocity - rate * gap;
    const step = gap + (slope * dt - gap) * decay;
    const limit = (.48 + Math.abs(gap) * 2.5) * dt;
    velocity = (velocity - rate * slope * dt) * decay;
    if (Math.abs(step) > limit) velocity = Math.sign(step) * limit / dt;
    progress = clamp(progress + Math.max(-limit, Math.min(limit, step)));
    if (Math.abs(progress - goal) < .00045 && Math.abs(velocity) < .01) {
      progress = goal;
      velocity = 0;
    }
  }

  function update(time) {
    pending = 0;
    const dt = lastTime ? Math.max(.001, Math.min(.04, (time - lastTime) / 1000)) : 1 / 60;
    lastTime = time;
    journey.toggleAttribute('data-past', scrollY >= start + travel + stage.offsetHeight * 1.42);
    if (!onScreen || (!world && !frames)) return;
    const goal = clamp((scrollY - start) / travel);
    const available = world ? 1 : frames.buffered;
    if (tour) {
      // Let the camera's existing ease-in and landing control the tempo.
      // Wait at the last buffered position instead of skipping missing views.
      if (available > progress) {
        progress = Math.min(1, available, progress + dt / 6);
        window.scrollTo({ top: start + travel * progress, behavior: 'instant' });
      }
    } else {
      follow(Math.min(goal, available), dt);
    }

    if (world) {
      const moving = tour || progress !== goal || velocity;
      if (moving || time - lastDraw >= 32 || live.hidden) {
        lastDraw = time;
        world.draw(progress, time / 1000);
        if (live.hidden || progress !== lastPose) {
          live.hidden = false;
          compose(progress);
          lastPose = progress;
        }
      }
      schedule();
    } else {
      const target = Math.round(progress * (frames.length - 1));
      if (target !== shown) {
        const painted = frames.paint(context, target, shown);
        if (painted !== shown) {
          shown = painted;
          compose(shown / (frames.length - 1));
        }
      }
    }

    if (tour && progress === 1 && (world || shown === frames.length - 1)) {
      if (tour.keyboard) products.querySelector('a').focus({ preventScroll: true });
      tour = null;
    }
    if (tour ? progress < available : progress !== Math.min(goal, available) || velocity) schedule();
    else lastTime = 0;
  }

  function interrupt() {
    tour = null;
    schedule();
  }
  jump.addEventListener('click', event => {
    if (failed || reduced.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    velocity = 0;
    tour = { keyboard: event.detail === 0 };
    schedule();
  });
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    addEventListener(event, interrupt, { passive: true });
  }
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) schedule();
  }).observe(stage);
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', measure);
  document.addEventListener('visibilitychange', () => {
    lastTime = 0;
    schedule();
  });
  reduced.addEventListener('change', reset);
  addEventListener('pagehide', () => {
    cancelAnimationFrame(pending);
    pending = 0;
    disposeScene();
    frames?.close();
    frames = null;
    shown = -1;
  });
  addEventListener('pageshow', event => { if (event.persisted) reset(); });
  reset();
})();
