# Contributing to Swipe Fotos

[User setup](README.md#quick-start) · [Guía en español](docs/guide.es.md) · [Open issues](https://github.com/Santiagoc57/SwipeFotos/issues)

English and Spanish reports are welcome. The extension UI is in Spanish. Keep visible labels in Spanish when explaining a sequence in either language.

## Report a problem

Use the [issue chooser](https://github.com/Santiagoc57/SwipeFotos/issues/new/choose). Include the extension version from `chrome://extensions`, OS, Chrome version, feature, reproducible steps and expected versus observed result. A small example such as “three test items, one protected, two selected” is useful.

**Issues and pull requests are public.** Remove private photos, account names, Google Photos URLs, group names, IDs, keys, browser profiles, logs containing media links and `.swipe` backups. For a suspected vulnerability, do not post sensitive details or exploit steps. If a private channel is unavailable, request one with a neutral issue and wait for a private contact before sharing details.

## First contribution

Try the [four-step quick start](README.md#quick-start) with a test account, or use the offline checks below. Find one unclear label or missing step. Check its spelling in `extension/content.js` or `extension/dashboard.js` and update the corresponding line in both READMEs. For UI changes, include a screenshot with synthetic inputs and describe the change in text.

## Local development

The extension loads directly from `extension/`. No npm install or build is required. Use a separate Chrome test profile. For integration tests with the Mac helper, use an isolated macOS user or the provided temporary-profile tests. The native registration is per macOS user.

Run commands from the repository root. [CI](.github/workflows/tests.yml) uses Node.js 24, Python 3.13, Pillow and Chrome on macOS. Start with the checks relevant to your change.

```sh
node --check extension/content.js
node test/duplicates.cjs
node test/portable.cjs
python3 test/docs.py
```

For the browser fixtures, install Python dependencies outside the checkout. The tests below use synthetic data and expect Google Chrome in `/Applications`.

```sh
python3 -m venv ../swipe-tests
source ../swipe-tests/bin/activate
python3 -m pip install Pillow
python3 test/suggestions.py
python3 test/bin.py
python3 test/routes.py cachedNoCount changedDecision tooMany
node test/queue.mjs
```

For local integration, `python3 test/digup.py` and `node test/months.mjs` require DigUp with its model. Set `SCREENSHOT` to an output path ending in `.png` for the latter to save interface captures. For the multimedia scenarios set `FFMPEG` to an executable and `SWIPE_MEDIA` to the compiled helper, then run `python3 test/media.py` and `node test/months.mjs`. The screenshots in this repository use the same Chrome harness with original landscape illustrations supplied as test inputs. The default fixtures use colored shapes.

## Review checklist

- Keep changes focused. Include a regression case for a changed decision or selection rule.
- Check account boundaries, protected photos, stale selections, cancel and undo when changing queue behavior. Never use a personal library for deletion tests.
- For documentation, check both languages, relative links, mobile layout and alt text. Run `git diff --check`.
- Describe what you tested, what remains unverified and any new permissions or external requests. Keep generated profiles and local binaries outside the patch.
