# Drawizz

![Drawizz: açık ve koyu temada bağlı şekiller](docs/kapak.webp)

Yerel öncelikli, hesap gerektirmeyen bir çizim tahtası: Windows masaüstü (Tauri) ve Android tablet için.
Hiçbir bulut, üyelik veya telemetri yoktur; tahtalarınız cihazınızda kalır.

## Ekranlar

<p>
  <img src="docs/ekran-1.webp" width="49%" alt="Drawizz: açık ve koyu temada bağlı şekiller 1" />
  <img src="docs/ekran-2.webp" width="49%" alt="Drawizz: açık ve koyu temada bağlı şekiller 2" />
</p>

## Özellikler

- **1.9.0:** Seçili kutuya tek dokunuşla **Dal ekle** (karar ağacı, zihin haritası, organizasyon şeması),
  köşeli oklar, adlandırılmış ve katlanabilen gruplar, yazarken yazı tipi/boyut/renk değiştirme,
  kenardan çekince satıra bölünen metin. Şekil çizince seçime dönme ayarlardan kapatılabilir.
- **1.8.0:** Beyaz tahta görünümü, kalem renkleri, ok uçları, çoklu seçim ve tablet dokunma etkileşimleri geliştirildi. Eşitleme panelinde cihaz adı, pano hedefi ve teslim geçmişi gösterilir.

- Dikdörtgen, elips, elmas, yıldız, üçgen, beşgen, altıgen, çizgi, ok ve serbest çizim araçları.
- Kalemle çizilen şekiller bırakıldığında şekle dönüşür (daire, kutu, elmas, yıldız vb.).
- Taşıma, 8 kollu boyutlandırma, çoğaltma, sıralama, kilitleme ve etiketleme.
- Gruplama (`Ctrl G`), hizalama kılavuzları, stil kopyalama ve düz/kesikli/noktalı çizgi seçenekleri.
- `Ctrl F` ile açık tahtadaki metin, etiket ve formüllerde arama.
- Şekillere bağlanan oklar: şekil taşındığında veya boyutlandığında ok birlikte gelir.
- 43 şablon (integral, türev, ikinci dereceden denklemler, birim çember dahil).
- **M** tuşuyla matematik yazımı: yerel MathJax TeX fontuyla çevrimdışı SVG/PNG çıktısı,
  Türkçe ifadeleri LaTeX'e çevirme desteği.
- Piramit öğesi (2-8 düzenlenebilir seviye).
- Yerel otomatik kayıt ve tahta başına 10 adet dönüşümlü anlık görüntü.
- SVG, PNG, `.drawizz` tahta dosyası ve tüm tahtaların yedeği olarak dışa/içe aktarma.
- Birden çok tahta: satır içi yeniden adlandırma, çoğaltma, silme.
- Klavye öncelikli düzenleme, geri al/yinele, ekrana sığdırma, açık/koyu tuval.
- Türkçe ve İngilizce arayüz; sistem diline göre otomatik seçilir.
- `.excalidraw` dosyalarını tek yönlü içe aktarma (şekil, metin, ok, bağlantı, renk, serbest çizim).
- Aynı yerel Wi-Fi ağındaki iki cihaz arasında sunucusuz tahta aktarımı (Sync).
  **Güvenlik:** Bu aktarım HTTP'dir, şifreli değildir. Yalnızca güvenilir özel ağda
  açık onay ile kullanın; hassas panolar ve herkese açık Wi-Fi için kullanmayın.
  Eşleşme kodu 2 dakika geçerli ve tek kullanımlıktır; başarılı eşleşme 10 dakikalık
  oturum açar. Yeni cihaz/oturum için paylaşımı durdurup tekrar başlatın. İki cihazı
  da bu sürüme güncelleyin.
- Yapay zekâ el yazısı özelliğinin kendi API anahtarınız yalnızca uygulama oturumunun
  belleğinde tutulur. Uygulama kapanınca veya yenilenince anahtarı tekrar girin.
  Önceki sürüm anahtarı yerel depodan geçerli oturuma taşıyıp kayıtlı kopyasını kaldırır.
  Önceden bir anahtar açığa çıktıysa sağlayıcınızdan yenileyin.

## Neler yok

- Çok oyunculu düzenleme, yorumlar, canlı oturumlar, ekip çalışma alanları.
- Bulut senkronizasyonu, internet senkronizasyonu veya kullanıcı hesabı.
- Sunum modu, kurumsal yönetim (SSO, rol, denetim kaydı).
- Excalidraw/Miro/Figma/PowerPoint ile gidiş-dönüş uyumluluğu (yalnızca tek yönlü okuma).

## İndirme

Hazır kurulum dosyaları GitHub **Releases** bölümündedir:

- `Drawizz_<sürüm>_x64-setup.exe` — Windows kurulumu
- `Drawizz_<sürüm>_x64_en-US.msi` — Windows MSI kurulumu
- `Drawizz-<sürüm>-tablet-arm64.apk` — Android tablet (arm64)

> Not: Kurulum dosyaları imza sertifikasıyla değil, geliştirme anahtarıyla paketlenmiştir.

> Kaynak kod macOS desteği de içerir; bu depoda hazır macOS paketi yayımlanmaz ve macOS derlemesi
> burada denenmemiştir.

## Kaynaktan çalıştırma

Gereksinimler: Windows 10/11, WebView2 çalışma zamanı, Node.js 20+, npm 10+.
Kurulum dosyası üretmek için ayrıca Rust (rustup) ve MSVC C++ derleme araçları gerekir.

```powershell
npm install
npm run dev          # Vite geliştirme sunucusu: http://localhost:1420
npm run tauri:dev    # Masaüstü penceresinde çalıştır
npm run tauri:build  # Kurulum dosyası üret
```

`start-dev.bat` dosyasına çift tıklamak da geliştirme sürümünü açar.

## Veriler ve gizlilik

- Tahtalar, ayarlar ve anlık görüntüler yalnızca bu cihazda tutulur.
- Android'de tahtalar otomatik Google yedeğine dahil edilmez. Yedek için dışa aktarmayı kullanın.
- Uygulama çalışma zamanında hiçbir sunucuya istek atmaz; tek ağ kullanımı, sizin başlattığınız
  yerel Wi-Fi eşleştirmesidir (aynı ağdaki iki cihaz arasında doğrudan bağlantı).
- Yedek almak için **Export → All boards** ile `.drawizz` dosyası çıkarabilirsiniz.

## Lisans

MIT — ayrıntılar için [LICENSE](LICENSE) dosyasına bakın.
Üçüncü taraf bileşenler ve lisansları için [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
