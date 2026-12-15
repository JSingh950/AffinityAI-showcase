const AffinityMotion = (() => {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => preference.matches;
  let supported;
  function webgl() {
    if (supported === undefined) {
      try {
        const context = document.createElement('canvas').getContext('webgl');
        supported = Boolean(context);
        context?.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        supported = false;
      }
    }
    return supported;
  }

  function scene(canvas) {
    let visible = true;
    let dirty = true;
    const invalidate = () => { dirty = true; };
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) invalidate();
    }).observe(canvas);
    new ResizeObserver(invalidate).observe(canvas);
    preference.addEventListener('change', invalidate);
    const advance = () => {
      if (!visible || document.hidden || (reduced() && !dirty)) return false;
      dirty = false;
      return true;
    };
    advance.invalidate = invalidate;
    return advance;
  }

  addEventListener('DOMContentLoaded', () => {
    if (!window.THREE || !webgl()) document.body.classList.add('static-scenes');
    const workflow = document.querySelector('.workflow');
    if (!workflow) return;

    const cards = [...workflow.querySelectorAll('.process-card')];
    let scheduled = false;
    function update() {
      scheduled = false;
      const line = innerHeight * .48;
      const index = cards.reduce((nearest, card, index) => {
        const bounds = card.getBoundingClientRect();
        return bounds.top < line ? index : nearest;
      }, 0);
      workflow.dataset.step = index;
      cards.forEach((card, current) => card.classList.toggle('current-step', current === index));
    }
    addEventListener('scroll', () => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    addEventListener('resize', update);
    update();
  });

  return { reduced, scene, webgl };
})();
