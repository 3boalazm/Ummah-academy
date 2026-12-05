# Tajweed Mushaf Reader 1.2.1

By Moataz Mohammady (https://moatazmohammady.com/tajweed-mushaf/), licensed GPL-2.0-or-later
(https://www.gnu.org/licenses/gpl-2.0.html). Taken from the WordPress plugin `tajweed-mushaf-reader.zip`.

Used by `/tajweed-mushaf/` (`src/views/Mushaf.astro`). Only the browser part of the plugin is here. The
WordPress part (settings screen, teacher role, Memorization Links with visit counts) is not.

| Here | From the plugin |
|---|---|
| `reader.js`, `reader.css` | `assets/` (the script is served unminified) |
| `public/mushaf/data/` | `data/` (page layouts of the 604 pages) |
| `src/data/mushaf.json` | the 24 default recitations and the surah list, from `data/` |

## Changes to `reader.js`

1. `cfg.text` overrides the interface strings, for German, French and Italian.
2. The page sheet has `role="group"`, so that its `aria-label` is valid.

## What it loads from outside

- Page fonts: `https://verses.quran.foundation` (`font-src`)
- Audio: `https://cdn.mp3quran.net` (`media-src`)
- Ayah timings: `https://www.mp3quran.net/api/` (`connect-src`)

The site's `Content-Security-Policy` (`vercel.json`, copied into `.htaccess` for Hostinger) has to allow
all three.
