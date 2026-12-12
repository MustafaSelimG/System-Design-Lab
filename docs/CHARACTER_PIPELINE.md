# Karakter Pipeline: Referans Görselden Üretim Kalitesinde GLB'ye

Hedef: `Viber27` reposundaki procedural (kodla çizilmiş) geliştirici karakterini, model sheet ve workstation
sheet görsellerindeki Pixar tarzı kaliteye taşımak. Repo: Vite + TypeScript + Three.js r160.

> **Dürüst beklenti.** Referans görseller 2B render. Gerçek zamanlı Three.js'te birebir aynı sonuç, üç şeyin
> birleşimiyle gelir: (1) temiz, parçalara ayrılmış, rig'li bir GLB, (2) doğru PBR malzemeler, (3) stüdyo ışığı +
> post-process. Bu pakette 2 ve 3 kod olarak hazır; 1 için prompt'lar ve adımlar var. AI mesh'i doğrudan
> "bitmiş" kabul etme: Blender'da temizlik adımı kaliteyi belirleyen kısım.

## Dosya haritası

| Dosya | Görev |
|---|---|
| `src/character-config.ts` | İsim sözleşmesi, durumlar, ifade/blink/bakış mantığı (saf, testli) |
| `src/character-gltf.ts` | GLB yükleyici, malzeme yükseltme, morph, bakış, animasyon, özelleştirici |
| `src/studio-lighting.ts` | 3 noktalı ışık, IBL, zemin gölgesi, MSAA + Bloom + OutputPass |
| `src/character-integration.ts` | `mountGltfDeveloper()` + oyun olayı → durum eşlemesi |
| `blender/prepare_character.py` | İsim sözleşmesini doğrular, GLB dışa aktarır |
| `scripts/optimize-character.sh` | Meshopt + WebP sıkıştırma (parça adlarını bozmadan) |
| `tests/character-*.test.ts` | 21 test (vitest) |

## Akış

```
Referans sheet ──► (P1) A-pose ortografik görseller ──► Image-to-3D ──► ham GLB
                                                                         │
        public/models/developer.glb ◄── optimize ◄── Blender: parçala, malzeme adları,
                                                      rig, ARKit shape key, animasyon
```

## Seviyeler (süre / kalite)

| Seviye | Ne yaparsın | Sonuç |
|---|---|---|
| 1 | AI mesh + aracın kendi auto-rig'i + hazır animasyon | Hızlı, canlı bir karakter. Saç/kep değişimi ve yüz ifadesi yok |
| 2 | Blender'da parçala + ARKit shape key (Faceit vb.) + isim sözleşmesi | Bu paketin tüm özellikleri çalışır. **Önerilen hedef** |
| 3 | Yüz/saç elle sculpt, normal map bake, el yapımı saç kartları | Sinematik kalite |

---

## Adım 1 — Görsel prompt'lar (Gemini / Midjourney / Flux Kontext)

Mevcut model sheet'i **referans görsel olarak ekle** ve her prompt'un başına aşağıdaki "karakter kimliği"ni yapıştır.
Tutarlılık için her görünümü aynı sohbette, bir önceki görseli düzenleterek üret.

### Karakter kimliği (her prompt'un başına)

```
CHARACTER BIBLE: a stylized 3D animated-feature-film character (Pixar-quality), a friendly software
developer around 30 years old. Warm, approachable, slightly asymmetrical smile. Large expressive warm-brown
eyes with glossy catchlights. Short dark-brown wavy hair, light stubble beard, slightly oversized ears,
soft rounded jaw. Outfit: dark-brown six-panel baseball cap with a curved brim and no logo; olive-green
crew-neck cotton t-shirt with a small light-gray "</>" glyph on the chest; dark indigo straight-leg jeans
with a cuffed hem; gray canvas low-top sneakers with white laces and off-white rubber soles; black
smartwatch on the LEFT wrist. Soft subsurface-scattered skin, fine cotton-jersey weave, denim twill.
About 6.5 heads tall, relaxed shoulders. Keep every detail identical across all images.
```

