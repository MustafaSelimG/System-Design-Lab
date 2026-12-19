import { TY } from './constants.ts';
import { scalingTag } from './scaling.ts';
import type { NodeTypeId, SimNode } from './types.ts';

export interface LogoBrand {
  /** File under public/logos/ */
  file: string;
  /** Human name of the real product / app */
  label: string;
  /** Brand accent used for tile borders and canvas glows */
  accent: string;
}

/**
 * Every component type is represented by the real product / app logo that
 * matches its primary implementation example.
 */
export const NODE_BRAND: Record<NodeTypeId, LogoBrand> = {
  client: { file: 'chrome.svg', label: 'Web browser', accent: '#4285F4' },
  cdn: { file: 'cloudflare.svg', label: 'Cloudflare', accent: '#F38020' },
  rl: { file: 'envoy.svg', label: 'Envoy', accent: '#AC6199' },
  lb: { file: 'nginx.svg', label: 'NGINX', accent: '#009639' },
  api: { file: 'nodejs.svg', label: 'Node.js', accent: '#5FA04E' },
  redis: { file: 'redis.svg', label: 'Redis', accent: '#FF4438' },
  kafka: { file: 'kafka.svg', label: 'Apache Kafka', accent: '#D7DBE2' },
  ch: { file: 'vitess.svg', label: 'Vitess', accent: '#F16728' },
  cb: { file: 'hystrix.png', label: 'Hystrix', accent: '#FFB454' },
  db: { file: 'postgresql.svg', label: 'PostgreSQL', accent: '#4169E1' },
  rep: { file: 'postgresql.svg', label: 'PostgreSQL', accent: '#4E9EE8' },
};

const BRAND = {
  chrome: { file: 'chrome.svg', label: 'Chrome', accent: '#4285F4' },
  android: { file: 'android.svg', label: 'Android', accent: '#34A853' },
  postman: { file: 'postman.svg', label: 'Postman', accent: '#FF6C37' },
  cloudflare: { file: 'cloudflare.svg', label: 'Cloudflare', accent: '#F38020' },
  akamai: { file: 'akamai.svg', label: 'Akamai', accent: '#0096D6' },
  aws: { file: 'aws.svg', label: 'AWS', accent: '#FF9900' },
  nginx: { file: 'nginx.svg', label: 'NGINX', accent: '#009639' },
  envoy: { file: 'envoy.svg', label: 'Envoy', accent: '#AC6199' },
  nodejs: { file: 'nodejs.svg', label: 'Node.js', accent: '#5FA04E' },
  go: { file: 'go.svg', label: 'Go', accent: '#00ADD8' },
  spring: { file: 'spring.svg', label: 'Spring', accent: '#6DB33F' },
  redis: { file: 'redis.svg', label: 'Redis', accent: '#FF4438' },
  kafka: { file: 'kafka.svg', label: 'Apache Kafka', accent: '#D7DBE2' },
  rabbitmq: { file: 'rabbitmq.svg', label: 'RabbitMQ', accent: '#FF6600' },
  sqs: { file: 'sqs.svg', label: 'Amazon SQS', accent: '#FF4F8B' },
  postgresql: { file: 'postgresql.svg', label: 'PostgreSQL', accent: '#4169E1' },
  mysql: { file: 'mysql.svg', label: 'MySQL', accent: '#4479A1' },
  sqlserver: { file: 'sqlserver.svg', label: 'SQL Server', accent: '#CC292B' },
  vitess: { file: 'vitess.svg', label: 'Vitess', accent: '#F16728' },
  mongodb: { file: 'mongodb.svg', label: 'MongoDB', accent: '#00ED64' },
  hystrix: { file: 'hystrix.png', label: 'Hystrix', accent: '#FFB454' },
} satisfies Record<string, LogoBrand>;

/** Match the example names in TY[...].examples to their real app logos. */
const EXAMPLE_BRANDS: Array<{ match: string; brand: LogoBrand }> = [
  { match: 'Web browser', brand: BRAND.chrome },
  { match: 'Mobile app', brand: BRAND.android },
  { match: 'API client', brand: BRAND.postman },
  { match: 'Cloudflare', brand: BRAND.cloudflare },
  { match: 'Akamai', brand: BRAND.akamai },
  { match: 'CloudFront', brand: BRAND.aws },
  { match: 'NGINX', brand: BRAND.nginx },
  { match: 'Envoy', brand: BRAND.envoy },
  { match: 'Elastic Load', brand: BRAND.aws },
  { match: 'Node.js', brand: BRAND.nodejs },
  { match: 'Go service', brand: BRAND.go },
  { match: 'Spring', brand: BRAND.spring },
  { match: 'Redis', brand: BRAND.redis },
  { match: 'Kafka', brand: BRAND.kafka },
  { match: 'RabbitMQ', brand: BRAND.rabbitmq },
  { match: 'SQS', brand: BRAND.sqs },
  { match: 'PostgreSQL', brand: BRAND.postgresql },
  { match: 'MySQL', brand: BRAND.mysql },
  { match: 'SQL Server', brand: BRAND.sqlserver },
  { match: 'Aurora', brand: BRAND.aws },
  { match: 'Vitess', brand: BRAND.vitess },
  { match: 'MongoDB', brand: BRAND.mongodb },
  { match: 'Hystrix', brand: BRAND.hystrix },
];

