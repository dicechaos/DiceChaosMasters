## Dice Chaos Masters — Public Beta (`v1.0.0-beta.6`)

Welcome to the latest **Public Beta** release of **Dice Chaos Masters** by **[Dice Chaos](https://dicechaos.com)**!

**Dice Chaos Masters** is a free, open-source (**GPL-3.0**), offline-first parametric 3D polyhedral dice master, matched insert blank, and MSLA resin support studio built to pair seamlessly alongside **[Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)**, **[Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)**, and **[Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)** in the **Dice Chaos Tabletop Suite**.

---

### What's New in `v1.0.0-beta.6`
- **50 Prebaked Commercial-Safe Fonts (SIL OFL 1.1) & Live Numeral Previews:** Ships offline with 50 curated display, fantasy, gothic, sci-fi, art-deco, playful, and classic RPG typefaces organized across 7 categories—all licensed under **SIL OFL 1.1** so you can legally engrave, mold, and sell physical resin dice commercially with zero royalties. Both font pickers now render live `1 2 3 4 5 6 7 8 9 0 · 20` numeral previews inline alongside a reactive Numeral Specimen Card reflecting your live `6`/`9` dot/bar and kerning settings.
- **Multi-Die Performance Overhaul:** Replaced single-threaded geometry generation with a parallel 2–4 WASM worker pool, instant preview-to-full tray rendering, worker-side crease-split normals, Bezier flattening caches, shared cutter reuse during batch exports, a lazy 4-tab Inspector, and open-gated context menus—cutting 10-die set load times from ~12 seconds down to fractions of a second.
- **93% Slimmer Desktop App Bundle (`−162 MB`):** Stripped unused bundler-only dependencies and duplicate raw assets from the Electron ASAR archive (`174 MB → 12 MB`), fixed macOS Retina `.icns` slot sizing and hardened-runtime WASM entitlements, and drastically reduced installer download sizes across Windows, macOS, and Linux.
- **Double-Click `.dcproj` File Associations & Desktop Security Hardening:** Registered `.dcproj` OS file associations so double-clicking a saved studio project opens it directly in Dice Chaos Masters (on launch or into a running window), added cycle-safe symlink OS font discovery on macOS/Linux, tightened Electron navigation/redirect and permission guards, and upgraded CI to least-privilege serialized 19-asset release publishing.
- **CAD Geometry, SVG & Studio Reliability Fixes:** Aligned supported insert blanks cleanly to their inset faces, eliminated chained `manifold-3d` WASM memory leaks during support generation, added SVGO compact arc-flag, `<defs>`, `fill="none"`, and rounded `<rect>` support to the SVG face parser, guarded binary STL headers against ASCII misdetection, and fixed `D2` octagon caliper height calculation.
- **Editor & Updater Polish:** Restored valid `light-dark()` elevation shadows, isolated native text-input `Ctrl+Z` and modal keyboard shortcuts, auto-evicted disabled dice from the 3D tray, fixed active/tray worker races and unsaved-changes discard prompts, and hardened auto-updater manual check error reporting, SemVer ordering, and safe release-note decoding.

---

### Downloads
- **Windows (x64):**
  - **[dice-chaos-masters-1.0.0-beta.6-setup.exe](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6-setup.exe)** *(One-click installer with built-in GitHub auto-updates — Recommended)*
  - **[dice-chaos-masters-1.0.0-beta.6-win-x64-portable.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6-win-x64-portable.zip)** *(Portable zip — extract anywhere and run `DiceChaosMasters.exe`)*
- **macOS (Apple Silicon & Intel):**
  - **[dice-chaos-masters-1.0.0-beta.6-arm64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6-arm64.dmg)** *(Apple Silicon disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.6-x64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6-x64.dmg)** *(Intel disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.6-mac-arm64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6-mac-arm64.zip)** / **[dice-chaos-masters-1.0.0-beta.6-mac-x64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6-mac-x64.zip)**
- **Linux (x64):**
  - **[dice-chaos-masters-1.0.0-beta.6.AppImage](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters-1.0.0-beta.6.AppImage)** *(Portable AppImage with built-in GitHub auto-updates)*
  - **[dice-chaos-masters_1.0.0-beta.6_amd64.deb](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.6/dice-chaos-masters_1.0.0-beta.6_amd64.deb)** *(Debian / Ubuntu `.deb` package)*
- **SHA-256 Checksums:** Per-platform checksum manifests (`SHA256SUMS-Windows.txt`, `SHA256SUMS-macOS.txt`, `SHA256SUMS-Linux.txt`) generated directly from the release binaries are attached to this release.

> **OS Gatekeeper / SmartScreen Note:** Because Public Beta builds are not yet signed with commercial code-signing certificates:
> - **Windows:** If *"Windows protected your PC"* appears on first launch, click **More info** -> **Run anyway**.
> - **macOS:** Right-click (or Control-click) the app -> **Open** on first launch.

---

### Core Studio Capabilities
- **Multi-Instance Dice Sets & Quick Game Set Templates:** Duplicate or pair dice in one set (`2× D6`, `2× D20` Logo + Numbers) or apply built-in game set templates (*Classic RPG 7*, *Twin D20 Advantage 8*, *Coin + Twin D6/D20 10-Die Set*, *Catalan Rhombic 7*, *Crystal Barrel 7*, *DCC Weird Chain 10*, *Full 12-Shape Continuum*) with collision-free `.stl`/`.3mf` export filenames.
- **Complete 12-Shape Polyhedral Library (`D2` – `D20`):** Classic Platonic solids alongside 6 `D2` Coin silhouettes, `D3` barrels/prisms, 6 `D4` styles, odd-sided `D5`/`D7`/`D9` (*Trapezohedron 2×*, *Crystal Barrel 2×*, *Zocchi Prism 1×*), Catalan *Rhombic D12*, and faceted crystal/gem variants with calibrated upright face orientation and equatorial prism alignment.
- **Multi-Die Group Editing, Context Menus & Safe Delete Confirmation:** Select subsets via `All`, `RPG`, `Multi`, or `Ctrl/Shift+Click` across the rail and 3D tray; right-click (or `Shift+F10`) dice, faces, and `Faces: All` for instant batch edits, backed by confirmation gating before removing dice and 50-step Undo/Redo.
- **True `0.00 mm` Hard-Edge Precision & Watertight `manifold-3d` CAD Kernel:** Crease-split crisp facet viewport normals render exact `0.00 mm (Hard Edge)` edges accurately while exporting welded watertight `.stl` and `.3mf` meshes.
- **Matched Insert Blanks (`Insert X-Ray`), Supports & Cancellable Batch Export:** Automatic per-die inner blanks (`Blank = Master − 2 × (EngraveDepth + Clearance)`) with shell-breach verification, point-down fin & edge bumper MSLA supports anchored at `Z = 0`, and cancellable batch exports generating `Masters/`, `Blanks/`, and `Caliper_Specs.md` (with native folder export in Desktop and `.zip` download in web/preview).
- **Built-In GitHub Auto-Updater & Suite-Aligned Studio Ergonomics:** Quiet launch & on-demand update checks with SHA-512 verified in-app updates (Windows NSIS & Linux AppImage), unsaved project save-before-restart protection, Midnight-Sapphire Dark & Daylight Light themes, 50 bundled SIL OFL + OS `.ttf`/`.otf` fonts, atomic `.dcproj` Save/Auto-Save, and drag-and-drop import.

---

### Beta Feedback, Companion Tools & Handmade Dice
Testing **Dice Chaos Masters** with your printer & resin setup? Let us know how it prints!
- **Report bugs / request features:** [GitHub Issues](https://github.com/dicechaos/DiceChaosMasters/issues)
- **Companion battlemap & world atlas cartography studio:** [Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)
- **Companion campaign mind-map studio:** [Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)
- **Companion 4K/8K TV battlemap studio:** [Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)
- **Handmade dice & tabletop tools:** [dicechaos.com](https://dicechaos.com)
