import './style.css';
import { bootstrapGame } from './game.ts';
import { mountLab } from './lab/view.ts';
import { mountLiquidGlass } from './liquid-glass.ts';
import './liquid-glass.css';

try {
  mountLab();
  mountLiquidGlass();
  bootstrapGame(false);
} catch (err) {
  console.error('System Design Lab boot failed', err);
  const canvasRoot = document.getElementById('canvasRoot');
  if (canvasRoot && !canvasRoot.childElementCount) {
    canvasRoot.innerHTML =
      '<div class="stage-fallback"><strong>The studio could not start</strong><span>Reload the page or enable WebGL to open the 3D architecture studio.</span></div>';
  }
}
