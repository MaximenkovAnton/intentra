# Font provenance

Self-hosted variable WOFF2 subsets of Inter and JetBrains Mono. No runtime request leaves the
origin: `@font-face` in `apps/web/src/styles/fonts.css` points at `/fonts/*.woff2`, and the two
latin files are preloaded from `apps/web/index.html`.

- Source: Google Fonts CSS API, `https://fonts.googleapis.com/css2?family=Inter:wght@400..700` and
  `https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400..600` (fetched with a Chrome
  user agent, `display=swap` default subsets `latin`, `cyrillic`).
- Binary host: `https://fonts.gstatic.com` (download time only; never referenced at runtime).
- Version: Inter `v20` (`/s/inter/v20/`), JetBrains Mono `v24` (`/s/jetbrainsmono/v24/`).
- Downloaded: 2026-11-27. Licence: SIL Open Font License 1.1 (see `OFL-Inter.txt` and
  `OFL-JetBrainsMono.txt` in this directory).
- Format: variable TrueType-flavoured WOFF2, one file per family and script; the weight axis is
  declared on the `@font-face` rule (`400 700` for Inter, `400 600` for JetBrains Mono) instead of
  shipping one static file per weight.

| File | Family | Script | Weight range | Bytes | SHA-256 |
|---|---|---|---|---|---|
| `inter-latin.woff2` | Inter | latin | 400 700 | 48256 | `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62` |
| `inter-cyrillic.woff2` | Inter | cyrillic | 400 700 | 18748 | `71d5ee93cc1e9f1d520a3a8b66456de18c7879d8df09d57fcd2eaff75fef0075` |
| `jetbrains-mono-latin.woff2` | JetBrains Mono | latin | 400 600 | 31432 | `83c005d49d8a6a50474c73a5a36ac0468076e9c4a29da7bdb14995d80560a5be` |
| `jetbrains-mono-cyrillic.woff2` | JetBrains Mono | cyrillic | 400 600 | 8872 | `e17cfd15fb96909d64095015f958207063a0c07191da3512df7d560a781aebdf` |

Total: 107308 bytes (104.8 KB), within the 180 KB font budget.

Upstream projects: <https://github.com/rsms/inter> and
<https://github.com/JetBrains/JetBrainsMono>.
