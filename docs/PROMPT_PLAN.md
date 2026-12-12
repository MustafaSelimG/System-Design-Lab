# Viber 2027 · Ürün ve Teknik Prompt Planı

## Devam promptu · Atlas boşlukları

## Objective
Finish the Atlas gaps that this pass did not put on the board. Do not edit scenarios that already exist.

## Context
The pool is 28 scenarios. New boards: `rate-limiter`, `ticket-booking`, `stock-book`, `file-sync`. The study guide has four new primer pillars and an "Inside the service" tab. Sources: `abhishekgoyal17/one-stop-system-design-resource` and `abhishekgoyal17/one-stop-low-level-design-resource`.

## Target State
Each item below is either a winnable scenario with a reference-board test, a sim rule that makes that scenario true, or an explicit note that the current engine cannot express it.

## Scope
- Work only in scenario, sim, knowledge, and study UI files.
- Do NOT rewrite existing primer or playground scenarios: URL shortener, timeline, news feed, chat, video upload, ride hailing, payments, observability, crawler, search, sales rank, social graph, KV store, scaling, Mint, query cache, or the eight foundations.

## Acceptance Criteria
- [ ] Unique ID: either a sink for locally generated ids, or leave it documented as impossible on this engine.
- [ ] Typeahead and notification fan-out: add only if the mechanic is not a reskin of query cache or the queue stages.
- [ ] Back-of-envelope drill: RPS to storage to bandwidth, per stage, shown before traffic starts.
- [ ] CAP choice and a region-failover stage, if they are not the same lesson as Stay Up or Reads vs Writes.
- [ ] LLD practice surface for parking lot, LRU, and one booking hold — classes and one concurrency follow-up, not a second traffic game.
- [ ] Hints still must not name the solving component. A reference topology must win inside the budget.

## Action Boundaries
- Proceed on reversible, in-scope edits.
- Stop before adding a component type the renderer cannot draw.

---


## Ürün hedefi

System design mülakatı kavramlarını, oyuncunun servisleri katmanlara yerleştirip
bağladığı ve kapasite/bütçe kısıtları altında canlı trafiği yönettiği 3B bir
tarayıcı simülasyonuyla öğretmek. Oyun 3.500 RPS'ten 1M RPS'e ilerler; tek bir
topolojiyi ezberletmek yerine gecikme, başarı oranı, kapasite ve maliyet
sonuçlarını görünür kılar.

## Katmanlı prompt zinciri

### P1 · System designer — öğrenme ve simülasyon

> Her aşamaya gerçek bir darboğaz, ölçülebilir trafik profili, bütçe, çözüm
> kriteri ve kısa bir öğrenme notu tanımla. Trafiği mimari kenarlar boyunca
> yönlendir; bileşen kapasitesi, kuyruk, gecikme ve maliyeti deterministik olarak
> hesapla. Birden fazla geçerli mimariye izin ver.

### P2 · Backend designer — alan modeli

> Simülasyonu DOM ve Three.js'ten bağımsız, sıkı tipli TypeScript modülü olarak
> kur. Düğümleri, kenarları, aşamaları ve oyun durumunu ayrı tiplerle tanımla.
> Sabit zaman adımıyla çalışan `tick(dt)` API'si ve kapasiteyi, bütçeyi, aşama
> kazanımını test eden Vitest regresyon testleri ekle.

### P3 · Senior UI designer — HUD ve kontrol yüzeyi

> RPS, başarı oranı, p95 gecikme, bütçe, can ve aşama kararlılığını okunaklı HUD
> öğeleriyle göster. Bileşen paleti, seçili düğüm denetçisi, ipucu, aşama
> geçişleri ve hata/kazanma durumları klavye ve dokunmatik girişle kullanılabilsin.

### P4 · Senior web designer — görsel sistem ve erişilebilirlik

> Koyu, sinematik Liquid Glass görsel sistemi; güçlü tipografik hiyerarşi,
> katmanlara göre renk kodlaması ve servis işaretleri oluştur. Mobil güvenli
> alanları kullan; portre ekranda mimarinin tüm katmanlarını kadraja sığdır.
> `prefers-reduced-motion`, WebGL başlatma hatası geri bildirimi ve düşük güçlü
> cihazlar için hafifletilmiş render ayarlarını destekle.

### P5 · 3B sahne ve hareket tasarımı

> Three.js ile prosedürel mühendis karakteri, holografik mimari katmanları,
> servis kartları, Bezier bağlantıları ve akan trafik parçacıkları çiz. Yük
> durumunu renk/parıltıyla, yerleştirmeyi halka efektiyle, aşama sonucunu
> karakter animasyonu ve konfetiyle anlat. Animasyonları tek ana döngüde yönet.

### P6 · Kalite ve yayın

> Vite geliştirme sunucusu, katı TypeScript derlemesi ve Vitest testlerini
> çalıştır. Masaüstü ve mobil görünümü tarayıcıda doğrula; başlangıç, bileşen
> yerleştirme/bağlama, ölçekleme, simülasyon, kazanma ve yeniden başlatma
> akışlarını uçtan uca dene. Kurulum ve çalıştırma adımlarını README'de tut.

## Mevcut mimari

- `src/sim.ts`: saf oyun/simülasyon motoru.
- `src/constants.ts` ve `src/types.ts`: aşama, bileşen ve alan tanımları.
- `src/scene.ts`, `src/player.ts`, `src/vfx.ts`, `src/logos.ts`: Three.js sahnesi
  ve görsel efektler.
- `src/input.ts`, `src/ui.ts`, `src/audio.ts`: giriş, arayüz ve ses.
- `src/main.ts`: uygulama başlangıcı ve tek render/simülasyon döngüsü.
- `tests/sim.test.ts`: aşama çözümleri ve başarısız mimariler için regresyonlar.