### P1 — 3D'ye uygun A-pose (en önemli prompt)

```
[CHARACTER BIBLE]
Use the attached model sheet as the exact identity reference.
Generate ONE image: full-body character in a neutral A-pose (arms about 30 degrees away from the body,
palms facing the thighs, fingers relaxed and slightly separated), feet shoulder-width apart, calm
closed-mouth expression, looking straight ahead.
ORTHOGRAPHIC FRONT VIEW, camera at chest height, no perspective distortion, character centered with
margin around the full body. Flat, even studio lighting, plain light-gray (#E8EAED) seamless background,
NO cast shadows, NO floor grid, NO text, NO labels, NO props.
Do not change the face, proportions or outfit.
```

Aynı görseli düzenleterek şu varyantları üret (her biri ayrı görsel):
`ORTHOGRAPHIC BACK VIEW` · `ORTHOGRAPHIC LEFT SIDE VIEW (character faces image-left)` ·
`ORTHOGRAPHIC RIGHT SIDE VIEW` · `3/4 FRONT VIEW at 45 degrees`.
Arka görünüm mevcut sheet'te yok; çoklu görünümlü image-to-3D için gerekli.

### P2 — Saç ve kep varyantları (özelleştirici için)

```
[CHARACTER BIBLE]
Same character, same A-pose, same orthographic front view and background as the attached image.
REMOVE the baseball cap. Hair style: <SHORT tousled dark-brown wavy hair | TIGHT CURLY dark-brown hair |
SHOULDER-LENGTH straight dark-brown hair>. Keep the face, stubble, outfit and proportions identical.
```

```
Isolated dark-brown six-panel baseball cap, curved brim, no logo, three orthographic views (front, side,
top) on a plain light-gray background, flat even lighting, no shadows, no head.
```

Aksesuarlar için aynı kalıp: `Isolated over-ear headset with a boom microphone` / `Isolated round black-framed glasses`.

### P3 — Yüz detayı (sculpt ve doku referansı)

```
[CHARACTER BIBLE]
Head and neck only, no cap, orthographic front, left profile and right profile in one row, neutral
expression, flat even lighting, plain light-gray background, high detail on skin, eyebrows, stubble, ears.
```

### P4 — İfade sheet'i (shape key referansı)

```
[CHARACTER BIBLE]
Head and shoulders, no cap, 4x3 grid, same framing and flat lighting in every cell, plain background.
Cells: 1 neutral; 2 eyes fully closed; 3 big smile; 4 mouth open "ahh"; 5 eyebrows raised, wide eyes;
6 eyebrows lowered, focused; 7 laughing with squinted cheeks; 8 smirk (left); 9 smirk (right);
10 "ooh" lips; 11 looking left; 12 looking right.
```

### P5 — Doku referansları

```
Seamless tileable flat texture, top-down, even lighting, no shadows, no wrinkles, no perspective:
<dark indigo denim twill | olive-green cotton jersey knit | gray canvas fabric>. 1:1, high detail.
```

### P6 — Oturma pozu referansları (animasyon çıkışı için)

```
[CHARACTER BIBLE]
Same character with headset on, seated on a black ergonomic mesh office chair at a standing desk,
orthographic side view, plain light-gray background, flat lighting. Pose: <typing on a keyboard, focused |
lifting a coffee mug to sip | leaning back surprised with raised eyebrows | arms raised celebrating>.
```

---

## Adım 2 — Image-to-3D

2026 itibarıyla öne çıkanlar: **Tripo**, **Meshy**, **Rodin (Hyper3D)**, **Hunyuan3D**, **TRELLIS 2** (açık kaynak).
Sürümler hızlı değişir; güncel olanı seç.

| Araç | Ne zaman |
|---|---|
| Meshy / Tripo | Hızlı sonuç; auto-rig ve hazır animasyon sunarlar (Seviye 1) |
| Rodin / Hunyuan3D | Daha yoğun, temiz geometri; rig'i sen yaparsın (Seviye 2–3) |
| TRELLIS 2 / Hunyuan3D (kendi makinen) | Ücretsiz, kendi GPU'nda |

