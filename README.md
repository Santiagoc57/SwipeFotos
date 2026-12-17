<p align="center"><img src="docs/assets/banner.svg" alt="Swipe Fotos" width="100%"></p>

<p align="center">
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Local AI" src="https://img.shields.io/badge/AI-runs%20locally-34A853">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.1-blue">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

**English** · [Español](docs/README.es.md)

A Chrome extension that turns Google Photos search results into a swipe deck: ← delete, ↑ keep, ↓ archive.
A local AI model (runs in your browser, nothing is uploaded) suggests the junk first.
**It never deletes anything by itself** — at the end it only *selects* the photos you marked, and you press the trash button.

## Features

- **Swipe review** with keyboard or trackpad, undo, zoom, muted autoplay for videos, date on every photo.
- **Local AI triage** (Transformers.js + ONNX Runtime, optional GPU): grids for *Junk*, *Archive*, *Duplicates* and *Blurry or dark*, plus free-text search inside results (`people`, `night`, `red car`).
- **Your own categories**: give a name and a description, choose delete / archive / just show, and preview the 24 closest matches.
- **Review by date**: walks a month or year at a time, with "Next month →" at the end.
- **By size**: asks Google for each original's file size (without downloading it) and sorts largest first, showing how much space you free.
- **Memory across searches**: a photo decided under "cars" is not asked again under "autos".
- **Stats and backup** of your decisions in `chrome.storage`.

## How it works

```mermaid
flowchart LR
  A[photos.google.com search] --> B[content.js scrolls and reads every result]
  B --> C[offscreen page: local AI model]
  C --> D[Junk / Archive / Duplicates / Blurry grids]
  D --> E[Swipe deck]
  E --> F[Summary: select photos]
  F --> G[You press Trash or Archive]
```

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `extension` folder.
3. Open [photos.google.com](https://photos.google.com), search something and press the red **🔥 Review** button.

## Development

`test/mock_server.py` serves a fake Google Photos page on port 8765 so the UI can be tested without a real account.

## Related

Part of the Luma family: [LumaPhoto](https://github.com/Santiagoc57/LumaPhoto) does the same job on the phone for WhatsApp and camera media.

## License

MIT. Bundles [Transformers.js](https://github.com/huggingface/transformers.js) and ONNX Runtime (Apache-2.0, see `extension/lib/LICENSE-transformers.txt`).
