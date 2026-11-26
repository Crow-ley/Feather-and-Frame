# Ring art tools

The scripts that drew the pack's art. Nothing here ships. They need Python 3 with numpy and Pillow.

- `set-1/`: Gilded, Silver and Oak. `make_rings.py <out>` draws the rings and backgrounds, `make_markers.py <out>` the markers, `build_templates.py <out> <dest>` packs the spritesheets, and `fit_shipped.py <scratch> <dest>` shrinks the markers to the shipped size.
- `set-2/`: Obsidian, Bone, Verdigris and Crimson. `make_rings4.py out`, `make_markers4.py out`, then `pack4.py out pack` packs the spritesheets and shrinks the markers in one go. `preview4.py` draws a comparison sheet.
- `mask/remask.py`: run from `ring-pack` after the sheets are packed. `python tools/mask/remask.py <folder of packed ff-*.webp/json>` swaps the thin band for a thicker one against each ring's inner edge, backs the see-through grooves, and adds a color band mask (`-msk`) per size, the same layout Create Dynamic Ring makes. Run `credit.py` after it.
- `mask/fitparts.py`: run from `ring-pack`. Centres each loose ring in `parts/rings` and sizes it so the tool's whole-percent fit puts its inner edge on the token art's cut (342 px of 1024). Safe to run again. Run `credit.py` after it.
- `credit.py`: run from `ring-pack`. `python tools/credit.py <folder of ring-*.png and bg-*.png>` makes the loose parts in `parts/`, then stamps the credit tags into every image. Without a folder it only stamps. Run it after replacing any image.

The seeds are fixed, so a script run again draws the same picture. Copy new files into `rings/`, `markers/` or `parts/` by hand, then run `credit.py`.
