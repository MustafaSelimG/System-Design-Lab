import { audio } from './audio.ts';
import { InputController } from './input.ts';
import { ObservatoryScene } from './observatory.ts';
import { Game } from './sim.ts';
import type { FixSuggestion, SimNode } from './types.ts';
import { GameUI } from './ui.ts';
import { VfxSystem } from './vfx.ts';
import './style.css';

function bootstrap(): void {
  const canvasRootEl = document.getElementById('canvasRoot');
  const palEl = document.getElementById('pal');
  if (!canvasRootEl || !palEl) return;

  let scene: ObservatoryScene;
  try {
    scene = new ObservatoryScene(canvasRootEl);
  } catch (err) {
    canvasRootEl.innerHTML =
      '<div class="stage-fallback"><strong>WebGL could not start</strong><span>Enable hardware acceleration or try another browser to open the 3D observatory.</span></div>';
    console.error(err);
    return;
  }

  const vfx = new VfxSystem();
  let ui: GameUI;
  let input: InputController;
  let simSpeed: 1 | 2 = 1;

  const game = new Game({
    onPlace: (x, y) => {
      vfx.addRing(x, y);
      audio.play('pop');
    },
    onLose: () => {
      audio.play('bad');
      scene.shake();
      ui.toast(`⚠️ System outage! <b>${game.lives}</b> health remaining.`);
    },
    onGameOver: () => {
      audio.play('bad');
      ui.showGameOver(() => {
        game.resetAfterGameOver();
        input.select(null);
        input.selectEdge(null);
        ui.syncStage();
        scene.fitToViewport(game);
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
          scene.fitToViewport(game);
        },
        () => {
          input.select(null);
          input.selectEdge(null);
          ui.syncStage();
          ui.toast('Inspection mode: tweak components or start traffic again.');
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
      audio.play('unlink');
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
      ui.toast('Scaling rejected: stage budget limit reached.');
      return;
    }
    vfx.addRing(node.x, node.y);
    audio.play('pop');
  };

  ui = new GameUI(game, scene, {
    onScenarioChanged: () => {
      input.select(null);
      input.selectEdge(null);
    },
    onNodeAction: handleNodeAction,
    onQuickFix: (node, action: NonNullable<FixSuggestion['action']>) => {
      if (!game.applyQuickFix(node, action)) {
        ui.toast('Quick fix unavailable under current budget or unlocked components.');
        return;
      }
      game.tidyLayout();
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
        ui.toast('Cannot reverse this wire (Users cannot be a target or duplicate edge).');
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
    onSpeedChanged: speed => {
      simSpeed = speed;
    },
  });

  input = new InputController(game, scene, palEl, {
    onSelect: node => ui.syncInspector(node),
    onEdgeSelect: edge => ui.syncEdgeSelection(edge),
    onToast: html => ui.toast(html),
    onToggleTraffic: () => ui.toggleTraffic(),
    onResetBoard: () => ui.resetBoard(),
  });

  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
    (window as unknown as { __viber?: unknown }).__viber = { game, scene, input, ui, vfx };
  }

  window.addEventListener('resize', () => {
    scene.resize();
  });

  ui.syncStage();
  scene.fitToViewport(game);

  let lastTime = performance.now();
  let simAcc = 0;
  let inspTimer = 0;

  const frame = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    simAcc += dt * simSpeed;
    while (simAcc >= 0.1) {
      game.tick(0.1);
      simAcc -= 0.1;
    }

    vfx.step(game, dt * simSpeed);
    scene.render(now, game, vfx, {
      selectedNode: input.selected,
      selectedEdge: input.selectedEdge,
      draft: input.draftWire,
      linkFrom: input.linkFrom,
    });
    ui.syncHud(now);

    inspTimer += dt;
    if (inspTimer >= 0.25) {
      inspTimer = 0;
      if (input.selected) ui.syncInspector(input.selected);
    }

    window.requestAnimationFrame(frame);
  };

  window.requestAnimationFrame(frame);
}

bootstrap();
