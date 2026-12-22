# Using Swipe Fotos

[Quick start](../README.md#quick-start) · [Español](guide.es.md) · [Mac setup](#mac-setup) · [Updates](#updates) · [Troubleshooting](#troubleshooting)

## Choose a starting point

**Swipe** reads the current grid. For a quick test, use a narrow Google Photos search and wait for its thumbnails. **Revisar** opens the tools for that page, including date review. **Panel** opens the local library for the active account.

![Dashboard showing search, exclusions, the five-minute review and categories in a six-item test library](assets/dashboard.png)

### Find an old screenshot

1. In **Panel → Guía inicial**, check the account and choose **Sincronizar Google Fotos**. Leave the tab visible while it scrolls. A full scan of a large library takes time. **Indexar por meses** lets you start with a smaller date range using DigUp.
2. Open **Capturas de pantalla**. In **Filtros y exclusiones**, set an end date and exclude documents. A date filter can miss items without dates. Check each match.
3. Select a range with Shift-click, or drag across thumbnails. **Revisar con swipe** opens a deck. Press **Space** to zoom, **M** for video sound and **Esc** to return.
4. In **Sugerencias**, type to filter text and saved groups. For a visual topic like `montañas`, use **Buscar** with DigUp. Results depend on what has been indexed. Select one image and use **Buscar similares** to search by example.

### Protect a group across searches

Open a person, pet or place in Google Photos. Select **Revisar → Guardar como filtro** and name the group. In the panel, use **+** to require the group or **−** to exclude it. Save common combinations in **Perfiles de filtros**. **Pausar aquí** suspends shared criteria for that view.

Use **Exclusiones** for lasting protection and **Personas importantes** for warnings. Groups contain known IDs. Refresh them after adding photos. A missed face or a stale group can leave a photo outside the filter.

### Check duplicate suggestions

**Exactos** refers to verified matches. **Casi idénticos**, **Visualmente similares** and **Videos duplicados** need review. **Conservar todas las sugeridas** prepares decisions in the current tab. Inspect the colors and labels before saving. Use **••• → Desmarcar desde aquí** to clear unsaved choices from that group onward.

File verification compares SHA-256 hashes of what Google delivers, with limits of 10 photos per group and 40 MiB per file. If a group contains two moments you want, double-click to keep all. Treat low light, apparent blur and possible closed eyes as clues.

## Local bin and Google Photos

- **Before a transfer**, search **Papelera local**, select items and choose **Restaurar** to withdraw local discards. This cannot recover a file already moved to Google Photos Trash.
- **To inspect batches**, open **Opciones** and preview the eligible photos. Verify account, IDs where shown, count and filters. Clear any previous Google selection.
- **To authorize a queue**, read the confirmation on **Eliminar todo** or **Eliminar selección**. It may automatically confirm multiple batches and individual moves. Protected items and unresolved stacks can remain outside the queue. Leave **Incluir protegidas** off unless you intend to authorize the named exceptions.
- **If interrupted**, check **Historial** and **Por verificar**, then sync before retrying. **Continuar donde quedó**, when available, requires a new review. If Google offers to remove an entire stack for a single photo, cancel. For a mistaken transfer use Google Photos’ own undo or Trash.

Moving a photo to Trash is a real account change. History counts confirmed moves and available size estimates. It cannot tell when a storage quota will change.

## Mac setup

Skip this for direct swipe. For local visual search, install DigUp separately in `/Applications` and prepare EmbeddingGemma 2. The bridge targets the DigUp 0.6.2 worker. The installer needs `/usr/bin/python3`. To build the media module from source you also need Xcode Command Line Tools with `swiftc`. The [3.4.1 installer ZIP](https://github.com/Santiagoc57/SwipeFotos/releases/download/v3.4.1/Swipe-Fotos-3.4.1.zip) includes `native/media-mac`, built for macOS 14 or later on Apple silicon and Intel. GitHub's automatic **Source code** downloads contain Swift source only. The bundled helper is ad hoc signed and has no Apple notarization. If macOS blocks it, use the manual Chrome setup or build from reviewed source.

- **First installation on a new Mac.** Inspect [the installer](../native/setup.py) before running `Instalar Swipe Fotos.command`. It copies the app to `~/Applications/Swipe Fotos`, sets the installed extension key and registers the bridge for this user. Load **that copy's** `extension` folder in Chrome.
- **Extension already loaded manually.** Keep that folder. Run `Instalar complemento Mac.command` from its parent folder. This registers the helper in place. A second registered installation can conflict with the first.
- **Check the connection.** Open **Panel → Guía inicial → Volver a comprobar**. To unregister just the bridge, run `python3 native/install.py --remove` from the registered installation.

## Where data goes

Google Photos supplies grids, previews and requested downloads through the signed-in browser. Chrome stores decisions, group IDs, metadata and cached analysis locally. The optional Mac bridge uses `~/Library/Application Support/SwipeFotos` for local files, including the SQLite search index. OCR can extract sensitive text. Protect the computer, browser profile and backups accordingly.

**OpenAI is optional.** On Mac, `Configurar IA.command` stores your key in Keychain and sets a monthly request limit and estimated budget shared by this Mac user. Read the preview before **Enviar a OpenAI**. Requests can include typed text or one to four image previews. These may reveal private information. See [API data controls](https://developers.openai.com/api/docs/guides/your-data). Enter `0` in the configurator to disable the assistant. Local estimates can differ from actual billing.

## Updates

1. Finish active queues and save drafts. Under **Respaldo y restauración** set a passphrase of at least 12 characters and select **Descargar copia cifrada**. Keep the `.swipe` file and password separately. Chrome-only backup works with the DigUp index option unchecked. This backup does not contain your original photos.
2. Keep the Chrome profile and extension folder. Update in place and preserve any installer-added `key` in `extension/manifest.json`. A different identity can hide saved data. Refresh the Mac helper if its files changed.
3. Reload Swipe Fotos in `chrome://extensions`, then reload Google Photos. To merge a backup, open the same account and choose **Restaurar esta cuenta**. Reindex if you omitted the search index.

## Troubleshooting

| Symptom | Try this |
| --- | --- |
| No Swipe button | Open a search with visible thumbnails, exit the individual viewer and reload the tab. Check the extension is enabled. |
| Empty library or few matches | Check the account, active exclusions and sync status. Wait for analysis, then retry a small month. |
| Missing Mac connection | Check **Guía inicial**, DigUp's model and the registered folder. If the Chrome ID differs, run `python3 native/install.py --id YOUR_EXTENSION_ID` from that folder. |
| Stalled selection or different count | Stop. Avoid confirming a partial selection. Close the batch tab, check Google Photos and sync before retrying. |

[Report a reproducible problem without personal data](../CONTRIBUTING.md#report-a-problem)
