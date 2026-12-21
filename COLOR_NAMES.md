# Color Names Reference

Colorslop can show a human-readable color name on every swatch and in the color editor preview. Names are derived from the swatch hex and are always local/offline — they are never saved, shared, or included in undo/history/favorites data. Use **Preferences → Show color names** to hide or show them; its **About color names** bubble shows the active list variant/count and links to the full list and source repository.

## Data source

Color names come from [`color-name-list`](https://www.npmjs.com/package/color-name-list) by [meodai/color-names](https://github.com/meodai/color-names), pinned to `14.86.0` in `package.json`. Two list variants are available:

| Variant | Entries | List data raw / gzip | App JS after build raw / gzip | JSON to browse |
| --- | ---: | ---: | ---: | --- |
| `bestof` (default) | 5,000 | ~198 KB / ~53 KB | ~590 KB / ~182 KB | https://unpkg.com/color-name-list@14.86.0/dist/colornames.bestof.json |
| `full` | 32,004 | ~1.28 MB / ~318 KB | ~1.56 MB / ~452 KB | https://unpkg.com/color-name-list@14.86.0/dist/colornames.json |

(Built JS sizes include the app + selected list; CSS/fonts are separate. Both variants exceed Vite’s 500 KB chunk-size warning: ~590 KB for best-of and ~1.56 MB for full.)

Other useful links:

- Minified JSON: [best-of](https://unpkg.com/color-name-list@14.86.0/dist/colornames.bestof.min.json), [full](https://unpkg.com/color-name-list@14.86.0/dist/colornames.min.json)
- Interactive browser: https://meodai.github.io/color-names
- Source repository / CSV: https://github.com/meodai/color-names and https://github.com/meodai/color-names/blob/main/src/colornames.csv

The bundled list is matched like Coolors: exact hex matches win; otherwise the nearest entry by squared RGB distance (`createColorNameLookup` in `src/lib/colorNames.ts`). Swatch names are always derived from the effective swatch hex and are never stored in URLs, undo snapshots, history, or favorites. Inline hex drafts and the color editor preview show the draft color’s name live.

## Switching between best-of and full

The variant is selected at build/dev time by the Vite `mode` and `VITE_COLOR_NAME_LIST`:

| Command | Mode | List bundled |
| --- | --- | --- |
| `npm run dev` | default | `bestof` |
| `npm run dev:names:bestof` | `names-bestof` | `bestof` |
| `npm run dev:names:full` | `names-full` | `full` |
| `npm run build` | default | `bestof` |
| `npm run build:names:bestof` | `names-bestof` | `bestof` |
| `npm run build:names:full` | `names-full` | `full` |
| `npm run test:names:bestof` | test mode `names-bestof` | `bestof` |
| `npm run test:names:full` | test mode `names-full` | `full` |

Environment files:

- `.env.names-bestof` → `VITE_COLOR_NAME_LIST=bestof`
- `.env.names-full` → `VITE_COLOR_NAME_LIST=full`

`vite.config.ts` loads the mode’s env file and aliases `@color-name-list` to the matching ESM file (`colornames.bestof.esm.js` or `colornames.esm.js`), so **only the selected list is bundled**. Changing the env/mode while a dev server is running requires a restart (stop and run the other script; you can also run both dev servers on different ports to compare side-by-side).

To check which variant a running page is using, inspect the `.app` element’s `data-color-name-list` attribute (`bestof` or `full`); `COLOR_NAME_LIST_VARIANT` and `COLOR_NAME_COUNT` are also exported from `src/lib/colorNames.ts`.

## License notice

`color-name-list` is MIT licensed:

```text
MIT License

Copyright (c) 2017 David Aerne

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
