# Overlay images

Real Deadlock hero portraits and shop item icons come from the deadlock-api.com assets. They are bundled so the overlay works offline.

- `heroes/<hero-name>.webp` — 44 hero portraits (square works best; the UI draws the circle and coloured ring).
- `items/<item-name>.webp` — 33 item icons (the UI draws the rounded tile and category colour behind the icon).

Names are lower-case with spaces and symbols replaced by hyphens, for example `mo-krill.webp` and `dispel-magic.webp`. To use your own art, replace a `.webp` file and keep the same file name.

The `.svg` files with the same names are simple fallback art. The overlay uses them only if a `.webp` file cannot load. Supported in Electron: WebP, PNG, SVG, JPG. If you change the file type, update `heroPortraitSrc` / `itemIconSrc` in `src/shared/counterItems.ts`.