Ayarlar:

- Girdi: P1'deki **ön + arka + iki yan** görsel (çoklu görünüm modu varsa). Yoksa yalnızca ön görsel.
- Poz: **A-pose** (rig'e uygun). PBR doku: **açık**. Simetri: açık. Hedef: quad / yaklaşık 30K yüz.
- Doku prompt alanı (varsa):

```
Stylized 3D animated-film character. Clean albedo only: NO baked lighting, NO baked shadows, NO ambient
occlusion in the color map. Matte cotton and denim, soft skin, brown cap.
```

"Baked lighting yok" kritik: sahnedeki ışıkların çalışması için dokuda gölge/parlama pişmiş olmamalı.

---

## Adım 3 — Blender (kaliteyi belirleyen adım)

1. **İçe aktar**, ölçeği 1 birim = 1 metre yap (karakter ~1.75 m), `Ctrl+A → Scale`.
2. **Retopoloji**: Quad Remesh (hedef ~25–30K üçgen), detayı yüksek poli'den normal map'e bake et.
3. **Malzeme slotlarını böl** ve aşağıdaki adlarla adlandır (tabloya bak). Yüzleri seçip slot ata.
4. **Parçaları ayır** (`P → Selection`): `Cap`, `Hair_UnderCap`, `Beard`, `Glasses`, `Headset`, saç varyantları.
   AI mesh tek parça gelir; saç/kep/sakalı ayırmak özelleştiricinin çalışması için şart.
5. **Saç varyantları**: P2 ile her stil için ayrı image-to-3D üret, yalnızca saç parçasını al, `Shrinkwrap`
   ile kafaya oturt ve `Hair_Short` / `Hair_Curly` / `Hair_Long` adlarını ver. Kalite için saç kartı
   (hair cards) + alpha doku.
6. **Rig**: araçtan gelen rig yoksa mesh'i **Mixamo**'ya yükle (FBX, A/T-pose), "with skin" indir.
   Kemik adları `mixamorig:Head` gibi gelir; kod `…Head` ile biten kemiği bulur.
7. **Yüz shape key'leri** (ARKit adlarıyla): Faceit gibi bir eklentiyle otomatik, ya da elle. Zorunlu 6'sı:
   `eyeBlinkLeft`, `eyeBlinkRight`, `jawOpen`, `mouthSmileLeft`, `mouthSmileRight`, `browInnerUp`.
   Önerilen: `eyeWide*`, `browDown*`, `cheekSquint*`, `eyeLook{In,Out,Up,Down}{Left,Right}`.
8. **Çalıştır**:
   ```bash
   blender --background developer.blend --python blender/prepare_character.py -- public/models/developer.raw.glb
   ```
   Eksik zorunlu parça varsa çıkış kodu 1 döner ve GLB üretilmez.

### İsim sözleşmesi

| Tür | Ad | Zorunlu | Not |
|---|---|---|---|
| Malzeme | `MAT_Skin`, `MAT_Shirt`, `MAT_Pants`, `MAT_Shoes`, `MAT_Eye` | evet | Taban rengi **düz/nötr** yap; renk özelleştiriciden gelir |
| Malzeme | `MAT_Hair`, `MAT_Beard`, `MAT_ShirtLogo`, `MAT_ShoeSole`, `MAT_Cap`, `MAT_Teeth`, `MAT_Watch`, `MAT_WatchStrap`, `MAT_Headset`, `MAT_Glasses` | hayır | `</>` logosu ayrı malzemede olmalı, yoksa tişört rengi logoyu da boyar |
| Nesne | `Cap`, `Hair_UnderCap`, `Hair_Short`, `Hair_Curly`, `Hair_Long`, `Beard`, `Glasses`, `Headset` | hayır | Adlarda nokta ve boşluk olmasın (Three.js siler) |
| Kemik | `…Head`, `…Neck` ile biten | Head evet | Bakış takibi |
| Morph | ARKit adları | 6 zorunlu | Büyük/küçük harf duyarlı |
| Klip | adında `idle`, `typing`, `coffee`/`drink`, `alert`/`surprise`, `celebrate`/`victory` geçen | hayır | Bulunamazsa yalnızca yüz ifadesi değişir |

---

## Adım 4 — Animasyon

- **Mixamo**: aynı karakteri yükle, oturma/yazma/tepki animasyonlarını ara ("sitting", "typing" gibi),
  **In Place** işaretle, FBX (with skin) indir. Mevcut adları ve oturan varyantları Mixamo'da kendin doğrula.
- Klipleri Blender'da NLA şeridine ekleyip **adlarını yukarıdaki tabloya göre** değiştir, **tek GLB** olarak
  dışa aktar. Ayrı GLB'den klip yüklemek (`extraClipUrls`) çalışır ama iskelet ölçeği birebir aynı olmalı.
- Alternatifler: Meshy hazır animasyonları, Cascadeur (AI destekli keyframe), Blender'da elle.
- Ayakta duran bir "celebrate" klibi masada oturan karakterde garip durur; oturan varyant kullan ya da
  koltuktan kalkan bir sekans hazırla.
- Kod, Mixamo hips X/Z kaymasını kilitler (`lockHipsXZ`), karakter koltukta kalır.

---

## Adım 5 — Optimize

```bash
./scripts/optimize-character.sh public/models/developer.raw.glb public/models/developer.glb
```

Script `meshopt` + `webp` kullanır ve gltf-transform'un varsayılan olarak **açık** gelen `flatten`, `join`,
`palette`, `instance`, `simplify` adımlarını kapatır. Açık kalsalar `Cap`/`Hair_*` nesneleri birleşir,
`MAT_*` malzemeleri tek paletlenir ve özelleştirici çalışmaz.

Hedefler: ≤ 40K üçgen (web), 2K doku, ≤ 6 MB dosya.

---

## Adım 6 — Repoya entegrasyon

Dosyaları kopyala, `public/models/developer.glb` koy. Sonra:

```ts
// main.ts
import { configureRenderer, setupStudioLighting, createComposer } from './studio-lighting';
import { mountGltfDeveloper, stateForEvent } from './character-integration';

configureRenderer(renderer);                       // ACES, sRGB, yumuşak gölge
const rig = setupStudioLighting(scene, renderer);  // key/fill/rim + IBL + zemin gölgesi
const fx = createComposer(renderer, scene, camera);// MSAA + Bloom + OutputPass
window.addEventListener('resize', () => fx.resize(innerWidth, innerHeight));

const mounted = await mountGltfDeveloper(scene, renderer, {
  position: new THREE.Vector3(0, 0, 0.35), // koltuğa göre ayarla (kalça = oturak yüksekliği)
});
if (!mounted) {
  // GLB yok ya da hata: mevcut procedural karakteri (player.ts) kullanmaya devam et
}

// render döngüsü (gerçek kare süresi; sabit sim adımı değil)
const dt = Math.min(clock.getDelta(), 1 / 20);
mounted?.dev.update(dt);
fx.composer.render();

// oyun olayları
mounted?.dev.setState(stateForEvent('deploy-success')); // celebrate → bitince idle
mounted?.dev.setState(stateForEvent('incident'));       // alert → bitince coding
```

Özelleştirici bağlama (alan adlarını `player-options.ts`'teki gerçek tiplere göre uyarla):

```ts
import type { CharacterAppearance } from './character-config';

function toAppearance(o: PlayerOptions): Partial<CharacterAppearance> {
  return {
    outfitColor: o.outfitColor,
    skinTone: o.skinTone,
    hairStyle: o.hairStyle,      // 'cap' | 'short' | 'curly' | 'long'
    hairColor: o.hairColor,
    beard: o.beard,
    glasses: o.glasses,
    headset: o.headset,
  };
}
customizer.onChange((o) => mounted?.dev.setAppearance(toAppearance(o)));
```

Kamera açıları (`45° Right / Front / 45° Left`) mevcut `player-options.ts`'te kalır. Karakter kameraya bakmıyorsa
imleç yerine `dev.lookAtWorld(point)` kullan. Canlı ekranlar (monitör/laptop) procedural masada kalır, değişmez.

Mevcut procedural karakteri hemen silme; GLB yüklenemezse `mountGltfDeveloper` `null` döner ve eski yol çalışır.
Mevcut composer'ın varsa yalnızca `createComposer` içindeki `HalfFloatType`, `samples: 4` ve `OutputPass`
satırlarını al.

---

## Kodlama ajanı için hazır prompt (Claude Code / Cursor)

```
Bu repoda procedural 3D geliştirici karakteri (src/player.ts) var. Yeni GLB tabanlı karakter sistemi
src/character-config.ts, src/character-gltf.ts, src/studio-lighting.ts ve src/character-integration.ts
dosyalarında hazır. Görevin entegrasyon:

1. src/player.ts, src/player-options.ts, src/scene.ts, src/main.ts dosyalarını oku.
2. mountGltfDeveloper() ile public/models/developer.glb yüklensin; başarısız olursa mevcut procedural
   karakter AYNEN çalışmaya devam etsin (fallback). Procedural kodu silme.
3. player-options.ts'teki özelleştirici seçeneklerini CharacterAppearance'a eşle (outfit rengi, saç stili,
   saç rengi, cilt tonu, sakal, gözlük, kulaklık) ve değişimde dev.setAppearance() çağır.
4. Oyun durumlarını (coding, kahve molası, alarm, deploy kutlaması) stateForEvent ile CharacterState'e bağla.
5. Mevcut render ayarlarını configureRenderer / setupStudioLighting / createComposer ile değiştir; mevcut
   bloom ve ACES davranışını koru, MSAA + OutputPass ekle. Canlı monitör/laptop ekranları bozulmasın.
6. dev.update(dt) render döngüsünde gerçek kare süresiyle (dt ≤ 1/20) çağrılsın; sabit simülasyon adımına
   bağlanmasın.
7. `npm run build` ve `npm test` yeşil olmalı. Davranış değiştiren her yere test ekle.
GLB'nin isim sözleşmesi docs/CHARACTER_PIPELINE.md içinde. Sözleşmeyi değiştirme.
```

---

## Kalite kontrol listesi

- [ ] `dev.report.missingMorphs` boş, `hasHeadBone` true
- [ ] Göz kırpınca göz kapakları tamamen kapanıyor; gülümseme yanaklarda çirkin gerilme yapmıyor
- [ ] Omuz/dirsek/bilekte "candy-wrapper" bükülmesi yok (skin weight temiz)
- [ ] Tişört rengi değişince logo rengi değişmiyor
- [ ] 4 saç stili de kafaya oturuyor, kepin altında saç görünüyor
- [ ] Mobilde 60 fps (≤ 40K üçgen, 2K doku)
- [ ] Dokularda pişmiş gölge/parlama yok

## Sorun giderme

| Belirti | Neden / çözüm |
|---|---|
| Karakter çok koyu veya düz | `scene.environment` yok; `setupStudioLighting` çağır. Malzemelerde `toneMapped=false` kalmış olabilir |
| Saç/kep kenarları tırtıklı | MSAA kapalı: `createComposer` içindeki `samples: 4` |
| Karakter arkasını dönmüş | GLB −Z'ye bakıyor: yükleme seçeneğine `rotationY: Math.PI` ekle |
| Baş ters yöne dönüyor | Model +Z'ye bakmalı; Blender glTF dışa aktarımında "+Y Up" açık olsun |
| Klip oynuyor ama karakter kayıyor/çok küçük | Mixamo santimetre ölçeği: Blender'da ölçeği uygula, animasyonu aynı armature'dan al |
| `missingMorphs` dolu | Dışa aktarımda "Shape Keys" açık, `export_apply=False` olmalı |
| Özelleştirici hiçbir şey değiştirmiyor | Malzeme/nesne adları sözleşmeyle eşleşmiyor; `dev.report`'a bak |
| Sıkıştırma sonrası parçalar kayboldu | gltf-transform'da `--join`/`--palette` açık kalmış; scripti kullan |
