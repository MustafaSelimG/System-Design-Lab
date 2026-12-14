import { audio } from './audio.ts';
import { InputController } from './input.ts';
import type { PlayerMood } from './player.ts';
import { StudioScene } from './scene.ts';
import { Game } from './sim.ts';
import type { FixSuggestion, SimNode } from './types.ts';
import { GameUI } from './ui.ts';
import { VfxSystem } from './vfx.ts';
import './style.css';

function showBootError(): void {
  const errEl = document.getElementById('bootErr');
  if (errEl) errEl.style.display = 'block';
}

function bootstrap(): void {
  const bootEl = document.getElementById('boot');
  const glEl = document.getElementById('gl');
  const palEl = document.getElementById('pal');
  if (!bootEl || !glEl || !palEl) return;

  let studio: StudioScene;
  try {
    studio = new StudioScene(glEl);
  } catch {
    showBootError();
    return;
  }

  const vfx = new VfxSystem();
  let ui: GameUI;
  let input: InputController;

  const game = new Game({
    onPlace: (x, y) => {
      vfx.addRing(x, y);
      audio.play('pop');
    },
    onLose: () => {
      audio.play('bad');
      studio.shake();
      ui.toast(`⚠️ System outage! <b>${game.lives}</b> lives remaining.`);
    },
    onGameOver: () => {
      audio.play('bad');
      ui.showGameOver(() => {
        game.resetAfterGameOver();
        input.select(null);
        input.selectEdge(null);
        ui.syncStage();
      });
    },
    onWinStage: (stage, last) => {
      vfx.confetti();
      audio.play('win');
      ui.showWinStage(
        stage,
        last,
        () => {
          game.advanceStage();
          input.select(null);
          input.selectEdge(null);
          ui.syncStage();
        },
        () => {
          input.select(null);
          input.selectEdge(null);
          ui.syncStage();
          ui.toast('Experiment mode: add components and start traffic again.');
        }
      );
    },
  });

  const handleNodeAction = (node: SimNode, action: string): void => {
    if (action === 'link') {
      input.startLinkFrom(node);
      return;
    }
    if (action === '✕') {
      game.removeNode(node);
      return;
    }
    let updated = true;
    if (action === '⬆') {
      updated = game.trySetScale(node, node.k, node.big ? 0 : 1);
    } else if (action === '−') {
      updated = game.trySetScale(node, node.k - 1, node.big);
    } else if (action === '+') {
      updated = game.trySetScale(node, node.k + 1, node.big);
    } else if (action === '+10') {
      updated = game.trySetScale(node, node.k + 10, node.big);
    }
    if (!updated) {
      ui.toast('Scaling was rejected because the budget limit was reached.');
      return;
    }
    vfx.addRing(node.x, node.y);
    audio.play('pop');
  };

  ui = new GameUI(game, {
    onScenarioChanged: () => {
      input.select(null);
      input.selectEdge(null);
    },
    onNodeAction: handleNodeAction,
    onQuickFix: (node, action: NonNullable<FixSuggestion['action']>) => {
      if (!game.applyQuickFix(node, action)) {
        ui.toast('Quick fix unavailable under the current stage budget or unlock tier.');
        return;
      }
      vfx.addRing(node.x, node.y);
      audio.play('pop');
    },
    onQuickLink: (source, target) => {
      input.connectNodes(source, target);
    },
    onBoardChanged: () => {
      input.select(null);
      input.selectEdge(null);
    },
    onFlipEdge: edge => {
      if (game.flipEdge(edge)) {
        audio.play('link');
        ui.toast('⇄ Connection direction reversed.');
      } else {
        ui.toast('Cannot reverse this connection (would duplicate an edge or target Users).');
      }
    },
    onDeleteEdge: edge => {
      game.removeEdge(edge);
      input.selectEdge(null);
      audio.play('unlink');
    },
    onFocusNode: nodeId => {
      const found = game.N.find(n => n.id === nodeId) ?? null;
      if (found) input.select(found);
    },
  });

  input = new InputController(game, studio, palEl, {
    onSelect: node => ui.syncInspector(node),
    onEdgeSelect: edge => ui.syncEdgeSelection(edge),
    onToast: html => ui.toast(html),
  });

  window.addEventListener('resize', () => {
    studio.fit();
    ui.layout();
  });

  ui.syncStage();
  ui.layout();

  let booted = false;
  let lastTime = performance.now();
  let simAcc = 0;
  let inspTimer = 0;

  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    simAcc += dt;
    while (simAcc >= 0.1) {
      game.tick(0.1);
      simAcc -= 0.1;
    }

    vfx.step(game, dt);

    const active = game.RR >= 1;
    const mood: PlayerMood = game.won
      ? 'win'
      : !game.run
        ? 'idle'
        : active && game.succ < 0.5
          ? 'down'
          : active && game.succ < 0.95
            ? 'busy'
            : 'idle';

    studio.render(now, game, vfx, mood, input.selected, input.draftLink);
    ui.syncWireOverlay(input.getWireOverlayGeometry());
    ui.syncHud();

    inspTimer += dt;
    if (inspTimer >= 0.25) {
      inspTimer = 0;
      if (input.selected) ui.syncInspector(input.selected);
    }

    if (!booted) {
      booted = true;
      bootEl.classList.add('hide');
    }
    window.requestAnimationFrame(frame);
  };

  window.requestAnimationFrame(frame);
  window.setTimeout(() => {
    if (!booted) showBootError();
  }, 6000);
}

bootstrap();
