# System Design Lab · TODO

## PC-first 3B oda ve TPS karakter (bu tur)

Varsayılan giriş artık oyunun kendisi değil, oyunun masadaki monitöre yansıtıldığı 3B gece stüdyosu. Oyun iframe içinde çalışıyor; monitör dörtgenine perspektif homografi ile oturuyor ve odadayken tamamen oynanabiliyor.

- [x] Host/screen yönlendirmesi: `/` oda, `/?screen=1` tam ekran oyun, `/?screen=1&embed=1` monitör içi kompakt oyun, `/?room=1` dar ekranda odayı zorlar.
- [x] Prosedürel karakter: oturuş pozisyonu, iki kemikli IK kollar, klavye/fare kullanımı, baş ve göz takibi, nefes, öne eğilme, zafer yumruğu ve çöküş animasyonu.
- [x] Gece stüdyosu sahnesi: meşe masa, krem sandalye, kol lambası, şehir manzaralı pencere, RGB kule, kupa, halı, bias aydınlatma ve monitör parlaması.
- [x] TPS / Wide / Screen kameraları; sürükleyerek yörünge, tekerlekle zoom, `1`/`2`/`3` kısayolları ve odak modunda `Tab` ile geri dönüş.
- [x] `postMessage` köprüsü: 250 ms telemetri, imleç, win/crash/place/lose olayları, hazır el sıkışması ve odak değişimi; HUD'da durum, aşama adı, rps, başarı ve canlar.
- [x] Monitör dörtgeni `matrix3d` homografi ile her karede güncelleniyor; iframe tıklamaları monitörün içine düşüyor.
- [x] 1440×900, 1920×1080 ve 680×900 QA: TPS/Wide/Screen geçişleri, monitörden oynama, `Tab` dönüşü, dar ekran yönlendirmesi; konsol hatası yok.
- [x] Tip kontrolü, 36 test ve üretim derlemesi geçiyor.
- [ ] Sketchfab GLB'si OAuth istediği için indirilemedi; ileride sağlanan bir avatar modeli prosedürel karakterin yerine bağlanabilir.
- [ ] 2K/4K ekranlarda monitör yazılarının okunabilirliği ve karakter detayı için ayrı görsel QA.

## 3B gözlemevi ve fiziksel donanım modelleri

Masa/lamba/karakter sahneleri tamamen kaldırıldı. Yerine katmanlı cam sütunlar ve her bileşen için ayrı fiziksel 3B donanım modeli olan "mimari gözlemevi" geldi.

- [x] Katmanlı cam sütunlar, zemin ızgarası, yıldız/aurora arka planı, PBR oda ortamı, bloom ve kamera fit/zoom/pan eklendi.
- [x] 11 bileşen türünün her biri için özgün 3B model (`src/node-models.ts`): istemci ekibi, CDN küresi, rate-limiter hunisi, load-balancer göbeği, API rafı, Redis dilimleri, Kafka bloğu, tutarlı hash halkası, devre kesici bobinleri, Postgres + replika silindirleri.
- [x] Model üstünde canlı telemetri isim levhaları (kapasite, doluluk, throughput, sağlık); sıkışık sütunlarda levha modelin altına kayıyor.
- [x] Yön bağımsız kalın kablolar: çift port bağlantısı, animasyonlu ok ve paketler, doluluk durumuna göre gizlenen throughput rozetleri.
- [x] Bağlantı seçimi ve kablo aksiyon çubuğu: tıklayınca seçme, yön çevirme (ters yön engellenince uyarı), silme.
- [x] Vaka çözüm planları (`src/case-solutions.ts`): kampanya ve gerçek senaryoların adım adım çözümü canlı tahtaya uygulanıyor; düğüm, kopya, kablo ve ölçüt durumu anında güncelleniyor.
- [x] 3D / Front görünümü, açık/koyu arayüz teması, zoom, pan, fit ve 820 px mobil yerleşim düzeltmeleri.
- [x] 1440×900 ve 1920×1080'de QA: aşama 1, twitter-feed, video-upload, sürükleme, port snap, rozet tıklama, silme, tema, front görünüm; konsol hatası yok.
- [x] 36 test, tip kontrolü ve üretim derlemesi geçiyor.
- [ ] Daha büyük ekranlarda (2K/4K) model ölçeği ve etiket yoğunluğu için ayrı QA.
- [ ] Mobil dokunmatik cihazlarda port sürükleme ve 3B model performansı için gerçek cihaz testi.
- [ ] Katman cam panelleri için ekran uzayında daha belirgin blueprint çizgileri / derinlik ipuçları.

