# Building Feather & Frame: Dynamic Token Studio

## What's here

- `module.json`: the manifest. Change `version` here before each release.
- `src/main.js`: the Foundry side (window, Send to Actor, map preview, sheet buttons).
- `src/tool.html`: the tool page (layout, styles and all the image code). It refers to its images as `assets/<name>`. The module ships it as a normal file and loads it into the window; the standalone page gets the images written in as base64.
- `src/ccs.css`: styles for the Foundry window and the sheet buttons.
- `assets/`: the icon, the two Discord pictures, and in `assets/fonts` the two fonts (Latin subsets as .woff) with their SIL Open Font License files. There is no ring image: inside Foundry the tool uses the ring picked in Foundry's Dynamic Token Ring setting, and the standalone page draws a plain ring in code.
- `build.mjs`: the build script.
- `ring-pack/`: the Feather & Frame: Ring Pack, a separate module with its own `build.mjs` and README. It is only hosted on burnbininn.live and never goes into Feather & Frame's own build.

## Build

You need Node.js 18 or newer (nodejs.org). In this folder, run:

```
node build.mjs
```

It writes everything to `dist/`:

- `dist/feather-and-frame/`: the module folder. To test, copy it into your Foundry `Data/modules` folder, then restart Foundry.
- `dist/feather-and-frame.zip` and `dist/module.json`: the two release files. They are served from burnbininn.live.
- `dist/feather-and-frame.html`: the standalone tool page. Open it in Chrome or Edge. The website serves a copy at `/feather-and-frame/`.

## Release

Releases are hosted on the website, not on GitHub. The site repo is `C:\Users\weebo\burnbininn-site`; everything in its `public\` folder is served as-is after a deploy.

1. Raise `version` in `module.json` (for example 2.2.0 to 2.3.0). The `download` link in `module.json` names the zip for that version; the build fixes the number for you.
2. Run `node build.mjs`.
3. Copy the files into the site repo (PowerShell):

```powershell
cd C:\Users\weebo\feather-and-frame
Copy-Item dist\module.json C:\Users\weebo\burnbininn-site\public\modules\feather-and-frame\module.json
Copy-Item dist\feather-and-frame.zip C:\Users\weebo\burnbininn-site\public\modules\feather-and-frame\feather-and-frame-2.3.0.zip
Copy-Item dist\feather-and-frame.html C:\Users\weebo\burnbininn-site\public\feather-and-frame\index.html
Copy-Item changelog.html C:\Users\weebo\burnbininn-site\public\modules\feather-and-frame\changelog.html
```

4. Deploy the site, then tag the version here:

```powershell
cd C:\Users\weebo\burnbininn-site
npx wrangler deploy
cd C:\Users\weebo\feather-and-frame
git add -A
git commit -m "Release 2.3.0"
git tag 2.3.0
```

5. On foundryvtt.com, add the new version to the package with the manifest URL `https://burnbininn.live/modules/feather-and-frame/module.json`.

Old zips stay in `public\modules\feather-and-frame\` so earlier versions remain installable.

The script and style names in the build carry the version (`main-1.0.1.js`), so Foundry can't keep running a cached older copy after an update.
