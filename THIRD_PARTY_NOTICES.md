# Üçüncü Taraf Bildirimleri

Drawizz, aşağıdaki açık kaynak yazılımları kullanır ve dağıtır. Her bileşen kendi lisansına tabidir;
tam lisans metinleri ilgili paketlerin dosyalarında ve `public/licenses/` altında bulunur.

| Bileşen | Lisans | Kaynak |
| --- | --- | --- |
| Tauri | MIT / Apache-2.0 | https://github.com/tauri-apps/tauri |
| React | MIT | https://github.com/facebook/react |
| React DOM | MIT | https://github.com/facebook/react |
| Vite | MIT | https://github.com/vitejs/vite |
| TypeScript | Apache-2.0 | https://github.com/microsoft/TypeScript |
| MathJax (TeX fontları ve SVG üretimi) | Apache-2.0 | https://github.com/mathjax/MathJax |
| tiny_http (Rust) | MIT / Apache-2.0 | https://github.com/tiny-http/tiny-http |
| ureq / serde / rand / local-ip-address (Rust) | MIT / Apache-2.0 | crates.io |

## Excalidraw uyumluluğu

Drawizz, `.excalidraw` dosyalarını içe aktarabilir. Excalidraw kaynak kodu veya varlıkları pakete dahil
değildir; yalnızca açık JSON dosya biçimi okunur. Excalidraw, MIT lisanslı bir projedir:
https://github.com/excalidraw/excalidraw

## Not

Bu liste bilgilendirme amaçlıdır ve hukuki tavsiye değildir. Bağımlılık sürümleri `package.json`,
`package-lock.json` ve `src-tauri/Cargo.lock` dosyalarında sabitlenmiştir.