## Atlas kaynakları (bu tur)

`one-stop-system-design-resource` ve `one-stop-low-level-design-resource` havuzla karşılaştırıldı. URL shortener, feed, chat, ödeme, Uber, crawler, KV, cache, kuyruk ve gözlemlenebilirlik zaten vardı; o senaryolar değiştirilmedi.

- [x] Yeni ve kazanılabilir dört tahta: Rate Limiter, Ticket Booking, Stock Order Book, File Sync.
- [x] Rehbere rate limiting, teslimat garantisi, consistent hashing, retry / bulkhead / circuit breaker eklendi.
- [x] "Inside the service" sekmesi: sınıf, state/strategy, eşzamanlılık ve klasik LLD problemleri.
- [ ] Simülasyonda yerel kimlik üretimi olmadığı için Unique ID senaryosu yok.
- [ ] Typeahead, bildirim çoğaltma, saga ve arama dizini ayrı bileşen istiyor; tahta olarak eklenmedi.
- [ ] Parking lot, LRU, asansör için çalışan sınıf tasarımı yüzeyi yok; yalnız rehberde duruyorlar.

## Bu turda tamamlandı

- [x] Ürün adı **System Design Lab**; kısa logo **SDL**. "0 → 1M RPS 3D" başlığı kaldırıldı.
- [x] GODMODE kaldırıldı; sağ köşedeki Free Mode sandbox tüm bileşenleri,
      sınırsız bütçeyi, seçilebilir hedef trafiği ve can kaybı olmadan serbest denemeyi kapsıyor.
- [x] Açık tema tamamen kaldırıldı. Gözlemevi tek renkli kapalı sahne (#18202d);
      taban platformu, ızgara, yıldızlar ve aurora kaldırıldı.
- [x] Üst bar butonları aynı yükseklikte (34 px) ve tek satırda simetrik. 1200 px
      altında ortalanmış satırlara sarıyor; 1920'den 320 px'e taşma yok.
- [x] Sağ panelde pointer takip parlaması yalnızca en yakın cam yüzeyde kalıyor;
      iç içe cam yüzeylerde `--lg-hover`, `--mx`, `--my` sıfırlanıyor.
- [x] 346 test, tip kontrolü ve üretim derlemesi geçiyor.
- [x] Bağlantı akışı hızlandırıldı: port hedefi 30 → 46 piksel, porttan
      sürükleme, karta 130 piksel yaklaşınca hedefe yapışma, zincir bağlantı,
      Esc ile iptal, C ile seçili düğümden bağlantı başlatma.
- [x] Bağlantı uyarıları System Design Playground kurallarıyla genişletildi
      (sunucu → istemci ters yön, yönlendirme → kuyruk, edge → kuyruk).
- [x] Sahne referans görsele yaklaştırıldı: kulaklık, dizüstü bilgisayar,
      masa altı mavi ışık, arkada cam panel duvarı.
- [x] Karakter sahneden tamamen kaldırıldı: model, animasyon, GLB hattı ve
      karakter özelleştirme paneli silindi. Sahne yalnızca masa, monitör,
      dizüstü, lamba ve kupadan oluşuyor.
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
- [x] 33 test, tip kontrolü ve üretim derlemesi geçiyor.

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

- [x] Firebase Hosting'e yayınla: https://system-design-lab.web.app (`firebase.json`, `.firebaserc`, `npm run deploy`; proje `system-design-lab-app`, site `system-design-lab`). README canlı adres ve güncel ekran görüntüsüyle yenilendi.
- [ ] Gerçek cihazlarda mobil/WebGL performans ve görsel QA yap.
- [ ] Alternatif olarak GitHub Pages dağıtım iş akışı ekle.
- [ ] Performans profili ve bellek temizliği testleri ekle.

## Avatar durumu

- Karakter bu turda prosedürel olarak geri geldi: `src/room-character.ts` içinde rig, IK kollar, klavye/fare animasyonu ve baş takibi var.
- Harici GLB/avatar hattı repoda yok. Sketchfab indirmesi kimlik doğrulama istediği için model içe aktarılmadı.
