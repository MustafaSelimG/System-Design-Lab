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
 * Tracks the pointer over glass surfaces and exposes it as --mx / --my so the
 * CSS specular sheen follows the cursor. One rAF per frame, no layout reads
 * beyond the hovered element's rect.
 */
export function mountLiquidGlass(): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.matchMedia('(pointer: coarse)').matches) return;

  let frame = 0;
  let pending: { el: HTMLElement; x: number; y: number } | null = null;

  const flush = (): void => {
    frame = 0;
    if (!pending) return;
    const { el, x, y } = pending;
    el.style.setProperty('--mx', `${x.toFixed(1)}%`);
    el.style.setProperty('--my', `${y.toFixed(1)}%`);
    pending = null;
  };

  document.addEventListener(
    'pointermove',
    e => {
      const target = e.target instanceof Element ? e.target : null;
      const el = target?.closest<HTMLElement>(GLASS_SELECTOR) ?? null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      pending = {
        el,
        x: ((e.clientX - r.left) / r.width) * 100,
        y: ((e.clientY - r.top) / r.height) * 100,
      };
      if (!frame) frame = requestAnimationFrame(flush);
    },
    { passive: true }
  );
}
