# <img src="extension/swipe-48.png" width="32" alt=""> Swipe Fotos · Review Google Photos in Chrome

Swipe through a search, compare duplicate photos and check your picks in a local bin before moving anything to Google Photos Trash.

**[Download Swipe Fotos 3.4.1](https://github.com/Santiagoc57/SwipeFotos/releases/download/v3.4.1/Swipe-Fotos-3.4.1.zip)** · [Install](#quick-start) · [See duplicate review](#compare-duplicates) · [User guide](docs/guide.md) · [Español](docs/README.es.md)

[![Tests on main](https://github.com/Santiagoc57/SwipeFotos/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Santiagoc57/SwipeFotos/actions/workflows/tests.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-3056D3)](LICENSE)

![Swipe Fotos in Chrome showing a sunset illustration, review progress and controls for the local bin, undo, archive, protect, share and keep](docs/assets/swipe.png)

*Real interface in Spanish, captured with test images. The ZIP includes the Chrome extension, an offline guide in Spanish and an optional [Mac installer](docs/guide.md#mac-setup).*

- **Finish a search in short sessions.** Your decisions carry over when the same photo turns up in another search on the same account and Chrome profile.
- **Keep both shots if you like.** Compare similar photos side by side and verify files before choosing a copy.
- **Change your mind.** Undo the last swipe or restore several local picks together before starting a Google Photos transfer.

## Quick start

You need recent desktop **Google Chrome**, an internet connection and a signed-in [Google Photos](https://photos.google.com/) account. The controls are in Spanish. Manual review needs no Mac helper, API key, GPU or build step.

1. Extract the ZIP to a folder you can keep. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the **`extension`** folder containing `manifest.json`.
3. Reload Google Photos. Search for something with a few results, such as `mountains`. With the grid visible, click **Swipe**. The page scrolls as it collects results.
4. Press **→** to keep one photo, then **Z** to undo. The same photo should return. You can stop here without moving a file in Google Photos.

| In the viewer | Action |
| --- | --- |
| ← · Papelera local | Mark for the local bin |
| → or ↑ · Conservar | Keep |
| ↓ · Archivar | Mark for archive |
| Z · Deshacer | Undo the last decision |
| Space / Enter | Zoom / view summary |

**Moving files is a separate action.** In **Panel → Papelera local**, review the count and filters. **Eliminar todo** or **Eliminar selección** can automatically confirm eligible moves to Google Photos Trash after you approve that queue. Check **Por verificar** for uncertain outcomes. Swipe Fotos never empties Google Photos Trash. Archiving still uses storage.

## Compare duplicates

Open **Panel → Guía inicial** to sync a library for review. In **Duplicados globales**, open **Casi idénticos** to compare thumbnails. Select a keeper, or double-click a thumbnail to keep the whole group. **Verificar archivos** compares downloaded file hashes. A visual match alone can be a different shot.

![Two pairs of test landscapes in the duplicates view. The first pair has one keeper and one pending discard. The second is undecided.](docs/assets/duplicates.png)

### Three ways to start

- **Too many screenshots?** Filter **Capturas de pantalla** by date and exclude documents. Check the matches before selecting a range with Shift.
- **Sorting a trip?** Save a person or place as a filter and use **Filtros y exclusiones**. A saved group reflects the items Google Photos returned.
- **Short on time?** **5 minutos** offers up to 300 eligible items. The clock counts down while you review. You can continue at zero.

[See the dashboard](docs/assets/dashboard.png) · [Filters, backups and troubleshooting](docs/guide.md) · [Changes by version](CHANGELOG.md)

## Requirements and data

| Feature | What it uses |
| --- | --- |
| Swipe and local decisions | The extension reads the Google Photos page and saves review data in your Chrome profile. Google still serves your photos. |
| Browser suggestions | Transformers.js downloads CLIP model files from Hugging Face on first use. Inference runs locally with WebAssembly or optional WebGPU. |
| Indexed visual search | Optional macOS helper and DigUp with EmbeddingGemma 2. The helper stores search vectors locally. [Mac setup](docs/guide.md#mac-setup) |
| Text recognition and video analysis | Optional Mac media module. Building it from this repository requires Swift and the macOS SDK. |
| OpenAI assistance | Optional Mac configuration and your own API key. A confirmed request sends the query or up to four selected thumbnails to OpenAI. API usage may cost money. |

Verified with desktop Chrome on macOS. Other operating systems are unverified. Google Photos layout changes, stacks and unloaded thumbnails can interrupt selection. Automated suggestions can be wrong. Reported sizes can be partial and cannot predict your Google storage quota.

**Already using Swipe Fotos?** [Back up and update in place](docs/guide.md#updates) to preserve your extension identity and decisions.

## Help and contributions

Interested in using Swipe Fotos or building something together? [Get in touch on GitHub](https://github.com/Santiagoc57/SwipeFotos/issues/new?title=Contact%20%7C%20Swipe%20Fotos). Issues are public, so please leave out personal photos and account details.

[Report a bug](https://github.com/Santiagoc57/SwipeFotos/issues/new?template=bug.yml) · [Suggest a feature](https://github.com/Santiagoc57/SwipeFotos/issues/new?template=feature.yml) · [Developer setup and first contribution](CONTRIBUTING.md)

If this helped you sort your library, a GitHub star helps others find it. See [Santiagoc57’s other projects](https://github.com/Santiagoc57), including [LumaPhoto for Android](https://github.com/Santiagoc57/LumaPhoto).

[MIT](LICENSE) · Independent project by Santiagoc57. The extension bundles [Transformers.js](https://github.com/huggingface/transformers.js) ([Apache 2.0](extension/lib/LICENSE-transformers.txt)) and [ONNX Runtime](https://github.com/microsoft/onnxruntime) ([MIT](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)).
