import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GltfDeveloper } from '../src/character-gltf.ts';

/** WebGL'siz, sentetik "GLB": kemik zinciri + morph'lu kafa + parça nesneleri + klip. */
function makeFakeGltf() {
  const scene = new THREE.Group();

  const hips = new THREE.Bone();
  hips.name = 'mixamorigHips';
  const spine = new THREE.Bone();
  spine.name = 'mixamorigSpine';
  const neck = new THREE.Bone();
  neck.name = 'mixamorigNeck';
  const head = new THREE.Bone();
  head.name = 'mixamorigHead';
  hips.add(spine);
  spine.add(neck);
  neck.add(head);
  scene.add(hips);

  const skin = new THREE.MeshStandardMaterial({ name: 'MAT_Skin.001', color: '#ffffff' });
  const shirt = new THREE.MeshStandardMaterial({ name: 'MAT_Shirt' });
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(), skin);
  headMesh.name = 'Head';
  headMesh.morphTargetDictionary = { eyeBlinkLeft: 0, eyeBlinkRight: 1, jawOpen: 2, mouthSmileLeft: 3, mouthSmileRight: 4, browInnerUp: 5 };
  headMesh.morphTargetInfluences = [0, 0, 0, 0, 0, 0];
  scene.add(headMesh);

  const body = new THREE.Mesh(new THREE.BoxGeometry(), shirt);
  body.name = 'Body';
  scene.add(body);

  for (const n of ['Cap', 'Hair_UnderCap', 'Hair_Short', 'Hair_Curly', 'Hair_Long', 'Beard', 'Glasses', 'Headset']) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'MAT_Cap' }));
    m.name = n;
    scene.add(m);
  }

  const typing = new THREE.AnimationClip('Mixamo.com|Typing_01', 1, [
    new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 1], [5, 90, 7, 9, 92, 11]),
  ]);
  return { scene, animations: [typing] };
}

// constructor private → test içinde köprü
const make = (opts = {}) =>
  new (GltfDeveloper as unknown as new (g: unknown, l: unknown, o: unknown) => GltfDeveloper)(makeFakeGltf(), {}, opts);

describe('GltfDeveloper (sentetik GLB)', () => {
  it('malzemeleri MeshPhysicalMaterial\'a yükseltir ve ".001" ekini atar', () => {
    const dev = make();
    const mats: THREE.Material[] = [];
    dev.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) mats.push(m.material as THREE.Material);
    });
    expect(mats.every((m) => m instanceof THREE.MeshPhysicalMaterial)).toBe(true);
    expect(dev.report.materials).toContain('MAT_Skin');
    expect(dev.report.materials).toContain('MAT_Shirt');
    expect(dev.report.missingMaterials).toContain('MAT_Pants');

    const shirt = mats.find((m) => m.name === 'MAT_Shirt') as THREE.MeshPhysicalMaterial;
    expect(shirt.sheen).toBe(1);
  });

  it('setAppearance renk ve görünürlüğü uygular', () => {
    const dev = make();
    dev.setAppearance({ outfitColor: '#ff0000', hairStyle: 'curly', beard: false, glasses: true, headset: false });
    const get = (n: string) => dev.root.getObjectByName(n)!;
    expect(get('Hair_Curly').visible).toBe(true);
    expect(get('Cap').visible).toBe(false);
    expect(get('Hair_Short').visible).toBe(false);
    expect(get('Beard').visible).toBe(false);
    expect(get('Glasses').visible).toBe(true);
    expect(get('Headset').visible).toBe(false);

    let shirtColor = '';
    dev.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === 'MAT_Shirt') {
        shirtColor = '#' + (m.material as THREE.MeshPhysicalMaterial).color.getHexString();
      }
    });
    expect(shirtColor).toBe('#ff0000');
    expect(dev.getAppearance().hairStyle).toBe('curly');
  });

  it('klip eşleştirir ve hips X/Z kaymasını kilitler (Y serbest)', () => {
    const gltf = makeFakeGltf();
    const Ctor = GltfDeveloper as unknown as new (g: unknown, l: unknown, o: unknown) => GltfDeveloper;
    const dev = new Ctor(gltf, {}, {});
    expect(dev.report.stateClips.coding).toBe('Mixamo.com|Typing_01');
    expect(dev.report.stateClips.coffee).toBeNull();

    const v = Array.from(gltf.animations[0].tracks[0].values);
    expect([v[0], v[2], v[3], v[5]]).toEqual([5, 7, 5, 7]); // x,z sabit
    expect([v[1], v[4]]).toEqual([90, 92]); // y hareketi korunur

    dev.setState('coding');
    expect(dev.state).toBe('coding');
    expect(() => dev.update(1 / 60)).not.toThrow();
  });

  it('klibi olmayan durum hata atmaz, yalnızca ifadeyi değiştirir', () => {
    const dev = make();
    expect(() => dev.setState('celebrate')).not.toThrow();
    expect(dev.state).toBe('celebrate');
    for (let i = 0; i < 120; i++) dev.update(1 / 60);
    const head = dev.root.getObjectByName('Head') as THREE.Mesh;
    expect(head.morphTargetInfluences![3]).toBeGreaterThan(0.8); // mouthSmileLeft
  });

  it('göz kırpar (eyeBlinkLeft bir ara > 0.9)', () => {
    const dev = make();
    const head = dev.root.getObjectByName('Head') as THREE.Mesh;
    let max = 0;
    for (let i = 0; i < 60 * 12; i++) {
      dev.update(1 / 60);
      max = Math.max(max, head.morphTargetInfluences![0]);
    }
    expect(max).toBeGreaterThan(0.9);
  });

  it('bakış ofseti birikmez: sabit hedefte baş dönüşü sınırlı kalır, hedef sıfırlanınca geri döner', () => {
    const dev = make();
    const headBone = dev.root.getObjectByName('mixamorigHead') as THREE.Bone;
    const base = headBone.quaternion.clone();

    dev.setLookTarget(1, 0);
    for (let i = 0; i < 600; i++) dev.update(1 / 60);
    const turned = headBone.quaternion.angleTo(base);
    expect(turned).toBeGreaterThan(0.2);
    expect(turned).toBeLessThan(0.6); // 0.55 rad * 0.7 ≈ 0.385 + boyun payı ayrı kemikte

    dev.setLookTarget(0, 0);
    for (let i = 0; i < 600; i++) dev.update(1 / 60);
    // ofset hâlâ uygulanmış karede kalıntı ~0 olmalı
    expect(headBone.quaternion.angleTo(base)).toBeLessThan(0.01);
  });

  it('dispose hata atmaz', () => {
    const dev = make();
    expect(() => dev.dispose()).not.toThrow();
  });
});
