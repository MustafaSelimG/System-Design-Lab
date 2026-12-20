import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

describe('dark-only Observatory controls and surfaces', () => {
  it('brands the app as System Design Lab with the SDL logo and favicon assets', () => {
    const html = read('index.html');
    expect(html).toContain('<title>System Design Lab</title>');
    expect(html).toContain('<span class="brand-name">System Design Lab</span>');
    expect(html).toContain('src="./sdl-logo.svg"');
    expect(html).toMatch(/rel="icon"[^>]*favicon\.ico/);
    expect(html).toMatch(/rel="icon"[^>]*type="image\/svg\+xml"[^>]*sdl-logo\.svg/);
    expect(html).not.toContain('Viber 27');
    expect(read('src/sim.ts')).not.toContain('Viber 27');
    for (const file of ['sdl-logo.svg', 'favicon.ico', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png']) {
      expect(existsSync(join(ROOT, 'public', file)), file).toBe(true);
    }
  });

  it('removes the theme toggle and all light-theme switching paths', () => {
    const html = read('index.html');
    const ui = read('src/ui.ts');
    const styles = `${read('src/style.css')}\n${read('src/liquid-glass.css')}`;
    expect(html).not.toMatch(/themeBtn|light theme|Toggle Light/i);
    expect(ui).not.toMatch(/THEME_KEY|themeBtn|setTheme|initTheme/);
    expect(styles).not.toMatch(/data-theme=['"]light['"]/);
    expect(styles).toContain('color-scheme: dark');
  });

  it('uses consistent control sizes while preserving compact canvas controls', () => {
    const styles = read('src/style.css');
    expect(styles).toMatch(/button\s*\{[^}]*min-height:\s*34px/s);
    expect(styles).toMatch(/\.icon-btn\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;[^}]*min-height:\s*34px/s);
    expect(styles).toMatch(/\.studio-bar \.btn-subtle[\s\S]*?height:\s*34px/s);
    expect(styles).toMatch(/\.arch-port\s*\{[^}]*min-height:\s*0/s);
    expect(styles).toMatch(/\.wire-badge\s*\{[^}]*min-height:\s*0/s);
    expect(styles).toMatch(/\.zoom-pill button\s*\{[^}]*min-height:\s*30px/s);
  });

  it('moves Free Mode to the right corner and removes God Mode completely', () => {
    const html = read('index.html');
    const styles = `${read('src/style.css')}\n${read('src/liquid-glass.css')}`;
    expect(html).not.toMatch(/godMode|GODMODE/i);
    expect(styles).not.toMatch(/godMode|\.god-mode/i);
    expect(read('src/ui.ts')).not.toMatch(/godMode|GODMODE/i);
    expect(read('src/sim.ts')).not.toMatch(/godMode/i);
    expect(read('src/case-solutions.ts')).not.toMatch(/godMode/i);
    const left = html.slice(html.indexOf('class="bar-left"'), html.indexOf('class="bar-center"'));
    const right = html.slice(html.indexOf('class="bar-right"'), html.indexOf('</header>'));
    expect(right).toContain('id="freeModeBtn"');
    expect(left).not.toContain('freeModeBtn');
  });

  it('describes throughput and p95 latency and keeps their cards wider but compact', () => {
    const html = read('index.html');
    const styles = read('src/style.css');
    expect(html).toContain('Successfully served requests per second');
    expect(html).toContain('95th-percentile latency');
    expect(styles).toMatch(/\.canvas-stage \.spark-card\s*\{[^}]*width:\s*166px/s);
  });

  it('uses the modeled success rate for successful throughput rather than offered traffic', () => {
    const sim = read('src/sim.ts');
    const ui = read('src/ui.ts');
    expect(sim).toMatch(/get throughputRps\(\)[\s\S]*?admittedRps \* clamp\(this\.succ, 0, 1\)/);
    expect(ui).toContain('this.game.throughputRps');
  });

  it('uses a solid enclosed Observatory environment without starfield or aurora', () => {
    const scene = read('src/observatory.ts');
    expect(scene).toContain('new THREE.Color(0x18202d)');
    expect(scene).toContain('Solid room surfaces replace the open-space skybox and starfield');
    expect(scene).toContain('const backWall');
    expect(scene).toContain('const leftWall');
    expect(scene).toContain('const rightWall');
    expect(scene).not.toMatch(/PointsMaterial|auroraSprites|SKY_FRAG|SphereGeometry\(60/);
    expect(scene).not.toMatch(/GridHelper|const deck|const floor/);
  });

  it('keeps the app backdrop a single solid dark tone without ambient aurora gradients', () => {
    const glass = read('src/liquid-glass.css');
    expect(glass).not.toMatch(/lg-aurora|body::before|lg-drift/);
    expect(glass).toMatch(/body\s*\{[^}]*background:\s*var\(--bg\)/s);
  });

  it('keeps top-bar controls on one row and wraps them symmetrically when narrow', () => {
    const styles = read('src/style.css');
    expect(styles).toMatch(/\.studio-shell \{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
    expect(styles).toMatch(
      /\.studio-bar \.btn-primary,\s*\.studio-bar \.btn-subtle,\s*\.studio-bar \.flow-pill,\s*\.studio-bar \.case-picker-btn \{[^}]*height:\s*34px;[^}]*justify-content:\s*center;[^}]*white-space:\s*nowrap;/s
    );
    expect(styles).toMatch(/\.case-picker-btn \{[^}]*min-width:\s*0;[^}]*max-width:\s*280px;/s);
    expect(styles).toMatch(/@media \(max-width: 1439px\)\s*\{\s*\.brand-name\s*\{\s*display:\s*none;/);
    expect(styles).toMatch(
      /@media \(max-width: 1199px\)\s*\{[\s\S]*?\.studio-bar\s*\{[^}]*flex-wrap:\s*wrap;[^}]*justify-content:\s*center;/s
    );
    expect(styles).toMatch(
      /@media \(max-width: 820px\)\s*\{[\s\S]*?\.bar-left,\s*\.bar-center,\s*\.bar-right\s*\{[^}]*width:\s*100%;[^}]*flex-wrap:\s*wrap;[^}]*justify-content:\s*center;/s
    );
    expect(read('src/ui.ts')).toContain("? 'All Components'");
  });

  it('applies pointer-follow reflection to only one nested glass surface at a time', () => {
    const glass = read('src/liquid-glass.ts');
    const css = read('src/liquid-glass.css');
    expect(glass).toContain('const glass = lastTarget?.closest<HTMLElement>(GLASS_SELECTOR)');
    expect(glass).not.toMatch(/cur = glass\.parentElement/);
    expect(glass).toContain("prev.style.setProperty('--lg-hover', '0')");
    expect(css).toContain('Reset on every glass surface');
    expect(css).toMatch(/\.lab-kpis > div \{[^}]*--lg-hover:\s*0;[^}]*--mx:\s*50%;[^}]*--my:\s*0%;/s);
  });
});
