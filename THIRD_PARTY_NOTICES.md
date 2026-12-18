# Üçüncü Taraf Bildirimleri

Drawizz’in kendi kodu MIT lisanslıdır. Aşağıda yer alan üçüncü taraf bileşenler kendi lisanslarına
tabidir. Dağıtıma dahil edilen dosyalar `public/licenses/` altında bulunur ve uygulamadaki
**Yardım → Üçüncü taraf lisansları** bölümünde çevrimdışı okunabilir. Bu liste, tüm geçişli
bağımlılıkların envanteri değildir.

| Bileşen | Lisans | Kaynak |
| --- | --- | --- |
| Tauri | MIT / Apache-2.0 | https://github.com/tauri-apps/tauri |
| React | MIT | https://github.com/facebook/react |
| React DOM | MIT | https://github.com/facebook/react |
| Vite | MIT | https://github.com/vitejs/vite |
| TypeScript | Apache-2.0 | https://github.com/microsoft/TypeScript |
| MathJax SVG motoru (`@mathjax/src` 4.1.3) | Apache-2.0 | [Paket](https://www.npmjs.com/package/@mathjax/src/v/4.1.3) · [Lisans](public/licenses/MathJax-Apache-2.0.txt) |
| tiny_http (Rust) | MIT / Apache-2.0 | https://github.com/tiny-http/tiny-http |
| ureq / serde / rand / local-ip-address (Rust) | MIT / Apache-2.0 | crates.io |

## Arayüz yazı tipleri ve ikonlar

| Bileşen | Lisans | Dağıtımdaki metin |
| --- | --- | --- |
| `@fontsource-variable/caveat` 5.3.0 | OFL-1.1 | [Caveat](public/licenses/Caveat-5.3.0-OFL-1.1.txt) |
| `@fontsource-variable/dm-sans` 5.3.1 | OFL-1.1 | [DM Sans](public/licenses/DM-Sans-5.3.1-OFL-1.1.txt) |
| `@fontsource-variable/inter` 5.3.0 | OFL-1.1 | [Inter](public/licenses/Inter-5.3.0-OFL-1.1.txt) |
| `@fontsource-variable/sora` 5.3.0 | OFL-1.1 | [Sora](public/licenses/Sora-5.3.0-OFL-1.1.txt) |
| `@fontsource-variable/source-serif-4` 5.3.1 | OFL-1.1 | [Source Serif 4](public/licenses/Source-Serif-4-5.3.1-OFL-1.1.txt) |
| `@fontsource/jetbrains-mono` 5.3.0 | OFL-1.1 | [JetBrains Mono](public/licenses/JetBrains-Mono-5.3.0-OFL-1.1.txt) |
| `lucide-react` 0.468.0 | ISC | [Lucide React](public/licenses/Lucide-React-0.468.0-ISC.txt) |
| Lucide içindeki [Feather kökenli ikonlar](https://lucide.dev/license) | MIT | [Feather’ın MIT metni](public/licenses/Feather-4.29.2-MIT.txt) |

Fontsource ve Lucide metinleri kilit dosyasındaki npm paketlerinin `LICENSE` dosyalarından aynen
alınmıştır. Feather metni [Feather v4.29.2 kaynağından](https://github.com/feathericons/feather/blob/v4.29.2/LICENSE)
alınmıştır; Feather ayrı bir çalışma zamanı bağımlılığı değildir.

## Matematik glifleri

Formül çıktısı `@mathjax/mathjax-tex-font` 4.1.3 paketinin eski MathJax TeX SVG glif
verilerini kullanır; MathJax 4’ün varsayılan NewCM fontu veya bu TeX paketinin CHTML Web fontu
kullanılmaz. [Paket kaydı](https://www.npmjs.com/package/@mathjax/mathjax-tex-font/v/4.1.3)
Apache-2.0 bildirir; paketteki CHTML `mjx-tex-n.woff2` üstverisi ise MathJax, Inc. telif kaydıyla
OFL-1.1 belirtir. [MathJax ekibi](https://github.com/mathjax/MathJax/issues/1856) JavaScript
lisansını fontun lisansından ayırır. SVG gliflerinin hangi koşullarda yeniden dağıtılabileceği
ayrıca doğrulanmalıdır; buradaki Apache metni motor içindir.

## Şablon kaynakları

- **Business Model Canvas:** [Strategyzer](https://www.strategyzer.com/legal/usage-of-our-tools).
  Drawizz, dokuz bölümlü düzeni kendi tuval öğeleriyle yeniden oluşturur ve tuval altında kaynak
  belirtir.
- **Lean Canvas:** [Ash Maurya / LEANSpark](https://leanspark.ai/leancanvas), [Business Model
  Canvas’tan uyarlama](https://leanspark.ai/compare/lean-canvas-vs-bmc). Drawizz şablonu iki
  kaynağı da belirtir. Bu atıflar ayrı bir yeniden dağıtım izni veya MIT kapsamında ek bir hak
  beyanı değildir. Kullanılan düzenin ve uyarlamaların uygulanabilir lisans koşulları ayrıca
  doğrulanmalıdır.

## Excalidraw uyumluluğu

Drawizz, `.excalidraw` dosyalarını içe aktarabilir. Excalidraw kaynak kodu veya varlıkları pakete dahil
değildir; yalnızca açık JSON dosya biçimi okunur. Excalidraw, MIT lisanslı bir projedir:
https://github.com/excalidraw/excalidraw

## Not

Bu liste bilgilendirme amaçlıdır ve hukuki tavsiye değildir. Bağımlılık sürümleri `package.json`,
`package-lock.json` ve `src-tauri/Cargo.lock` dosyalarında sabitlenmiştir.
