/**
 * character-integration.ts
 * ---------------------------------------------------------------------------
 * main.ts / player.ts içinden çağrılacak ince katman.
 *
 *   const mounted = await mountGltfDeveloper(scene, renderer, { position: SEAT_POS });
 *   if (!mounted) { useProceduralCharacter(); }   // GLB yok / hata → mevcut procedural karakter
 *
 *   // render döngüsünde (gerçek kare süresiyle, sabit sim adımıyla DEĞİL):
 *   mounted?.dev.update(Math.min(frameDt, 1 / 20));
 *
 *   // oyun olayları:
 *   mounted?.dev.setState(stateForEvent('deploy-success'));
 */
import * as THREE from 'three';
import { GltfDeveloper, type LoadOptions } from './character-gltf.ts';
import type { CharacterState } from './character-config.ts';

export interface MountOptions extends Omit<LoadOptions, 'maxAnisotropy'> {
  url?: string;
  /** İmleci takip et (varsayılan: true). */
  trackPointer?: boolean;
}

export interface MountedDeveloper {
  dev: GltfDeveloper;
  unmount(): void;
}

export async function mountGltfDeveloper(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  opts: MountOptions = {},
): Promise<MountedDeveloper | null> {
  const { url = '/models/developer.glb', trackPointer = true, ...loadOpts } = opts;

  let dev: GltfDeveloper;
  try {
    dev = await GltfDeveloper.load(url, {
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
      ...loadOpts,
    });
  } catch (err) {
    console.warn(`[character] GLB yüklenemedi (${url}) → procedural karaktere dönülüyor.`, err);
    return null;
  }

  scene.add(dev.root);

  // Sözleşme ihlallerini geliştirme sırasında yüksek sesle söyle
  const r = dev.report;
  console.info(`[character] ${r.triangles.toLocaleString()} üçgen, ${r.clips.length} klip`, r);
  if (!r.hasHeadBone) console.warn('[character] "Head" kemiği bulunamadı → bakış takibi kapalı.');
  if (r.missingMorphs.length) console.warn('[character] Eksik morph target:', r.missingMorphs.join(', '));
  if (r.missingMaterials.length) console.info('[character] Bulunmayan malzemeler:', r.missingMaterials.join(', '));

  const onMove = (e: PointerEvent) => {
    dev.setLookTarget((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
  };
  const onLeave = () => dev.setLookTarget(0, 0);
  if (trackPointer) {
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
  }

  return {
    dev,
    unmount() {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      dev.dispose();
    },
  };
}

/** Oyun olayı → karakter durumu. Repodaki gerçek olay adlarına göre uyarla. */
export type GameEvent = 'idle' | 'coding' | 'coffee-break' | 'incident' | 'deploy-success';

export function stateForEvent(event: GameEvent): CharacterState {
  switch (event) {
    case 'coffee-break':
      return 'coffee';
    case 'incident':
      return 'alert';
    case 'deploy-success':
      return 'celebrate';
    case 'coding':
      return 'coding';
    default:
      return 'idle';
  }
}
