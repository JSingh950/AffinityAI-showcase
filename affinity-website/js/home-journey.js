const journey = document.querySelector('.home-journey');
const film = journey.querySelector('video');
const canvas = journey.querySelector('.home-journey__motion');
const context = canvas.getContext('2d');
const intro = journey.querySelector('.home-journey__intro');
const jump = journey.querySelector('.home-journey__jump');
const products = journey.querySelector('.home-journey__products');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const framesPerSecond = 24;
const openingHoldFrames = 5;
const revealStart = 89 / 95;
let progress = 0;
let shownFrame = -1;
let scheduled = false;
let lastUpdate = 0;
let mediaFailed = !context;
let loadingFilm = false;

function seek() {
  if (journey.hasAttribute('data-static') || !Number.isFinite(film.duration) || film.seeking) return;

  const lastFrame = Math.round(film.duration * framesPerSecond) - 1;
  const frame = Math.round(progress * lastFrame);
  if (frame !== shownFrame) film.currentTime = (frame + .15) / framesPerSecond;
}

function presentFrame() {
  if (mediaFailed || reducedMotion.matches || film.seeking || film.readyState < 2) return;

  if (canvas.width !== film.videoWidth || canvas.height !== film.videoHeight) {
    canvas.width = film.videoWidth;
    canvas.height = film.videoHeight;
  }
  context.drawImage(film, 0, 0);
  shownFrame = Math.floor(film.currentTime * framesPerSecond + .001);
  scheduleJourney();
}

function updateJourney(now = performance.now()) {
  scheduled = false;
  const staticView = mediaFailed || reducedMotion.matches;
  journey.toggleAttribute('data-static', staticView);
  const bounds = journey.getBoundingClientRect();
  const travel = Math.max(1, journey.offsetHeight - film.parentElement.offsetHeight);
  const destination = Math.min(1, Math.max(0, -bounds.top / travel));
  if (staticView || Math.abs(destination - progress) < .003) {
    progress = destination;
    lastUpdate = 0;
  } else {
    const elapsed = lastUpdate ? Math.min(48, now - lastUpdate) : 1000 / 60;
    progress += (destination - progress) * (1 - Math.exp(-elapsed / 78));
    lastUpdate = now;
    scheduleJourney();
  }

  const displayed = Math.max(0, shownFrame) / Math.max(1, Math.round(film.duration * framesPerSecond) - 1 || 1);
  const opening = staticView || shownFrame <= openingHoldFrames;
  journey.toggleAttribute('data-opening', opening);
  const reveal = !staticView && displayed >= revealStart;
  journey.toggleAttribute('data-reveal', reveal);
  journey.toggleAttribute('data-past', bounds.bottom <= 0);
  intro.style.visibility = !staticView && displayed > .18 ? 'hidden' : '';
  jump.hidden = staticView;
  products.hidden = !staticView && !reveal;
  film.hidden = staticView;
  canvas.hidden = staticView || shownFrame < 0;
  const stageAspect = canvas.parentElement.clientWidth / canvas.parentElement.clientHeight;
  const filmAspect = 16 / 9;
  const cover = Math.max(stageAspect / filmAspect, filmAspect / stageAspect);
  const panOut = stageAspect < 4 / 3 ? Math.max(0, Math.min(1, (displayed - .69) / .24)) : 0;
  canvas.style.setProperty('--shot-scale', cover + (1 - cover) * panOut * panOut * (3 - 2 * panOut));
  journey.style.setProperty('--journey-shade', Math.min(1, Math.max(0, (displayed - .035) * 4)));
  if (!staticView && !loadingFilm) loadFilm();
  seek();
}

async function loadFilm() {
  loadingFilm = true;
  try {
    const response = await fetch(film.dataset.source);
    if (!response.ok) throw new Error('Unable to load the homepage film');
    const url = URL.createObjectURL(await response.blob());
    film.src = url;
    addEventListener('pagehide', event => {
      if (!event.persisted) URL.revokeObjectURL(url);
    });
  } catch {
    mediaFailed = true;
    scheduleJourney();
  }
}

function scheduleJourney() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(updateJourney);
}

jump.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const start = scrollY + journey.getBoundingClientRect().top;
  const travel = journey.offsetHeight - film.parentElement.offsetHeight;
  window.scrollTo({ top: start + travel, behavior: 'smooth' });
});

film.addEventListener('loadeddata', presentFrame);
film.addEventListener('loadedmetadata', seek);
film.addEventListener('seeked', presentFrame);
film.addEventListener('error', () => {
  mediaFailed = true;
  scheduleJourney();
});
addEventListener('scroll', scheduleJourney, { passive: true });
addEventListener('resize', scheduleJourney);
reducedMotion.addEventListener('change', scheduleJourney);
updateJourney();
