import * as THREE from 'three';
import { RoomScene, SCREEN } from './room-scene.ts';
import { defaultTelemetry, type GameMessage, type GameTelemetry } from './room-types.ts';

type Preset = 'tps' | 'wide' | 'focus';

interface Pose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

const FRAME_W = 1280;
const FRAME_H = 720;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const damp = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

const SCREEN_CENTER = new THREE.Vector3(SCREEN.x, SCREEN.y, SCREEN.z);

function focusPose(width: number, height: number): Pose {
  const aspect = Math.max(0.5, width / Math.max(1, height));
  const dist = 0.95;
  const margin = 1.075;
  const halfW = (SCREEN.w / 2) * margin;
  const halfH = (SCREEN.h / 2) * margin;
  const vFromWidth = 2 * Math.atan(halfW / dist / aspect);
  const vFromHeight = 2 * Math.atan(halfH / dist);
  const fov = (Math.max(vFromWidth, vFromHeight) * 180) / Math.PI;
  return {
    pos: new THREE.Vector3(SCREEN.x, SCREEN.y, SCREEN.z + dist),
    target: SCREEN_CENTER.clone(),
    fov: clamp(fov, 26, 64),
  };
}

/** Rotate the preset camera around its target without leaving the room. */
function orbitPose(base: Pose, yaw: number, pitch: number, zoom: number): Pose {
  const offset = base.pos.clone().sub(base.target);
  const length = Math.max(0.001, offset.length());
  const radius = length * zoom;
  const theta = Math.atan2(offset.x, offset.z) + yaw;
  const phi = clamp(Math.acos(clamp(offset.y / length, -1, 1)) + pitch, 0.62, 1.52);
  return {
    pos: base.target.clone().add(
      new THREE.Vector3(
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.cos(theta)
      )
    ),
    target: base.target.clone(),
    fov: base.fov,
  };
}

/** CSS matrix3d that maps a 1280×720 element onto the projected monitor quad. */
function quadMatrix(quad: Array<{ x: number; y: number }>, w: number, h: number): string {
  const [p0, p1, p2, p3] = quad;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;

  let a: number;
  let b: number;
  let c: number;
  let d: number;
  let e: number;
  let f: number;
  let g: number;
  let hh: number;

  if (Math.abs(sx) < 1e-6 && Math.abs(sy) < 1e-6) {
    a = p1.x - p0.x;
    b = p3.x - p0.x;
    c = p0.x;
    d = p1.y - p0.y;
    e = p3.y - p0.y;
    f = p0.y;
    g = 0;
    hh = 0;
  } else {
    const den = dx1 * dy2 - dx2 * dy1 || 1e-6;
    g = (sx * dy2 - dx2 * sy) / den;
    hh = (dx1 * sy - sx * dy1) / den;
    a = p1.x - p0.x + g * p1.x;
    b = p3.x - p0.x + hh * p3.x;
    c = p0.x;
    d = p1.y - p0.y + g * p1.y;
    e = p3.y - p0.y + hh * p3.y;
    f = p0.y;
  }

  // Re-scale the unit-square homography to element pixel coordinates.
  const m11 = a / w;
  const m21 = b / h;
  const m12 = d / w;
  const m22 = e / h;
  const m14 = g / w;
  const m24 = hh / h;
  return `matrix3d(${m11},${m12},0,${m14},${m21},${m22},0,${m24},0,0,1,0,${c},${f},0,1)`;
}

