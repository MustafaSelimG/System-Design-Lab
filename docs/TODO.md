# Viber 27 · TODO

## Atlas kaynakları (bu tur)

`one-stop-system-design-resource` ve `one-stop-low-level-design-resource` havuzla karşılaştırıldı. URL shortener, feed, chat, ödeme, Uber, crawler, KV, cache, kuyruk ve gözlemlenebilirlik zaten vardı; o senaryolar değiştirilmedi.

- [x] Yeni ve kazanılabilir dört tahta: Rate Limiter, Ticket Booking, Stock Order Book, File Sync.
- [x] Rehbere rate limiting, teslimat garantisi, consistent hashing, retry / bulkhead / circuit breaker eklendi.
- [x] "Inside the service" sekmesi: sınıf, state/strategy, eşzamanlılık ve klasik LLD problemleri.
- [ ] Simülasyonda yerel kimlik üretimi olmadığı için Unique ID senaryosu yok.
- [ ] Typeahead, bildirim çoğaltma, saga ve arama dizini ayrı bileşen istiyor; tahta olarak eklenmedi.
- [ ] Parking lot, LRU, asansör için çalışan sınıf tasarımı yüzeyi yok; yalnız rehberde duruyorlar.

## Bu turda tamamlandı

- [x] Ürün adı her yerde **Viber 27**. "0 → 1M RPS 3D" başlığı kaldırıldı.
- [x] GODMODE çökmesi giderildi. Aç/kapa artık can kaybetmez, "System crashed"
      ekranını açık bırakmaz ve oyun durumunu bozmaz.
- [x] GODMODE açıkken bütçe kapalı, başarı oranı zorla %0. Kapatınca normal
      puanlama ve bütçe aynı tahtayla geri gelir.
- [x] Bağlantı akışı hızlandırıldı: port hedefi 30 → 46 piksel, porttan
      sürükleme, karta 130 piksel yaklaşınca hedefe yapışma, zincir bağlantı,
      Esc ile iptal, C ile seçili düğümden bağlantı başlatma.
- [x] Bağlantı uyarıları System Design Playground kurallarıyla genişletildi
      (sunucu → istemci ters yön, yönlendirme → kuyruk, edge → kuyruk).
- [x] Sahne referans görsele yaklaştırıldı: kulaklık, dizüstü bilgisayar,
      masa altı mavi ışık, arkada cam panel duvarı.
- [x] Karakter paneli sağ ortada; kıyafet, saç modeli, saç rengi, ten rengi ve
      kulaklık aç/kapa seçenekleri eklendi.
- [x] Senaryo havuzu 13 → 26'ya çıkarıldı. Her senaryo iki repodan birine
      kaynak gösteriyor.
- [x] Her senaryoya ölçülebilir geçme kriterleri eklendi (başarı oranı, bütçe,
      topoloji koşulu) ve görev kartında gösteriliyor.
- [x] Tüm ipuçları yeniden yazıldı. İpuçları bileşen adı vermiyor; kısıt,
      ödünleşim ve yön sorusu soruyor. Bu kural test ile korunuyor.
- [x] Bileşen bilgisine "ne zaman kullan" ve "getirdiği maliyet" alanları
      eklendi; denetçi panelinde görünüyor.
- [x] Tüm senaryolar için bütçe içinde kazanılabilirlik kontrolü yapıldı
      (geçici tanı testi ile; sonra silindi).
- [x] 32 test, tip kontrolü ve üretim derlemesi geçiyor.

## İçerik: System Design Primer haritası

Havuzda kullanılan çözümler:

- [x] Pastebin / Bit.ly → `url-shortener`
- [x] Twitter timeline → `twitter-feed`
- [x] Query cache → `query-cache`
- [x] Web crawler → `web-crawler` ve `search-pages`
- [x] Sales rank → `sales-rank`
- [x] Social graph → `social-graph`
- [x] Scaling AWS → `scaling-aws`
- [x] Mint → `mint`
- [x] Key-value store konusu → `kv-store`

Sonraki primer işleri:

