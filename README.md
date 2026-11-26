# Feather & Frame: Dynamic Token Studio

A Foundry VTT module for making dynamic ring tokens. Load your character art, fit it to the ring, and send it straight to an actor.

[Install](#install) · [Try the web version](https://burnbininn.live/feather-and-frame/) · [Discord](https://discord.gg/HXHdzXR6mC)

## Install

In Foundry's setup screen, open Add-on Modules, click Install Module and paste this manifest URL:

```
https://burnbininn.live/modules/feather-and-frame/module.json
```

It needs Foundry v13 or newer. I use it with the dnd5e and Tidy 5e sheets, on the desktop, it also works on ForgeVTT.

## Features

### One window

- **Tabs:** Studio, Rings & Markers, Settings and Help.
- **Palettes:** Graphite (default), Ember, Dusk, or make your own in Settings.
- **Tool rail** on the right of the stage. Move it to the bottom or left in Settings.
- **Tips:** the ⓘ tips are off by default. Turn them on in Settings.

### Making the token

- **Auto-fit** places the art in the ring. Standard tokens are 1024 px; Oversized tokens are 2048 px for art that spills well past the grid square.
- **Overhang corners** for quick tokens.
- **Restore and Erase brushes**, plus **Lasso and Fuzzy select**.
- **One-click removal** for plain backgrounds.
- <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes brush strokes, moves, scaling, background removal and template switches.
- **Drag tokens** from the list next to the one you're editing to compare them.
- **Collapse** the side panel's sections you don't use. The tool remembers which ones you closed.

### Rings & Markers

- **One tab** for your rings, backgrounds and turn markers, with search, a big preview and ring effects playing in it.
- **Bundled sets:** 7 matching sets of rings, backgrounds and turn markers ship with the module and are added as ready-made Dynamic Rings. **Hide Bundled** hides them.
- **Change Dynamic Ring:** a button in the header. Pick the world's ring or remove ones you don't want.
- **Ring Effects:** Ring Pulse, Ring Gradient, Background Wave and Spectral Pulse, on the tool rail. They need a dynamic ring, so they're off while the ring is baked into the image.
- **Color ring** and **ring tint** for saved rings.
- **Combine custom rings and backgrounds into dynamic rings**, built into Foundry.
- **Inner ring overhang** for dynamic rings.
- **Tokens keep up with ring changes.** Switch the world's ring and tokens are rebuilt from their saved edits the next time the world loads. Hand changed tokens are left alone.
- **Bake the ring** into the image for VTTs without dynamic rings.
- **Turn markers:** pick, upload, resize, tint and animate them, and save the result as a new marker. Foundry can color them by disposition.
- **Show** and **Send turn marker** preview the marker behind your token and save it to the actor.

### Sending to Foundry

- **Send to Actor** uploads the token, turns on the ring, saves your ring effects and sets the scale values for you. It can also set the portrait (the original image or another one you pick) and update tokens already placed on scenes.
- **Wildcard sets:** send several tokens as one set and Foundry gives each token you place a random one, ring included. You can add more to a set later, and choose which token's original art becomes the portrait.
- **Saved edits:** each send can keep the token's edits with the actor. Next time you pick the actor it will load from where you left off.
- **Preview on Map** shows your edits and ring effects on the actor's token in the open scene before you send. Only you see it.
- **Actor search bar** for worlds with many actors.
- **Compendium actors** (GM only, can be turned off in the settings): drag one from a compendium onto the actor box. Sending changes the compendium entry, so unlock the compendium first.
- **Player tokens:** a GM setting lets players make tokens for characters they own. Players without Foundry's upload permission can still use it: their token goes to a GM, who sees a preview and approves it before anything is uploaded.

### dnd5e

- The grid box shows Tiny and Small creatures at the size they have on the map.
- A GM button in the Settings tab lists actors with dnd5e's size or scale lock on, and clears the ones you pick.

## Usage

1. Click on a character's portrait while the sheet is in edit mode to open the tool. <kbd>Shift</kbd>+click changes the portrait like normal.
2. Load an image and adjust it.
3. Pick the actor and click **Send to Actor**.

You can also open the tool from the Actors sidebar or an actor's right-click menu.

### For other modules and macros

```js
const ff = game.modules.get("feather-and-frame")?.api;
ff.open();                                   // open the tool
ff.open(actor);                              // open it for an actor
await ff.open({ image: "assets/art/hero.webp", actor, name: "hero.webp" });   // open it with an image loaded
```

With `image`, the picture is added to the token list and selected, ready to fit, and the call resolves to `true` once it is in. `actor` and `name` are optional. `ff.features?.openImage` is `true` in versions that take an image, and `ff.canOpen()` says whether the current user may open the tool.

## Without Foundry

The tool also works on its own for other VTTs or plain token making. Each release has a download for this:

- `feather-and-frame.html`, the same tool as a single web page that opens in any browser. You can also [try the web version](https://burnbininn.live/feather-and-frame/) without downloading anything.

It makes the same ringed tokens as the module and saves them as WebP files. Without Foundry there's no dynamic ring to read, so it uses a plain default ring, or a custom ring you load. Bake the ring into the image for VTTs that don't have dynamic rings.

## Outside connections

This module makes no outside requests.

The fonts, icons and images ship with the module. The two fonts, Signika and Cascadia Mono, are under the SIL Open Font License. The bundled rings, backgrounds and turn markers come from burnbininn.live; see `pack/TERMS.txt` in the module for what you can do with them.

## Credits

Code written with help from Claude (AI).

## License

The code is under the MIT License; see [LICENSE](LICENSE). The fonts keep their own SIL Open Font License.

## Help

If something isn't working, join the [Burn Bin Inn Discord server](https://discord.gg/HXHdzXR6mC) or send me a DM on Discord at .mordecai.
