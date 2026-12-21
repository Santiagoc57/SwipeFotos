<p align="center"><img src="docs/assets/banner.svg" alt="Swipe Fotos" width="100%"></p>

<p align="center">
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Local AI" src="https://img.shields.io/badge/AI-runs%20locally-34A853">
  <img alt="Version" src="https://img.shields.io/badge/version-3.4.1-blue">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

**English** · [Español](docs/README.es.md)

A Chrome extension that turns Google Photos search results into a swipe deck: ← delete, → or ↑ keep, ↓ archive.
Local analysis suggests what to review first. The optional Mac assistant sends a typed query or up to four selected thumbnails to OpenAI only after confirmation.
Manual confirmation is the default. The local bin can move a specific queue to Google Photos Trash automatically if you opt in. Swipe Fotos never empties Trash. Stacks, partial backups and unknown tiles are skipped. Only verified single items can move after at least 95% of locations are found. If the reported count differs after automatic confirmation, Swipe Fotos stops and attempts Undo on that receipt. Verify restoration in Google Photos and sync before trying again.

## Features

- **Swipe review** with keyboard or trackpad, undo, zoom, muted autoplay for videos, date on every photo.
- **Local AI triage** (Transformers.js + ONNX Runtime, optional GPU): grids for *Junk*, *Archive*, *Duplicates* and *Blurry or dark*, plus free-text search inside results (`people`, `night`, `red car`).
- **Your own categories**: give a name and a description, choose delete / archive / just show, and preview the 24 closest matches.
- **Review by date**: walks a month or year at a time, with "Next month →" at the end.
- **By size**: asks Google for each original's file size (without downloading it) and sorts largest first, showing how much space you free.
- **Memory across searches**: a photo decided under "cars" is not asked again under "autos".
- **Stats and backup** of your decisions in `chrome.storage`.

## Chrome 3.4.1

**Papelera local → Eliminar todo** starts a single authorized queue for eligible items under the current filters. When a selection exists, only that subset is included. Grid batches run first. For grouped photos the extension opens the individual viewer and requires an explicit single-item move dialog followed by a matching ID in trash. Ambiguous stacks, missing metadata, documents and locked items stay out. Google Photos trash is never emptied.

For grouped tiles, choose **Papelera local → Revisión individual → Opciones → Eliminar una a una**. Each saved photo ID opens directly. Confirm only the intended photo in Google Photos. Cancel and skip if Google offers to remove the entire stack. A positive match in the trash is required to record a successful move. Group checkboxes remain excluded from automatic batches.

Optional, on-device Apple Vision analysis estimates face sharpness and possible closed eyes from previews. Start with **Ráfagas → Analizar rostros**. Only aggregate measurements are retained. Compare mode shows tentative crop, color edit and compression labels. Only file verification establishes exact matches.

Suggestions distinguish close visual matches to manual discards from learned preferences by category. Keep matches take priority. Disable personalization in **Inicio → Personas importantes y aprendizaje**. These tools make recommendations only.

For a fresh Mac use `Instalar Swipe Fotos.command` from the ZIP, then load the installed extension directory in Chrome. Keep existing installations at their original path and preserve any manifest key. Chrome-only portable backups are available without DigUp. Enabling the optional DigUp index requires the native bridge.

Individual swipes write one photo record. Automatic queues can reuse recent sync positions and checkpoint long scans. Resuming requires a fresh review. Image search uses Accelerate on macOS. Duplicate groups use direct matches to a central image, drawing on up to five neighbours per photo. Compare pairs with linked zoom or verify up to ten groups after explicit consent. Visual bulk suggestions default to possible bursts. Manual choices take precedence.


The selection loop reuses a batch-local snapshot of decisions until Chrome reports a change. It reads each lock and media record directly and rechecks decisions at every batch boundary. Saved locations can guide scrolling when the initial counter is absent. A fast selection requires the exact total after every click. Expand a batch under **Historial** to inspect stage durations.

If a pending decision would discard the last copy in a group, choose **Revisar grupos** to rescue items or **Eliminar igualmente** to send the pending discards to the local bin. Moving them to Google Photos Trash remains a separate step.

Double-click a duplicate thumbnail to keep the whole group or use the four buttons below it. **••• → Desmarcar desde aquí** clears unsaved decisions from that group through the end of the filtered list. Save the preceding decisions, then use **Retomar** to jump back. In the local bin, **Incluir protegidas** adds eligible matches with important people only to the current queue after confirmation. Locks and permanent exclusions still apply.

**Inicio → Duplicados globales** separates verified files, near duplicates, visually similar images and videos. The default **Equilibrada** setting is saved per account. **Profunda** includes more candidates for manual review. DigUp compares indexed images locally on macOS. A new batch of indexed items schedules another comparison. To compare video scenes, choose **Videos duplicados → Analizar videos**. To verify a photo group, choose **Verificar archivos** and approve the temporary download. A visual match alone never counts as a verified file. In each of the four tabs, **Conservar todas las sugeridas** drafts choices across eligible filtered groups in that tab. Similar shots may capture different moments. Video suggestions use cover quality. Use ▶ to check playback and audio in Google Photos. Review them and use **Deshacer selección** to restore your prior draft or **A papelera local** to save.