- [ ] Primer'daki "Back-of-the-envelope calculations" bölümünü aşama başına
      tahmin alıştırmasına çevir (RPS → QPS → depolama → bant genişliği).
- [ ] CAP ve tutarlılık desenleri için ayrı bir "seçim" senaryosu ekle:
      aynı akışta güçlü ve nihai tutarlılık arasında geçiş yaptır.
- [ ] Failover ve replikasyon bölümünden bir bölge düşme senaryosu ekle.
- [ ] Primer'daki DNS, ters vekil ve mikroservis bölümlerini bileşen
      bilgisine bağla (şu an bileşen listesi 11 tür).
- [ ] `solutions/system_design/template` çözümünü yeni senaryo iskeleti olarak
      kullanılabilir hale getir.

## İçerik: System Design Playground haritası

Havuzda kullanılan panolar:

- [x] Foundations: start simple, more users, stay up, database bottleneck,
      slow work, costs
- [x] Templates: api gateway, news feed, chat app, video upload, global scale,
      ride hailing, payments, observability

Uygulanan uygulama kriterleri:

- [x] "Önce ölç, sonra bileşen ekle": her ipucu ölçülebilir bir sinyalle başlıyor.
- [x] "Bileşen bir sorunu çözer, yenisini getirir": denetçi panelinde
      `Use when` ve `Costs` satırları.
- [x] "Sonuç görünür olmalı": başarı oranı, p95 gecikme, bütçe ve aşama
      kararlılığı HUD'da.
- [x] "Bağlantı yönü kuralları": kötü yönler uyarı ve öneri üretiyor.
- [x] "Maliyet ve karmaşıklık": bütçe zorlaması ve ek kopya maliyeti.

Sonraki playground işleri:

- [ ] Board dışa/içe aktarma (JSON) ekle.
- [ ] "Tidy up" benzeri otomatik yerleşim ekle (kablolar daha az kesişsin).
- [ ] Nesne depolama, arama indeksi, WebSocket, gözlemlenebilirlik ve
      işlev (function) bileşen türlerini oyuna ekle.
- [ ] Terraform benzeri bir "bu tasarımı üretime çevir" özeti ekle.
- [ ] Tema panosu (broken-on-purpose) senaryosunu başlangıçta bozuk tahta ile
      oynanabilir yap.

## Oynanış ve erişilebilirlik

- [ ] Yanlış topolojide darboğazı tahtada vurgula; düğüm başına kuyruk ve
      gecikme görünümünü açıklayıcı hale getir.
- [ ] Klavye ile düğüm yerleştirme ve düğüm taşıma akışı ekle (seçme ve
      bağlantı kurma var).
- [ ] Mobilde düşük kalite / 30 FPS güç tasarrufu seçeneği sun.
- [ ] Aşama başlangıcında ve sonuç ekranında odak yönetimini tamamla.

## İçerik ve tekrar oynanabilirlik

- [ ] Serbest mod ve alternatif mimari hedefleri ekle.
- [ ] Tutarlı hash, circuit breaker ve CAP ödünleşimleri için etkileşimli
      açıklamaları derinleştir.
- [ ] Yerel en iyi skorlar ve paylaşılabilir tur özeti ekle.
- [ ] `?seed=` ile tekrarlanabilir trafik ve aşama varyasyonları ekle.

## Görsel kalite ve dağıtım

- [ ] Gerçek cihazlarda mobil/WebGL performans ve görsel QA yap.
- [ ] GitHub Pages dağıtım iş akışı ekle.
- [ ] Performans profili ve bellek temizliği testleri ekle.

## Avatar araştırması

- [Quaternius Asset License](https://quaternius.com/license.html) oyunlara ve uygulamalara ticari
  kullanım izni veriyor; tek başına varlık olarak yeniden dağıtımı yasaklıyor. Bu projeye uygun,
  oturur pozda ve kulaklıklı bir profil doğrulanamadığı için harici model eklenmedi.
- Sahnedeki avatar Three.js ile üretilmeye devam ediyor; bu sayede oyun çevrimdışı çalışabiliyor ve
  uzak model yükleme hatasına bağımlı olmuyor.
