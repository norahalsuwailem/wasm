# Presentation

Interactive presentation in 8 sections: problem, solution, business model, technologies, methodology, results, challenges and future work, demo.

## Open it

1. Put `wasm_presentation.html` and the `thmanyah typeface` folder (from the Thmanyah font package) in the same folder.
2. Open the HTML file in Chrome, Edge or Safari. It works offline.

Without the font folder it falls back to Readex Pro / IBM Plex Sans Arabic. The Thmanyah font files are not included here because their licence does not allow redistribution.

| Action | Key |
|---|---|
| Next | ← , Space, PageDown |
| Previous | → , PageUp |
| Jump to section | 1–8 or the section names at the top |
| Fullscreen | F |
| Rain sound (off by default) | M |

## Rebuild

```bash
npm install
python3 build.py     # writes dist/wasm_presentation.html
```

Source: `src/index.html`, `src/main.js`; images in `assets/` and `../assets/brand/`.

All map locations, depths, forecasts and closures in the demo are simulated.