export function exampleBrand(example: string): LogoBrand | null {
  for (const entry of EXAMPLE_BRANDS) {
    if (example.includes(entry.match)) return entry.brand;
  }
  return null;
}

export function logoAssetUrl(file: string): string {
  const base = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/';
  return new URL(`logos/${file}`, base).href;
}

export function renderLogoImg(file: string, className = '', extra = ''): string {
  const cls = className ? ` class="${className}"` : '';
  return `<img${cls} src="${logoAssetUrl(file)}" alt="" draggable="false" decoding="async"${extra} />`;
}

/** Real product logo for a component type (replaces the old generic glyph). */
export function renderNodeSvg(type: NodeTypeId, sizeClass = ''): string {
  const brand = NODE_BRAND[type];
  return renderLogoImg(brand.file, `node-logo${sizeClass ? ` ${sizeClass}` : ''}`, ` data-logo="${type}"`);
}

// ---- Canvas logo bank (layer blueprints, 3D cards) -------------------------

const imageCache = new Map<string, HTMLImageElement>();
const loadedListeners = new Set<() => void>();

function notifyLoaded(): void {
  for (const cb of Array.from(loadedListeners)) cb();
}

/** Subscribe to logo image load events (used to repaint canvas textures). */
export function onLogosLoaded(cb: () => void): () => void {
  loadedListeners.add(cb);
  return () => loadedListeners.delete(cb);
}

/** Returns the loaded logo image, or null while it is still decoding. */
export function getLogoImage(file: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = imageCache.get(file);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.onload = () => notifyLoaded();
    img.onerror = () => notifyLoaded();
    img.src = logoAssetUrl(file);
    imageCache.set(file, img);
    return null;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Warm the cache for every component logo as soon as the module loads. */
if (typeof Image !== 'undefined') {
  for (const brand of Object.values(NODE_BRAND)) getLogoImage(brand.file);
}

/** Draw an image fitted inside a box while preserving its aspect ratio. */
export function drawLogoContained(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  pad = 0
): void {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const boxW = Math.max(1, w - pad * 2);
  const boxH = Math.max(1, h - pad * 2);
  const scale = Math.min(boxW / iw, boxH / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + pad + (boxW - dw) / 2, y + pad + (boxH - dh) / 2, dw, dh);
}

function formatCapShort(cap?: number, k = 1, big: 0 | 1 = 0, sc?: 1): string {
  if (!cap) return 'unlimited';
  const total = cap * (sc ? k : 1) * (big ? 4 : 1);
  if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(total % 1_000_000 === 0 ? 0 : 1)}M RPS`;
  if (total >= 1000) return `${Math.round(total / 1000)}k RPS`;
  return `${Math.round(total)} RPS`;
}

export function drawNodeCard(canvas: HTMLCanvasElement, node: SimNode, selected: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const def = TY[node.t];
  const brand = NODE_BRAND[node.t];
  const scaleX = canvas.width / 512;
  const scaleY = canvas.height / 256;

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.clearRect(0, 0, 512, 256);

  ctx.fillStyle = selected ? 'rgba(18, 28, 64, 0.98)' : 'rgba(9, 13, 30, 0.97)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 244, 38);
  ctx.fill();

  ctx.lineWidth = selected ? 10 : 8;
  ctx.strokeStyle = selected ? '#7dd3fc' : def.c;
  ctx.stroke();

  if (selected) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
    ctx.beginPath();
    ctx.roundRect(16, 16, 480, 224, 30);
    ctx.stroke();
  }

  // Brand logo tile
  ctx.fillStyle = 'rgba(9, 17, 36, 0.96)';
  ctx.beginPath();
  ctx.roundRect(26, 48, 124, 136, 26);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = brand.accent;
  ctx.stroke();

  const img = getLogoImage(brand.file);
  if (img) {
    drawLogoContained(ctx, img, 44, 66, 88, 100, 0);
  } else {
    ctx.fillStyle = brand.accent;
    ctx.beginPath();
    ctx.arc(88, 116, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp high-contrast component title auto-fitted to card width
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let titleSize = 42;
  ctx.font = `700 ${titleSize}px "Space Grotesk", system-ui, sans-serif`;
  while (ctx.measureText(def.n).width > 314 && titleSize > 28) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px "Space Grotesk", system-ui, sans-serif`;
  }
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 6;
  ctx.fillText(def.n, 170, 108, 320);

  // Legible high-contrast capacity / scale subtitle
  const capLabel = formatCapShort(def.cap, node.k, node.big, def.sc);
  const sub = def.sc
    ? `${scalingTag(node) || '1 copy'} · ${capLabel}${node.t === 'kafka' ? ` · q ${Math.round(node.q / 1000)}k` : ''}`
    : node.t === 'client'
      ? 'entry point'
      : `fixed · ${capLabel}`;

  ctx.fillStyle = selected ? '#bae6fd' : '#d6e3ff';
  ctx.font = '600 30px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText(sub, 170, 164, 320);
  ctx.restore();
}