Suggestions starts in **Solo fotos** and loads up to 24 more items as you scroll. **Detalles** lets you choose which captions and actions appear under each photo. Chrome remembers these settings per account. The selection button covers the loaded cards. Loading another page never extends the selection. Choose **A papelera local** to save a reversible decision.

Home puts search, saved filters and review categories first. Use the chart icon to jump to analysis, storage and synchronization.

The shared category search uses DigUp within the current set. Space previews the hovered photo. Large flat grids use a bounded window, and recent account-scoped rankings are filtered again on reuse. Local bin tabs separate ready items, synchronization gaps, individual checks and protections. Suggestions show review priority and a switch to hide saved groups and possible trips. The optional GPT-5.4 mini integration estimates monthly spending locally. The estimate is independent from provider billing.

See the [Spanish setup guide](EMPIEZA-AQUI.html). In **Sugerencias**, typing matches local text, saved groups and rules. Enter or **Buscar** runs visual ranking for a topic among eligible indexed suggestions. Category, date and size rules work locally. You can save dynamic filters by account, share non-personal criteria, or start a five-minute review of up to 300 pending items. The timer is advisory. Only explicit discards enter the local bin. Use **Más herramientas → Explorar índice** to search the full index. For ambiguous requests the optional assistant can suggest filters. **Analizar selección** compares up to four thumbnails, evaluates time-sensitive content or identifies document types. API calls require separate configuration, individual confirmation and may incur charges.

The recommended batch size stays at 500 even after a prior interruption. The queue shows how many moves Google Photos has confirmed. **Solo reintentos** isolates recent omissions. Saved positions expire after 24 hours and only guide scrolling. Every action requires fresh identity and selection checks.

## Chrome 1.14.7

Home offers up to 50 pending photos per local day and a short list of up to 100 likely discards. Quick review learns locally from at least eight manual keeps and eight discards with visual analysis. Disable personalization under **Personas importantes y aprendizaje**. Select saved groups there for discard warnings and to omit them from both suggestions. Warnings depend on saved Google Photos group membership. For a hard block use permanent exclusions.

Save reusable, account-specific combinations under **Filtros y exclusiones → Perfiles de filtros**. To find visually similar items, hover over a DigUp thumbnail and click its magnifier, or open the category tile menu. This compares visual embeddings in the local DigUp index and prioritizes matches for the current search. Thumbnail signatures serve as a fallback when the reference or the helper is unavailable. In the local bin, enable **Sin documentos** to omit detected documents. Review the list, then choose **Mover todo** to authorize only that queue. It only confirms recoverable Google dialogs with a matching count. Missing receipts trigger an ID check in Trash.

Shared filters are saved locally per account. Category cards show matching counts. Use **Pausar aquí** for temporary changes and **Recuperar filtros** to resume. Saved groups, review origins, dates, media and text exclusions follow you across views. Decision states stay out of the bin, and visual person detection stays in DigUp. Search queries, selections and drafts are separate.

DigUp, library categories, advanced search and the local bin share group controls. Use plus to require a saved person, pet or place and minus to exclude it. Combine groups with saved review origins and decision states where applicable. The category grid supports range selection, dragging and batch drafts. Duplicate and burst reviews keep related shots together.

The panel separates per-account batch receipts from swipe decisions. Confirmed totals use known original sizes once per ID and estimate historical moved bytes, not Google quota. Unverified batch IDs are held until a fresh sync finds them. The dashboard can also protect saved groups, recognized document types and OCR phrases. In DigUp, use the avatar or minus to exclude, plus to require membership and the bottom button to load more. See the [Spanish guide](docs/README.es.md).

Category reviews now include local text and saved-group search, exclusions, dates and media type. Swiping and duplicate suggestions respect the filtered set. Review grids load more rows on scroll. DigUp keeps its manual load and limit controls below the grid. The dashboard and task panels share a progress ring.

The local bin and its count update across tabs after a verified move or trash synchronization. If Google Photos never confirmed a move, run **Sincronizar** from the bin. A missing thumbnail alone never counts as confirmation.

In DigUp, use each thumbnail's selection circle or **Seleccionar todas** for the currently loaded results. Protected photos and earlier Google selections stay out. Shift-click extends a selection. Sort loaded results by date or relevance and choose three to eight columns on desktop. The local bin supports text, group, date, origin and type filters. More results load unchecked. Press Escape to clear the selection or **Enviar a papelera local** to save it for later review.

**Papelera local** collects saved deletion decisions for the current account across DigUp searches and duplicate reviews. Use Shift-click, drag a rectangle, or select all filtered matches to restore them together. An exact saved group name matches its photo IDs across all pages. Restoring only clears local decisions. Review the combined list when ready. Previously selected or unverified items stay out of the queue until reviewed. The blue progress ring counts located photos and the green ring counts selected photos. Confirm each batch in Google Photos.