export async function bootstrapRoom(): Promise<void> {
  const host = document.getElementById('roomHost');
  const canvas = document.getElementById('roomCanvas') as HTMLCanvasElement | null;
  const quadEl = document.getElementById('roomQuad');
  const loading = document.getElementById('roomLoading');
  const fallback = document.getElementById('roomFallback');
  const statusEl = document.getElementById('roomStatus');
  const statusText = document.getElementById('roomStatusText');
  const liveLabel = document.getElementById('roomLiveLabel');
  const stageEl = document.getElementById('roomStage');
  const statsEl = document.getElementById('roomStats');
  const livesEl = document.getElementById('roomLives');
  const hintEl = document.getElementById('roomHint');
  const focusExit = document.getElementById('roomFocusExit');
  const exitBtn = document.getElementById('roomExitFocus');
  const camBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cam]'));

  if (!host || !canvas || !quadEl) return;

  // ---- Live game iframe ----------------------------------------------------
  // Start the game first: it shares this renderer's main thread, so building
  // the room before the frame commits can delay the game by several seconds.
  const frame = document.createElement('iframe');
  frame.className = 'room-frame';
  frame.title = 'Viber 27 system design game';
  frame.src = '?screen=1&embed=1';
  frame.setAttribute('allow', 'autoplay');
  const glare = quadEl.querySelector('.room-glare');
  quadEl.insertBefore(frame, glare);

  await new Promise<void>(resolve => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      resolve();
    };
    frame.addEventListener('load', finish, { once: true });
    window.setTimeout(finish, 3200);
  });

  let scene: RoomScene;
  try {
    scene = new RoomScene(canvas);
  } catch (err) {
    console.error('Room WebGL failed', err);
    host.classList.add('room-host--failed');
    loading?.classList.add('off');
    if (fallback) fallback.hidden = false;
    return;
  }

  let connected = false;
  let telemetry: GameTelemetry = defaultTelemetry();
  let preset: Preset = 'tps';
  // Dev-only handle for visual QA.
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
    (window as unknown as { __room?: unknown }).__room = { scene, host };
  }
  let yaw = 0;
  let pitch = 0;
  let zoom = 1;
  let dragging = false;
  let dragX = 0;
  let dragY = 0;
  let width = Math.max(320, window.innerWidth);
  let height = Math.max(240, window.innerHeight);

  const baseTps: Pose = {
    pos: new THREE.Vector3(1.26, 1.8, 2.32),
    target: new THREE.Vector3(0.02, 1.12, -0.6),
    fov: 30,
  };
  const baseWide: Pose = {
    pos: new THREE.Vector3(2.4, 2.0, 3.1),
    target: new THREE.Vector3(-0.15, 1.05, -0.6),
    fov: 46,
  };
  let baseFocus = focusPose(width, height);

  const current: Pose = {
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 33,
  };
  let cameraReady = false;
  let characterVisible = true;

  const loadingTimer = window.setTimeout(() => loading?.classList.add('off'), 12000);

  function hideLoading(): void {
    window.clearTimeout(loadingTimer);
    loading?.classList.add('off');
  }

  function setStatus(state: 'idle' | 'live' | 'warn', text: string): void {
    if (statusEl) statusEl.dataset.state = state;
    if (statusText) statusText.textContent = text;
    if (liveLabel) liveLabel.textContent = state === 'live' ? 'LIVE' : state === 'warn' ? 'HOLD' : 'LINK';
  }

  function hearts(count: number): string {
    const n = clamp(Math.round(count), 0, 3);
    return '❤'.repeat(n) + '♡'.repeat(3 - n);
  }

  function updateHud(): void {
    if (stageEl) {
      let title = telemetry.stageTitle;
      if (!title) {
        // A state message can land before the game has filled its title node.
        try {
          title = frame.contentDocument?.getElementById('tt')?.textContent?.trim() ?? '';
        } catch {
          title = '';
        }
      }
      stageEl.textContent = title || 'System design studio';
    }
    if (statsEl) {
      if (!telemetry.connected) {
        statsEl.textContent = '—';
      } else {
        const rps = telemetry.rps >= 1000
          ? `${(telemetry.rps / 1000).toFixed(telemetry.rps >= 10000 ? 0 : 1)}k`
          : `${Math.round(telemetry.rps)}`;
        statsEl.textContent = `${rps} rps · ${(telemetry.succ * 100).toFixed(1)}%`;
      }
    }
    if (livesEl) livesEl.textContent = hearts(telemetry.lives);

    if (!connected) {
      setStatus('idle', 'Linking game');
    } else if (telemetry.won) {
      setStatus('warn', 'Stage clear');
    } else if (telemetry.run) {
      setStatus('live', 'Live traffic');
    } else {
      setStatus('idle', 'Game ready');
    }
  }

  function baseFor(p: Preset): Pose {
    if (p === 'wide') return baseWide;
    if (p === 'focus') return baseFocus;
    return baseTps;
  }

  function setPreset(next: Preset, instant = false): void {
    preset = next;
    yaw = 0;
    pitch = 0;
    zoom = 1;
    host!.classList.toggle('room-host--focus', next === 'focus');
    for (const btn of camBtns) {
      const on = btn.dataset.cam === next;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    if (focusExit) focusExit.hidden = next !== 'focus';
    if (hintEl) {
      hintEl.classList.remove('fade');
      hintEl.innerHTML = next === 'focus'
        ? 'Screen focus · <b>Tab</b> or the button below to step back'
        : 'Click the monitor to play · Drag the room to look · Scroll to zoom · <b>3</b> screen focus';
    }
    scheduleHint();

    if (instant) {
      const desired = next === 'focus' ? baseFocus : orbitPose(baseFor(next), 0, 0, 1);
      current.pos.copy(desired.pos);
      current.target.copy(desired.target);
      current.fov = desired.fov;
      cameraReady = true;
    }
  }

  let hintTimer = 0;
  function scheduleHint(): void {
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => hintEl?.classList.add('fade'), preset === 'focus' ? 8000 : 11000);
  }

  function updateCamera(dt: number): void {
    const base = baseFor(preset);
    const desired = preset === 'focus' ? base : orbitPose(base, yaw, pitch, zoom);

    if (!cameraReady) {
      current.pos.copy(desired.pos);
      current.target.copy(desired.target);
      current.fov = desired.fov;
      cameraReady = true;
    } else {
      const rate = dragging ? 15 : 5.5;
      current.pos.lerp(desired.pos, 1 - Math.exp(-rate * dt));
      current.target.lerp(desired.target, 1 - Math.exp(-rate * dt));
      current.fov = damp(current.fov, desired.fov, rate, dt);
    }

    scene.setCameraPose(current.pos, current.target, current.fov);

    const head = scene.getHeadWorld();
    const wantCharacter = preset !== 'focus' && current.pos.distanceTo(head) > 0.72;
    if (wantCharacter !== characterVisible) {
      characterVisible = wantCharacter;
      scene.setCharacterVisible(wantCharacter);
    }
  }

  let lastMatrix = '';
  let revealed = false;
  function applyQuad(): void {
    const matrix = quadMatrix(scene.getScreenQuad(), FRAME_W, FRAME_H);
    if (matrix !== lastMatrix) {
      lastMatrix = matrix;
      quadEl!.style.transform = matrix;
    }
    if (!revealed) {
      revealed = true;
      host!.classList.add('room-host--ready');
    }
  }

  function onResize(): void {
    width = Math.max(320, window.innerWidth);
    height = Math.max(240, window.innerHeight);
    baseFocus = focusPose(width, height);
    scene.resize(width, height);
  }

  // ---- Camera controls -----------------------------------------------------
  for (const btn of camBtns) {
    btn.addEventListener('click', () => {
      setPreset((btn.dataset.cam as Preset) ?? 'tps');
    });
  }
  exitBtn?.addEventListener('click', () => setPreset('tps'));

  canvas.addEventListener('pointerdown', e => {
    if (preset === 'focus' || e.button !== 0) return;
    dragging = true;
    dragX = e.clientX;
    dragY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - dragX;
    const dy = e.clientY - dragY;
    dragX = e.clientX;
    dragY = e.clientY;
    yaw = clamp(yaw - dx * 0.004, -0.62, 0.62);
    pitch = clamp(pitch + dy * 0.0026, -0.34, 0.22);
    scheduleHint();
  });

  const endDrag = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener(
    'wheel',
    e => {
      if (preset === 'focus') return;
      e.preventDefault();
      zoom = clamp(zoom * Math.exp(e.deltaY * 0.0011), 0.62, 1.5);
      scheduleHint();
    },
    { passive: false }
  );

  canvas.addEventListener('dblclick', () => {
    setPreset(preset === 'focus' ? 'tps' : 'focus');
  });

  window.addEventListener('keydown', e => {
    if (e.key === '1') setPreset('tps');
    else if (e.key === '2') setPreset('wide');
    else if (e.key === '3') setPreset('focus');
    else if (e.key === 'Escape' && preset === 'focus') setPreset('tps');
    else if (e.key === 'Tab' && preset === 'focus') {
      e.preventDefault();
      setPreset('tps');
    }
  });

  // ---- Game bridge ---------------------------------------------------------
  window.addEventListener('message', ev => {
    if (ev.source !== frame.contentWindow) return;
    const msg = ev.data as GameMessage | null;
    if (!msg || typeof msg !== 'object' || msg.source !== 'viber-game') return;

    switch (msg.type) {
      case 'state':
        telemetry = { ...telemetry, ...msg.payload, connected: true };
        scene.setTelemetry(telemetry);
        updateHud();
        break;
      case 'pointer':
        telemetry.pointerX = msg.nx;
        telemetry.pointerY = msg.ny;
        telemetry.pointerAt = performance.now();
        scene.setTelemetry(telemetry);
        break;
      case 'event':
        scene.trigger(msg.name);
        break;
      case 'ready':
        connected = true;
        telemetry.connected = true;
        scene.setTelemetry(telemetry);
        hideLoading();
        updateHud();
        break;
      case 'toggle-focus':
        setPreset(preset === 'focus' ? 'tps' : 'focus');
        break;
    }
  });

  // The game may have posted `ready` before the room finished booting; ask it
  // to repeat the handshake until the link is confirmed.
  function sendHello(): void {
    try {
      frame.contentWindow?.postMessage({ source: 'viber-host', type: 'hello' }, '*');
    } catch {
      // The frame is between navigations; the retry loop will catch it.
    }
  }
  frame.addEventListener('load', sendHello);
  sendHello();
  const helloTimer = window.setInterval(() => {
    if (connected) {
      window.clearInterval(helloTimer);
      return;
    }
    sendHello();
  }, 1600);

  window.addEventListener('resize', onResize);

  // ---- Frame loop ----------------------------------------------------------
  onResize();
  setPreset('tps', true);
  updateHud();
  scene.setTelemetry(telemetry);

  let last = performance.now();
  const frameLoop = (now: number): void => {
    const elapsed = Math.max(0.001, (now - last) / 1000);
    const dt = Math.min(0.05, elapsed);
    last = now;
    // Camera easing should track wall-clock time even on slow renderers.
    updateCamera(Math.min(0.25, elapsed));
    applyQuad();
    scene.render(now, dt);
    window.requestAnimationFrame(frameLoop);
  };
  window.requestAnimationFrame(frameLoop);
}
