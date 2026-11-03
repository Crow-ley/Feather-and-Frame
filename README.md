# Feather & Frame

A Foundry VTT module for making dynamic ring tokens. Load your character art, fit it to the ring, and send it straight to an actor.

## Install

In Foundry's setup screen, open Add-on Modules, click Install Module and paste this manifest URL:

```
https://github.com/Crow-ley/Feather-and-Frame/releases/latest/download/module.json
```

It needs Foundry v13 or newer. I use it with the dnd5e and Tidy 5e sheets, on the desktop, it also works on ForgeVTT.

## Features 
[Try the web version](https://burnbininn.live/feather-and-frame/)

- Auto-fit places the art in the ring. Standard tokens are 1024 px; Oversized tokens are 2048 px for art that spills well past the grid square.
- Overhang corners for quick tokens.
- Restore and Erase brushes, plus Lasso and Fuzzy select
- One-click removal for plain backgrounds
- Uses the ring picked in Foundry's Dynamic Token Ring setting, colored the way the actor's token will look
- Rings & Backgrounds menu: pick, upload, size and remove your saved rings and backgrounds in one window, with a large preview of your token.
- Color ring: add a plain ring inside a saved ring. It takes Foundry's ring color, damage flashes and pulses while the ring art keeps its own colors.  
- Ring tint for saved rings: tint the band between two edges, or only the color ring. Tokens with the ring baked in keep the tint. 
- Combine custom rings and backgrounds into dynamic rings, built into Foundry.
- Dynamic Rings menu (GM): see every ring in Foundry's list on your token, set one as the world's ring, and remove your custom ones. Preview Dynamic Tint shows them in the actor's own ring colors. 
- Inner Ring Overhang for dynamic rings
- Takens keep up with ring changes. Switch the world’s ring and the next time the world loads, tokens are rebuilt from their saved edits to fit the new ring. Hand changed tokens are left alone
- An option to bake the ring into the image for VTTs without dynamic rings
- Send to Actor uploads the token, turns on the ring and sets the scale values for you. It can also set the portrait (the original image or another one you pick) and update tokens already placed on scenes.
- Wildcard sets: send several tokens as one set and Foundry gives each token you place a random one, ring included. You can add more to a set later, and choose which token's original art becomes the portrait.
- Saved edits: each send can keep the token's edits with the actor. Next time you pick the actor it will load from where you left off.
- Works with actors stored in compendiums (GM only, can be turned off in the settings): drag one from a compendium onto the actor box. Sending changes the compendium entry, so unlock the compendium first.
- Actor search bar for worlds with many actors
- Preview on Map shows your edits on the actor's token in the open scene before you send. Only you see it.
- Drag tokens from the list next to the one you're editing to compare them.
- Collapse the side panel's sections you don't use. The tool remembers which ones you closed. 
- dnd5e: the grid box shows Tiny and Small creatures at the size they have on the map. 
- dnd5e: a GM settings button lists actors with dnd5e's size or scale lock on, and clears the ones you pick. 
- Ctrl+Z undoes brush strokes, moves and scaling.
- A GM setting lets players make tokens for characters they own. Players without Foundry's upload permission can still use it: their token goes to a GM, who sees a preview and approves it before anything is uploaded.

## Usage: 

Click on a character's portrait while the sheet is in edit mode to open the tool, shift+click to change the portrait like normal. You can also open it from the Actors sidebar or an actor's right-click menu. Load an image, adjust it, pick the actor and click Send to Actor. 

## Without Foundry

The tool also works on its own for other VTTs or plain token making. Each release has a download for this:

`feather-and-frame.html`, the same tool as a single web page that opens in any browser.

It makes the same ringed tokens as the module and saves them as WebP files. Without Foundry there's no dynamic ring to read, so it uses a plain default ring, or a custom ring you load. Bake the ring into the image for VTTs that don't have dynamic rings. 

## Outside connections

This module makes no outside requests

The fonts, icons and images ship with the module. The two fonts, IM Fell English SC and Alegreya Sans, are under the SIL Open Font License; the license files are in `assets/fonts`.

## Credits

Code written with help from Claude (AI).

## License

The code is under the MIT License; see [LICENSE](LICENSE). The fonts keep their own SIL Open Font License.

## Help

If something isn't working, join the [Burn Bin Inn Discord server](https://discord.gg/HXHdzXR6mC) or send me a DM on Discord at .mordecai.
