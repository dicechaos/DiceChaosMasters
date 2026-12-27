## Dice Chaos Masters — Public Beta (`v1.0.0-beta.8`)

Welcome to the latest **Public Beta** release of **Dice Chaos Masters** by **[Dice Chaos](https://dicechaos.com)**!

**Dice Chaos Masters** is a free, open-source (**GPL-3.0**), offline-first parametric 3D polyhedral dice master, matched insert blank, push-through silicone mold frame, and MSLA resin support studio built to pair seamlessly alongside **[Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)**, **[Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)**, and **[Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)** in the **Dice Chaos Tabletop Suite**.

---

### What's New in `v1.0.0-beta.8`
- **Fast-Print Outer Wall Profiles (`−35%` Material) & Live Print Estimate:** Added **`Flanged Slim (Fast Print · Strong)`** (default: wide `4.5 mm` tape-seal base flange, `45°` inward chamfer, vertical `2.4 mm` pure-perimeter upper wall eliminating slow FDM infill, and a `45°` top stiffening collar), **`Smooth Taper (Conical Draft)`**, and **`Straight Uniform Wall`**—keeping the inner push-through bore strictly `0°` vertical for effortless silicone release, with live estimated `cm³` / `g PLA` & `% saved` readouts in the Inspector, Export modal, and `Caliper_Specs.md`.
- **Multi-Select, Marquee Box-Select & Rigid Group Move / Rotate in Mold View:** Multi-select dice on the 3D tape bed via **`Box Select` marquee** (`Shift + Drag` on empty tape), **`Ctrl/Shift + Click`**, **`Ctrl + A`**, or the left **Polyhedral Set** rail (`All`, `RPG`, `Multi`)—staying right inside Mold View—then drag whole clusters together at 60–120 FPS with live per-die collision rings, atomic single-step `Ctrl + Z` undo, rigid centroid group rotation (`−15°` / `+15°` / `+90°`), and a `Group (N Dice)` right-click context menu.
- **Dice Chaos Masters App Logo, Interactive 4-Side Placement Compass & `DiceChaos.com/Masters` Mark:** Replaced the generic mold wall icon with a crisp pre-unioned monochrome CAD rendering of the **Dice Chaos Masters App Logo**, controlled via a new top-down **4-Side Placement Compass** (`Back`/`Left`/`Right`/`Front` + quick presets + `Below Pour` / `Center` / `Upper` vertical zones keeping horizontal witness rings cleanly off the logo + `±45°` rotation offset), paired with a hardcoded **`DiceChaos.com/Masters`** lower front base-rim mark (`Deboss` or `Emboss`).
- **Right-Click Cascading Submenu Hover Fix:** Fixed an issue where mousing over options inside any open right-click context submenu (`Wall Profile`, `Frame Style`, `Registration Preset`, `High-Face Emblem`, `Assign Project SVG Emblem`, etc.) immediately closed the submenu; added submenu self-close protection, border hover capture, and improved diagonal safe-triangle tracking.

---

### Downloads
- **Windows (x64):**
  - **[dice-chaos-masters-1.0.0-beta.8-setup.exe](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8-setup.exe)** *(One-click installer with built-in GitHub auto-updates — Recommended)*
  - **[dice-chaos-masters-1.0.0-beta.8-win-x64-portable.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8-win-x64-portable.zip)** *(Portable zip — extract anywhere and run `DiceChaosMasters.exe`)*
- **macOS (Apple Silicon & Intel):**
  - **[dice-chaos-masters-1.0.0-beta.8-arm64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8-arm64.dmg)** *(Apple Silicon disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.8-x64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8-x64.dmg)** *(Intel disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.8-mac-arm64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8-mac-arm64.zip)** / **[dice-chaos-masters-1.0.0-beta.8-mac-x64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8-mac-x64.zip)**
- **Linux (x64):**
  - **[dice-chaos-masters-1.0.0-beta.8.AppImage](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters-1.0.0-beta.8.AppImage)** *(Portable AppImage with built-in GitHub auto-updates)*
  - **[dice-chaos-masters_1.0.0-beta.8_amd64.deb](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.8/dice-chaos-masters_1.0.0-beta.8_amd64.deb)** *(Debian / Ubuntu `.deb` package)*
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
