# Feather & Frame: Ring Pack

Seven dynamic token rings for [Feather & Frame](https://burnbininn.live/modules.html), each with a matching background and turn marker: Gilded, Silver, Oak, Obsidian, Bone, Verdigris and Crimson.

## Install

Feather & Frame 3.0 or newer has to be installed. In Foundry, go to Add-on Modules, click Install Module and paste this manifest URL:

```
https://burnbininn.live/modules/feather-and-frame-ring-pack/module.json
```

Turn it on in your world, then reload.

## What you get

- **Dynamic rings:** the seven finished rings appear in Foundry's Dynamic Token Ring setting and in Feather & Frame's Dynamic Rings tab, tagged Ring Pack.
- **Loose parts:** the seven rings and seven backgrounds appear in the Rings & Backgrounds tab, so you can put any ring on any background, tint it, and make your own dynamic ring from it.
- **Turn markers:** a marker for each ring in the Turn Markers tab.

## Hiding them

- **Ring pack: dynamic rings** (GM, in Feather & Frame's settings) takes the finished rings out of Foundry's list and the Dynamic Rings tab after a reload. The world's current ring stays available.
- **Ring pack: turn markers** (GM) takes the markers out of the Turn Markers tab. Tokens that already use one keep it.
- **Show Ring Pack** (each user, at the top of the Rings & Backgrounds tab) hides the loose rings and backgrounds from that user's lists.

## Without the module

Each release also has an images zip with the rings, backgrounds and turn markers as plain WebP images, for people who'd rather add them through Feather & Frame's upload buttons. Its README.txt explains how.

## Terms

Free to use in your own games. Please don't sell or repost the files, and credit burnbininn.live. See [TERMS.txt](TERMS.txt). Every image carries a credit to burnbininn.live in its file details.

## Building

`node build.mjs` in this folder writes `dist/`: the module folder, its zip, `module.json` and the images zip. `tools/` holds the scripts that drew the art and is not shipped; see `tools/README.md`.
