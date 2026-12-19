const GLASS_SELECTOR = [
  '.studio-bar',
  '.dock-left',
  '.dock-right',
  '.kpi-pill',
  '.spark-card',
  '.canvas-legend',
  '.zoom-pill',
  '.cable-pill',
  '.flow-panel',
  '.modal-card',
  '.toast',
  '.pal-item',
  '.sol-step',
  '.seg-toggle',
  '.panel-tabs',
  '.case-picker-btn',
  '.lab-pane',
  '.lab-card',
  '.lab-gate',
  '.btn-primary',
  '.btn-accent',
  '.btn-subtle',
  '.icon-btn',
].join(',');

/**
 * Tracks the pointer over glass surfaces and exposes pixel coordinates (--mx / --my)
 * plus hover state (--lg-hover) across all hovered glass ancestors so the specular
 * reflection stays crisp, proportional, and cleanly fades out on pointer leave.
 */
export function mountLiquidGlass(): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.matchMedia('(pointer: coarse)').matches) return;

  let frame = 0;
  let lastClientX = 0;
  let lastClientY = 0;
  let lastTarget: Element | null = null;
  const activeEls = new Set<HTMLElement>();

  const clearInactive = (nextEls: Set<HTMLElement>): void => {
    for (const prev of activeEls) {
      if (!nextEls.has(prev)) {
        prev.style.setProperty('--lg-hover', '0');
        activeEls.delete(prev);
      }
    }
  };

  const flush = (): void => {
    frame = 0;
    const nextEls = new Set<HTMLElement>();
    let cur: Element | null = lastTarget;
    while (cur) {
      const glass = cur.closest<HTMLElement>(GLASS_SELECTOR);
      if (!glass) break;
      nextEls.add(glass);
      cur = glass.parentElement;
    }

    clearInactive(nextEls);

    for (const el of nextEls) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      el.style.setProperty('--mx', `${(lastClientX - r.left).toFixed(1)}px`);
      el.style.setProperty('--my', `${(lastClientY - r.top).toFixed(1)}px`);
      el.style.setProperty('--lg-hover', '1');
      activeEls.add(el);
    }
  };

  document.addEventListener(
    'pointermove',
    e => {
      lastTarget = e.target instanceof Element ? e.target : null;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (!frame) frame = requestAnimationFrame(flush);
    },
    { passive: true }
  );

  document.addEventListener(
    'pointerleave',
    () => {
      lastTarget = null;
      clearInactive(new Set());
    },
    { passive: true }
  );
}
