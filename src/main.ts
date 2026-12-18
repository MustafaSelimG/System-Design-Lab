import './style.css';
import './room.css';

const root = document.documentElement;
const mode = root.dataset.mode ?? 'host';

async function boot(): Promise<void> {
  if (mode === 'host') {
    const { bootstrapRoom } = await import('./room.ts');
    await bootstrapRoom();
    return;
  }

  const { bootstrapGame } = await import('./game.ts');
  bootstrapGame(root.dataset.embed === '1');
}

boot().catch(err => {
  console.error('Viber 27 boot failed', err);
  const host = document.getElementById('roomHost');
  const fallback = document.getElementById('roomFallback');
  if (host && fallback) {
    host.classList.add('room-host--failed');
    fallback.hidden = false;
  }
  const canvasRoot = document.getElementById('canvasRoot');
  if (canvasRoot && !canvasRoot.childElementCount) {
    canvasRoot.innerHTML =
      '<div class="stage-fallback"><strong>The studio could not start</strong><span>Reload the page or open the game directly.</span></div>';
  }
});