Duplicate review starts with compact thumbnails and loads more groups on scroll. **Preparar todo** prepares one batch at a time in a visible tab. You click Trash and confirm each batch in Google Photos. After the matching receipt and Undo window, the preview drops the completed rows and the next batch starts. For a single batch, open **Opciones** and click its number. If interrupted, sync recent items and Trash before retrying.

For multi-batch deletion, Swipe Fotos groups dated items oldest first within Photos and Archive. The first scan of each grid maps upcoming batches. Neighbouring tiles help correct for layout shifts in the current tab. Automatic queues can reuse approximate target positions for up to 24 hours. The next batch rechecks IDs at those positions before any selection. Missing or displaced items can trigger a fresh scan. Run `node test/queue.mjs` for confirmation tests and `python3 test/routes.py` for synthetic scrolling, grid changes, missing items and a 1,652-item queue.

Swipe now includes a file share sheet, photo clipboard support, JPEG/MP4 downloads and a start-here action in DigUp results. A failed decision write keeps the current card visible. The final Google Photos selection count also supports its compact toolbar.

DigUp supports combined media, date, review and visual exclusions. Save the IDs in a Google Photos person, pet or place grid via **Revisar → Guardar como filtro** to include or exclude that group in search. Descriptive exclusions are approximate. Groups saved from search pages can refresh in a background Photos tab after indexing. Existing groups can be linked on their original page. Updates retain earlier IDs and add newly grouped ones.

The review summary and duplicate comparison can prepare a scoped selection across months, using one-time tab tickets. Check the preview, then let Swipe Fotos locate the exact IDs in a fresh Photos tab. The archive is separate and batches are capped at 500. Manual queues require your confirmation for each batch. Run `python3 test/batch.py` for a synthetic 87-item selection and failure scenarios.

Pin the blue Swipe Fotos icon to open the panel. Use **Swipe** directly on a Google Photos search, or **Revisar con swipe** on a DigUp query. The deck remembers choices across searches and restores the results on Back. Use **Mostrar más** for additional ranked items. **Personas** links to Google Photos face groups. Open a person and use **Revisar → Duplicados de esta página** to compare only photos on that page with existing visual signatures. Choosing a best shot creates an editable local draft for the group. Google Photos still requires a separate final action.

Use **Panel → Guía rápida** in Google Photos. The new dashboard includes progress, storage by type, advanced filters, suggested picks, bursts, recent decisions and protection rules. Open Chrome with an authenticated Google Photos session. An auxiliary tab continues DigUp analysis and checks file sizes after the panel is closed. Use Pause before closing that tab.

The native bridge stores up to three encrypted local snapshots per account in the SwipeFotos support directory, with the recovery key under the same macOS login. Use a separate portable password backup for device migration. The automatic snapshots contain metadata and vectors only. Recovery merges missing records and preserves existing choices.

**Revisar → Sincronizar Google Fotos** inventories the signed-in library, archive and trash through the Google Photos web interface. Scheduled updates now review the full library, archive and trash, including older imports. The manual quick scan reads up to 300 recent items and trash. Missing items are kept for review. Coverage depends on the grids Google loads. Decisions, protection and analysis stay local.

The cleanup center includes encrypted per-account export and restore, date-based event suggestions and optional macOS OCR, video frame and audio search. Rerun `python3 native/install.py` after upgrading to compile the Swift helper with Xcode Command Line Tools. See the [Spanish user guide](docs/README.es.md) for recovery steps, analysis limits and privacy.

## Cleanup center

Open **Revisar → Centro de limpieza** to run a resumable month range in one tab, search the local library, review cross-month duplicates, and see estimated sizes without double counting. This requires the DigUp integration below. Previously indexed photos need another pass to add visual signatures. Videos are excluded from photo comparisons. Groups use thumbnail matching until you explicitly verify Google downloads with SHA-256. Saving decisions changes local state only. Use the batch preview or return to a month to review the selection.

## Optional local search with DigUp (macOS)

Install DigUp 0.6.2 in Applications and let it download EmbeddingGemma 2. Run `python3 native/install.py` from this folder, then reload the unpacked extension and Google Photos. The Chrome native messaging host runs DigUp’s local worker on thumbnails you choose to index. Search across previously indexed results using **Revisar → Buscar con DigUp**. CLIP still handles suggestions. The separate SQLite index contains vectors and IDs, scoped to your Google account. See the [Spanish setup and privacy notes](docs/README.es.md) for recovery, cleanup and tests.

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
3. Open [photos.google.com](https://photos.google.com), search something and press the blue **Revisar** button.

## Development

`test/mock_server.py` serves a fake Google Photos page on port 8765 so the UI can be tested without a real account.

## Related

Part of the Luma family: [LumaPhoto](https://github.com/Santiagoc57/LumaPhoto) does the same job on the phone for WhatsApp and camera media.

## License

MIT. Bundles [Transformers.js](https://github.com/huggingface/transformers.js) and ONNX Runtime (Apache-2.0, see `extension/lib/LICENSE-transformers.txt`).
