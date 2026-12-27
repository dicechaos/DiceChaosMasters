## Dice Chaos Masters — Public Beta (`v1.0.0-beta.7`)

Welcome to the latest **Public Beta** release of **Dice Chaos Masters** by **[Dice Chaos](https://dicechaos.com)**!

**Dice Chaos Masters** is a free, open-source (**GPL-3.0**), offline-first parametric 3D polyhedral dice master, matched insert blank, push-through silicone mold frame, and MSLA resin support studio built to pair seamlessly alongside **[Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)**, **[Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)**, and **[Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)** in the **Dice Chaos Tabletop Suite**.

---

### What's New in `v1.0.0-beta.7`
- **Parametric Push-Through Mold Frame Studio (`Mold` Tab & `5` Key):** Design watertight *Round Push-Through Cylinder*, *Rounded Rectangle Slab*, and *Single-Die Mini-Mold Cup* housings with `Auto-Fit Set` + `Manual Size`, oriented flat with keys down at `Z = 0` at true `1.00×` mm scale (independent of master resin shrinkage) for support-free printing.
- **Pro Cap-Mold SOP Default + V2 Classic Preset:** Defaults to the tear-resistant `Pro Cap-Mold SOP` geometry (compact `45°` beveled lock-ring moat, smooth asymmetric multi-slice tapered domes at `90°`/`208°`/`325°`, 4 radial resin-escape relief notches stopping `0.8 mm` inside the smooth inner wall, and an outer `90°` master-key visual alignment index rib—saving ~37 mL / ~41 g silicone per mold compared to bulky channels), with 1-click switching to `V2 Classic (Chevron · Square · Wing)`, `Tapered Dimples`, `4-Corner Keys`, or `None`.
- **3-Stage 3D Pour Preview, Zero-Lag Tape Bed & Mold Context Menus:** Switch between `1. Base Pour`, `2. Flip & Cap`, and `3. Print Bed` views; drag seated dice across the tape bed at silky 60–120 FPS via imperative Three.js GPU positioning with instant wall/die collision rings; and right-click any Seated Die, Mold Frame wall, or open Tape Bed for quick orientation, rotation, preset, housing, stage, and reset actions.
- **Outer-Wall Branding, Silicone Physics & Pressure Pot Guard:** Emboss or deboss `.svg` emblems (`0`/`1`/`2`/`4` sides) and Set Name labels cleanly onto curved cylindrical walls with subtle outer pour-level witness bands (keeping the interior push-through wall glass-smooth), backed by live displaced Base + Cap silicone `mL` / `g` (`1:1` Part A+B) calculations and `2.5 gal` / `5 gal` / `Custom` Pressure Pot clearance checks.
- **Standalone `Mold Frame Only` Export & 1:1 Printable Tape Guide (`.svg`):** Choose `Mold Frame Only` in **Export (`Ctrl+E`)** to download a bare `.STL` (without a `.zip` wrapper when only `.STL` is selected), `.3MF`, or true-millimeter `.svg` Tape Placement Guide complete with a `50.00 mm` caliper scale bar—or bundle them into `MoldFrame/` and `Caliper_Specs.md` alongside your dice masters.

---

### Downloads
- **Windows (x64):**
  - **[dice-chaos-masters-1.0.0-beta.7-setup.exe](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7-setup.exe)** *(One-click installer with built-in GitHub auto-updates — Recommended)*
  - **[dice-chaos-masters-1.0.0-beta.7-win-x64-portable.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7-win-x64-portable.zip)** *(Portable zip — extract anywhere and run `DiceChaosMasters.exe`)*
- **macOS (Apple Silicon & Intel):**
  - **[dice-chaos-masters-1.0.0-beta.7-arm64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7-arm64.dmg)** *(Apple Silicon disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.7-x64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7-x64.dmg)** *(Intel disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.7-mac-arm64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7-mac-arm64.zip)** / **[dice-chaos-masters-1.0.0-beta.7-mac-x64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7-mac-x64.zip)**
- **Linux (x64):**
  - **[dice-chaos-masters-1.0.0-beta.7.AppImage](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters-1.0.0-beta.7.AppImage)** *(Portable AppImage with built-in GitHub auto-updates)*
  - **[dice-chaos-masters_1.0.0-beta.7_amd64.deb](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.7/dice-chaos-masters_1.0.0-beta.7_amd64.deb)** *(Debian / Ubuntu `.deb` package)*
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
- **Matched Insert Blanks (`Insert X-Ray`), Push-Through Mold Frames, Supports & Cancellable Batch Export:** Automatic per-die inner blanks (`Blank = Master − 2 × (EngraveDepth + Clearance)`) with shell-breach verification, parametric push-through silicone mold frames with 1:1 `.svg` tape placement guides and silicone recipes, point-down fin & edge bumper MSLA supports anchored at `Z = 0`, and cancellable batch exports generating `Masters/`, `Blanks/`, `MoldFrame/`, and `Caliper_Specs.md` (with native folder export in Desktop and `.zip` or standalone `.STL` download in web/preview).
- **Built-In GitHub Auto-Updater & Suite-Aligned Studio Ergonomics:** Quiet launch & on-demand update checks with SHA-512 verified in-app updates (Windows NSIS & Linux AppImage), unsaved project save-before-restart protection, Midnight-Sapphire Dark & Daylight Light themes, 50 bundled commercial-safe SIL OFL 1.1 + OS `.ttf`/`.otf` fonts with live numeral previews, atomic `.dcproj` Save/Auto-Save with double-click file associations, and drag-and-drop import.

---

### Beta Feedback, Companion Tools & Handmade Dice
Testing **Dice Chaos Masters** with your printer & resin setup? Let us know how it prints!
- **Report bugs / request features:** [GitHub Issues](https://github.com/dicechaos/DiceChaosMasters/issues)
- **Companion battlemap & world atlas cartography studio:** [Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)
- **Companion campaign mind-map studio:** [Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)
- **Companion 4K/8K TV battlemap studio:** [Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)
- **Handmade dice & tabletop tools:** [dicechaos.com](https://dicechaos.com)
