/**
 * studio-lighting.ts
 * ---------------------------------------------------------------------------
 * Referans görsellerdeki "Pixar stüdyo" görünümü için:
 *   • 3 noktalı ışık: sıcak key + soğuk fill + turkuaz/mor rim (koyu lacivert sahneyle uyumlu)
 *   • RoomEnvironment tabanlı IBL (kumaş sheen ve göz clearcoat'u bununla parlar)
 *   • Zemin gölgesi (ShadowMaterial) — holografik ızgarada karakter "oturur"
 *   • Composer: HalfFloat + 4x MSAA → Bloom → OutputPass (ACES tonemap + sRGB)
 *
 * Mevcut repoda zaten EffectComposer varsa yalnızca createComposer() içindeki
 * `samples: 4`, HalfFloatType ve OutputPass satırlarını al.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export interface StudioRig {
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  rimLeft: THREE.DirectionalLight;
  rimRight: THREE.DirectionalLight;
  groundShadow: THREE.Mesh;
  dispose(): void;
}

/** Renderer ayarları: sRGB, ACES, yumuşak gölge, retina sınırı. */
export function configureRenderer(renderer: THREE.WebGLRenderer): void {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

/**
 * @param focus Karakterin göğüs hizası (ışıklar buraya bakar). Oturan karakter için ~ (0, 1.0, 0).
 * @param floorY Zemin yüksekliği (gölge düzlemi).
 */
export function setupStudioLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  focus = new THREE.Vector3(0, 1.0, 0),
  floorY = 0,
): StudioRig {
  // IBL — r160'ta yansıma gücü materyal başına envMapIntensity ile ayarlanır
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const target = new THREE.Object3D();
  target.position.copy(focus);
  scene.add(target);

  const key = new THREE.DirectionalLight('#ffe2c4', 2.6);
  key.position.set(2.5, 4.0, 3.0).add(focus);
  key.target = target;
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -2.4;
  key.shadow.camera.right = 2.4;
  key.shadow.camera.top = 2.4;
  key.shadow.camera.bottom = -2.4;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.025;

  const fill = new THREE.DirectionalLight('#9fc4ff', 0.7);
  fill.position.set(-3.0, 1.8, 2.5).add(focus);
  fill.target = target;

  // Rim: siluet ayrımı — görsellerdeki turkuaz / mor zemin parıltısıyla aynı aile
  const rimLeft = new THREE.DirectionalLight('#54d6ff', 2.2);
  rimLeft.position.set(-2.6, 2.6, -3.2).add(focus);
  rimLeft.target = target;

  const rimRight = new THREE.DirectionalLight('#8a74ff', 1.6);
  rimRight.position.set(2.8, 2.2, -3.0).add(focus);
  rimRight.target = target;

  const groundShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.ShadowMaterial({ opacity: 0.38 }),
  );
  groundShadow.rotation.x = -Math.PI / 2;
  groundShadow.position.y = floorY + 0.002;
  groundShadow.receiveShadow = true;

  scene.add(key, fill, rimLeft, rimRight, groundShadow);

  return {
    key,
    fill,
    rimLeft,
    rimRight,
    groundShadow,
    dispose() {
      envTex.dispose();
      scene.environment = null;
      scene.remove(key, fill, rimLeft, rimRight, groundShadow, target);
      key.shadow.map?.dispose();
      groundShadow.geometry.dispose();
      (groundShadow.material as THREE.Material).dispose();
    },
  };
}

/** Masa lambası: sıcak SpotLight (gölgeli). position = lamba başı, aimAt = masa yüzeyi. */
export function createDeskLampLight(
  scene: THREE.Scene,
  position: THREE.Vector3,
  aimAt: THREE.Vector3,
): THREE.SpotLight {
  const spot = new THREE.SpotLight('#ffc880', 14, 4.5, 0.75, 0.6, 2);
  spot.position.copy(position);
  spot.target.position.copy(aimAt);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0005;
  scene.add(spot, spot.target);
  return spot;
}

export interface ComposerBundle {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  resize(width: number, height: number): void;
}

/**
 * RenderPass → UnrealBloom → OutputPass.
 * Özel renderTarget verildiğinde composer piksel oranını 1 sayar; bu yüzden
 * boyutları (css px × pixelRatio) olarak veriyoruz — resize() bunu halleder.
 */
export function createComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): ComposerBundle {
  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, {
    type: THREE.HalfFloatType, // HDR bloom bandlanmasın
    samples: 4, // MSAA: saç/kenar tırtıklarını yok eder
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));

  // Yalnızca gerçekten parlayan ekran / lamba bloom'a girsin (threshold yüksek)
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * pr, size.y * pr), 0.32, 0.55, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass()); // tone mapping + sRGB burada uygulanır

  return {
    composer,
    bloom,
    resize(width: number, height: number) {
      const ratio = renderer.getPixelRatio();
      composer.setSize(width * ratio, height * ratio);
    },
  };
}
