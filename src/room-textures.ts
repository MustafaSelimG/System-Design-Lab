import * as THREE from 'three';

type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasTex(w: number, h: number, draw: DrawFn, repeat?: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

/** Dark walnut plank floor. Planks run along V (depth of the room). */
export function makeFloorWoodTexture(): THREE.CanvasTexture {
  return canvasTex(
    1024,
    1024,
    (ctx, w, h) => {
      const rnd = mulberry32(11);
      ctx.fillStyle = '#21140e';
      ctx.fillRect(0, 0, w, h);
      const planks = 7;
      const pw = w / planks;
      for (let i = 0; i < planks; i++) {
        const shade = 0.82 + rnd() * 0.32;
        const r = Math.round(48 * shade);
        const g = Math.round(31 * shade);
        const b = Math.round(22 * shade);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(i * pw, 0, pw, h);
        // grain streaks
        for (let s = 0; s < 46; s++) {
          const gx = i * pw + rnd() * pw;
          const alpha = 0.04 + rnd() * 0.09;
          ctx.strokeStyle = rnd() > 0.5 ? `rgba(122,84,56,${alpha})` : `rgba(12,7,5,${alpha + 0.05})`;
          ctx.lineWidth = 0.6 + rnd() * 1.6;
          ctx.beginPath();
          let x = gx;
          ctx.moveTo(x, -10);
          for (let y = 0; y <= h + 20; y += 42) {
            x = gx + Math.sin(y * 0.017 + s) * 5 + (rnd() - 0.5) * 4;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        // cross joints
        const joint = (i % 2 === 0 ? 0.28 : 0.68) * h + (rnd() - 0.5) * 60;
        ctx.fillStyle = 'rgba(8,5,4,0.75)';
        ctx.fillRect(i * pw, joint, pw, 3);
        // plank seam
        ctx.fillStyle = 'rgba(7,4,3,0.85)';
        ctx.fillRect(i * pw, 0, 3, h);
        ctx.fillStyle = 'rgba(120,82,55,0.16)';
        ctx.fillRect(i * pw + 3, 0, 2, h);
      }
    },
    [3.2, 2.6]
  );
}

/** Warm oak desktop; grain runs along U. */
export function makeDeskWoodTexture(): THREE.CanvasTexture {
  return canvasTex(1024, 512, (ctx, w, h) => {
    const rnd = mulberry32(23);
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#a87845');
    grd.addColorStop(0.5, '#96683a');
    grd.addColorStop(1, '#a1713f');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
    // broad tonal bands
    for (let i = 0; i < 10; i++) {
      const y = rnd() * h;
      const bh = 12 + rnd() * 46;
      ctx.fillStyle = rnd() > 0.5 ? `rgba(228,178,116,${0.04 + rnd() * 0.07})` : `rgba(66,40,20,${0.05 + rnd() * 0.08})`;
      ctx.fillRect(0, y, w, bh);
    }
    // grain lines
    for (let s = 0; s < 150; s++) {
      const gy = rnd() * h;
      ctx.strokeStyle = rnd() > 0.45 ? `rgba(64,38,18,${0.05 + rnd() * 0.12})` : `rgba(238,196,138,${0.04 + rnd() * 0.1})`;
      ctx.lineWidth = 0.5 + rnd() * 1.5;
      ctx.beginPath();
      let y = gy;
      ctx.moveTo(-10, y);
      for (let x = 0; x <= w + 20; x += 32) {
        y = gy + Math.sin(x * 0.008 + s * 1.7) * 5 + (rnd() - 0.5) * 2.5;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // two subtle knots
    for (let k = 0; k < 2; k++) {
      const kx = 180 + rnd() * 660;
      const ky = 110 + rnd() * 290;
      for (let r = 22; r > 2; r -= 3) {
        ctx.strokeStyle = `rgba(58,34,16,${0.08 + (22 - r) * 0.008})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 1.9, r * 0.62, 0.15, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  });
}

/** Dark walnut slat grain (vertical). */
export function makeSlatWoodTexture(): THREE.CanvasTexture {
  return canvasTex(128, 512, (ctx, w, h) => {
    const rnd = mulberry32(31);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#3a2617');
    g.addColorStop(0.5, '#4a311e');
    g.addColorStop(1, '#332014');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(122,86,52,0.20)' : 'rgba(14,8,5,0.22)';
      ctx.lineWidth = 0.6 + rnd() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, -10);
      for (let y = 0; y <= h + 10; y += 40) ctx.lineTo(x + Math.sin(y * 0.02 + i) * 2.4, y);
      ctx.stroke();
    }
  });
}

/** Subtle plaster wall noise, tinted through material color. */
export function makeWallTexture(): THREE.CanvasTexture {
  return canvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rnd = mulberry32(41);
      ctx.fillStyle = '#8d97ad';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const s = 1 + rnd() * 4;
        ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.05})` : `rgba(0,0,0,${rnd() * 0.07})`;
        ctx.fillRect(x, y, s, s);
      }
      // faint large stains for a lived-in wall
      for (let i = 0; i < 12; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, 60 + rnd() * 120);
        grad.addColorStop(0, 'rgba(0,0,0,0.05)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
    },
    [2.4, 1.6]
  );
}

/** Neutral cloth micro-texture: use as `map` with a material color multiply. */
export function makeFabricTexture(seed = 7): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx, w, h) => {
    const rnd = mulberry32(seed);
    ctx.fillStyle = '#e4e4e4';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.04})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`;
      ctx.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(rnd() * w, rnd() * h, 2, 1);
    }
  });
}

/** Long-hair strand bump texture: fine vertical grooves for the character. */
export function makeHairTexture(): THREE.CanvasTexture {
  return canvasTex(256, 512, (ctx, w, h) => {
    const rnd = mulberry32(91);
    ctx.fillStyle = '#8a8a8a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x0 = rnd() * w;
      const amp = 3 + rnd() * 8;
      const phase = rnd() * Math.PI * 2;
      const width = 0.8 + rnd() * 2.4;
      const dark = rnd() > 0.45;
      ctx.strokeStyle = dark
        ? `rgba(30,30,30,${0.18 + rnd() * 0.22})`
        : `rgba(220,220,220,${0.12 + rnd() * 0.18})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let y = -10; y <= h + 10; y += 12) {
        const x = x0 + Math.sin((y / h) * Math.PI * 3.2 + phase) * amp;
        if (y < 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // a few flyaway strands catching light
    for (let i = 0; i < 14; i++) {
      const x0 = rnd() * w;
      ctx.strokeStyle = `rgba(240,240,240,${0.18 + rnd() * 0.16})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.bezierCurveTo(x0 + 12, h * 0.3, x0 - 14, h * 0.7, x0 + rnd() * 8, h);
      ctx.stroke();
    }
  }, [3, 2]);
}

/** Patterned wool rug. */
export function makeRugTexture(): THREE.CanvasTexture {
  return canvasTex(1024, 680, (ctx, w, h) => {
    const rnd = mulberry32(53);
    ctx.fillStyle = '#152431';
    ctx.fillRect(0, 0, w, h);
    // outer borders
    const bands: Array<[number, string]> = [
      [26, '#c9b79c'],
      [18, '#152431'],
      [14, '#b85f3f'],
      [10, '#c9b79c'],
      [46, '#1b3040'],
    ];
    let inset = 16;
    for (const [bw, col] of bands) {
      ctx.strokeStyle = col;
      ctx.lineWidth = bw;
      ctx.strokeRect(inset + bw / 2, inset + bw / 2, w - (inset + bw / 2) * 2, h - (inset + bw / 2) * 2);
      inset += bw;
    }
    // diamond lattice
    const cols = ['#c9b79c', '#b85f3f', '#3b7d86', '#d6c6ac'];
    const stepX = 118;
    const stepY = 104;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 6; col++) {
        const cx = 150 + col * stepX + (row % 2 ? stepX / 2 : 0);
        const cy = 160 + row * stepY;
        if (cx > w - 110) continue;
        const c = cols[(row + col) % cols.length];
        ctx.strokeStyle = c;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 30);
        ctx.lineTo(cx + 36, cy);
        ctx.lineTo(cx, cy + 30);
        ctx.lineTo(cx - 36, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.globalAlpha = 0.32;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx + 14, cy);
        ctx.lineTo(cx, cy + 12);
        ctx.lineTo(cx - 14, cy);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    // pile noise
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.085)';
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });
}

/** Night city skyline seen through the window (emissive). */
export function makeCityTexture(): THREE.CanvasTexture {
  return canvasTex(1024, 640, (ctx, w, h) => {
    const rnd = mulberry32(79);
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#05081a');
    sky.addColorStop(0.42, '#101b46');
    sky.addColorStop(0.7, '#3a2a66');
    sky.addColorStop(0.86, '#8a4368');
    sky.addColorStop(1, '#1a1730');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    // hazy moon glow
    const moon = ctx.createRadialGradient(760, 140, 0, 760, 140, 260);
    moon.addColorStop(0, 'rgba(190,215,255,0.35)');
    moon.addColorStop(1, 'rgba(190,215,255,0)');
    ctx.fillStyle = moon;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d9e6ff';
    ctx.beginPath();
    ctx.arc(760, 140, 26, 0, Math.PI * 2);
    ctx.fill();
    // far skyline
    const drawLayer = (baseY: number, maxH: number, col: string, winAlpha: number) => {
      let x = -20;
      while (x < w + 20) {
        const bw = 34 + rnd() * 60;
        const bh = 50 + rnd() * maxH;
        ctx.fillStyle = col;
        ctx.fillRect(x, baseY - bh, bw, bh + 90);
        // windows
        const cols = Math.max(2, Math.floor(bw / 13));
        const rows = Math.max(2, Math.floor(bh / 15));
        for (let c = 0; c < cols; c++) {
          for (let r = 0; r < rows; r++) {
            if (rnd() > 0.58) continue;
            const warm = rnd() > 0.36;
            ctx.fillStyle = warm
              ? `rgba(255,205,130,${winAlpha * (0.45 + rnd() * 0.55)})`
              : `rgba(140,215,255,${winAlpha * (0.35 + rnd() * 0.5)})`;
            ctx.fillRect(x + 6 + c * 12, baseY - bh + 8 + r * 14, 6, 8);
          }
        }
        // rooftop antenna / sign
        if (rnd() > 0.6) {
          ctx.fillStyle = col;
          ctx.fillRect(x + bw * 0.5, baseY - bh - 22, 2, 22);
          ctx.fillStyle = 'rgba(255,90,140,0.9)';
          ctx.fillRect(x + bw * 0.5 - 2, baseY - bh - 26, 6, 6);
        }
        if (rnd() > 0.72) {
          const nc = rnd() > 0.5 ? '#5be7ff' : '#ff5fa8';
          ctx.fillStyle = nc;
          ctx.fillRect(x + 8, baseY - bh + 16, bw * 0.42, 5);
        }
        x += bw + 3 + rnd() * 10;
      }
    };
    drawLayer(520, 250, '#0a1230', 0.75);
    drawLayer(585, 190, '#070c22', 0.9);
    // glowing street band + bokeh
    const streetGlow = ctx.createLinearGradient(0, 540, 0, 640);
    streetGlow.addColorStop(0, 'rgba(255,140,120,0)');
    streetGlow.addColorStop(0.4, 'rgba(255,150,130,0.25)');
    streetGlow.addColorStop(1, 'rgba(20,14,30,1)');
    ctx.fillStyle = streetGlow;
    ctx.fillRect(0, 520, w, 120);
    for (let i = 0; i < 38; i++) {
      const bx = rnd() * w;
      const by = 520 + rnd() * 90;
      const br = 6 + rnd() * 20;
      const colors = ['255,180,110', '110,210,255', '255,110,160', '180,150,255'];
      const grad = ctx.createRadialGradient(bx, by, 0, bx, by, br * 2.2);
      const c = colors[Math.floor(rnd() * colors.length)];
      grad.addColorStop(0, `rgba(${c},0.55)`);
      grad.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, br * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // foreground roofs
    ctx.fillStyle = '#04060e';
    ctx.fillRect(0, 610, w, 30);
    // rain streaks
    ctx.strokeStyle = 'rgba(170,200,255,0.09)';
    for (let i = 0; i < 150; i++) {
      const rx = rnd() * w;
      const ry = rnd() * h * 0.8;
      const len = 18 + rnd() * 40;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * 0.22, ry + len);
      ctx.stroke();
    }
  });
}

export function makeGlowTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function makeMousepadTexture(): THREE.CanvasTexture {
  return canvasTex(512, 300, (ctx, w, h) => {
    const rnd = mulberry32(91);
    ctx.fillStyle = '#161b25';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    // stitched border
    ctx.strokeStyle = 'rgba(240,128,87,0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.setLineDash([]);
    // faint corner mark
    ctx.fillStyle = 'rgba(190,210,240,0.16)';
    ctx.font = '700 26px "Space Grotesk", sans-serif';
    ctx.fillText('v27', 26, h - 26);
  });
}

/** Framed wall art: warm abstract sunset over layered ridges. */
export function makePosterTexture(): THREE.CanvasTexture {
  return canvasTex(512, 680, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#101a2e');
    bg.addColorStop(0.55, '#22304a');
    bg.addColorStop(1, '#3a2a3c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // sun
    const sun = ctx.createRadialGradient(w / 2, 300, 10, w / 2, 300, 190);
    sun.addColorStop(0, '#ffcf9c');
    sun.addColorStop(0.35, '#f08057');
    sun.addColorStop(0.68, 'rgba(240,128,87,0.25)');
    sun.addColorStop(1, 'rgba(240,128,87,0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(w / 2, 300, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6c592';
    ctx.beginPath();
    ctx.arc(w / 2, 300, 86, 0, Math.PI * 2);
    ctx.fill();
    // horizontal sun stripes
    ctx.fillStyle = '#22304a';
    for (let i = 0; i < 4; i++) ctx.fillRect(w / 2 - 100, 318 + i * 20, 200, 7 + i * 2);
    // mountain ridges
    const ridges = [
      ['#1c2b45', 430],
      ['#142136', 490],
      ['#0c1626', 560],
    ] as const;
    ridges.forEach(([col, base], idx) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, base);
      for (let x = 0; x <= w; x += 32) {
        const y = base - Math.sin(x * 0.012 + idx * 1.9) * (34 - idx * 6) - Math.sin(x * 0.031 + idx) * 12;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    });
    // caption block
    ctx.fillStyle = 'rgba(246,240,228,0.92)';
    ctx.font = '700 30px "Space Grotesk", sans-serif';
    ctx.fillText('NIGHT SHIFT', 40, 74);
    ctx.fillStyle = 'rgba(246,240,228,0.55)';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('OBSERVATORY / 27', 42, 100);
  });
}

/** Small embroidered mark on the hoodie back. */
export function makeHoodiePatchTexture(): THREE.CanvasTexture {
  const tex = canvasTex(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(247,236,220,0.92)';
    ctx.font = '700 58px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('v27', w / 2, h / 2 - 8);
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(247,236,220,0.62)';
    ctx.fillText('SYSTEMS', w / 2, h / 2 + 38);
  });
  tex.anisotropy = 8;
  return tex;
}
