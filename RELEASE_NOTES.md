## Dice Chaos Masters — Public Beta (`v1.0.0-beta.5`)

Welcome to the latest **Public Beta** release of **Dice Chaos Masters** by **[Dice Chaos](https://dicechaos.com)**!

**Dice Chaos Masters** is a free, open-source (**GPL-3.0**), offline-first parametric 3D polyhedral dice master, matched insert blank, and MSLA resin support studio built to pair seamlessly alongside **[Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)**, **[Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)**, and **[Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)** in the **Dice Chaos Tabletop Suite**.

---

### Downloads
- **Windows (x64):**
  - **[dice-chaos-masters-1.0.0-beta.5-setup.exe](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-setup.exe)** *(One-click installer with built-in GitHub auto-updates — Recommended)*
  - **[dice-chaos-masters-1.0.0-beta.5-win-x64-portable.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-win-x64-portable.zip)** *(Portable zip — extract anywhere and run `DiceChaosMasters.exe`)*
- **macOS (Apple Silicon & Intel):**
  - **[dice-chaos-masters-1.0.0-beta.5-arm64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-arm64.dmg)** *(Apple Silicon disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.5-x64.dmg](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-x64.dmg)** *(Intel disk image installer)*
  - **[dice-chaos-masters-1.0.0-beta.5-mac-arm64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-mac-arm64.zip)** / **[dice-chaos-masters-1.0.0-beta.5-mac-x64.zip](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-mac-x64.zip)**
- **Linux (x64):**
  - **[dice-chaos-masters-1.0.0-beta.5.AppImage](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5.AppImage)** *(Portable AppImage with built-in GitHub auto-updates)*
  - **[dice-chaos-masters_1.0.0-beta.5_amd64.deb](https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters_1.0.0-beta.5_amd64.deb)** *(Debian / Ubuntu `.deb` package)*
- **SHA-256 Checksums:** Per-platform checksum manifests (`SHA256SUMS-Windows.txt`, `SHA256SUMS-macOS.txt`, `SHA256SUMS-Linux.txt`) generated directly from the release binaries are attached to this release.

> **OS Gatekeeper / SmartScreen Note:** Because Public Beta builds are not yet signed with commercial code-signing certificates:
> - **Windows:** If *"Windows protected your PC"* appears on first launch, click **More info** -> **Run anyway**.
> - **macOS:** Right-click (or Control-click) the app -> **Open** on first launch.

---

### What's New in `v1.0.0-beta.5`
- **Built-In GitHub Auto-Updater & Version Checker:** Dice Chaos Masters now quietly checks GitHub Releases on launch (offline-safe and opt-outable) and on demand via `⋯` -> **Check for Updates…**, the clickable footer version pill, or `?` Shortcuts & Suite.
  - **Windows NSIS (`-setup.exe`) & Linux AppImage:** Full in-app download progress with SHA-512 integrity verification, differential `.blockmap` delta support, and 1-click **Restart & Install**.
  - **Windows Portable (`.zip`), Linux `.deb` & Unsigned macOS (`.dmg`):** Automatic version detection, sanitized **What's New** release notes, and 1-click direct downloads matched to your OS & architecture.
  - **Unsaved Project Quit Protection:** If you have unsaved `.dcproj` edits when an update is ready, the Software Updates modal prompts you with **Save & Restart to Update** or **Restart Without Saving** so no work is lost.
  - *(Note: Upgrading from `v1.0.0-beta.4` to `v1.0.0-beta.5` is a one-time manual update; future releases from `v1.0.0-beta.5` onward can update directly inside the app.)*
- **Dice Chaos Maps Ecosystem Integration:** Added **[Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)** to the in-app **Dice Chaos Ecosystem** panel (balanced 2×2 suite grid) alongside *Connections*, *Display*, and *dicechaos.com*.
- **GPL-3.0 Open-Source License:** Aligned source code licensing under **GNU General Public License v3.0 (`GPL-3.0`)** matching *Dice Chaos Maps* (bundled fonts remain SIL OFL 1.1; all dice masters, insert blanks, and `.stl` / `.3mf` exports you create belong **100% to you** for personal or commercial use).

### Core Studio Capabilities
- **Multi-Instance Dice Sets & Quick Game Set Templates:** Duplicate or pair dice in one set (`2× D6`, `2× D20` Logo + Numbers) or apply built-in game set templates (*Classic RPG 7*, *Twin D20 Advantage 8*, *Coin + Twin D6/D20 10-Die Set*, *Catalan Rhombic 7*, *Crystal Barrel 7*, *DCC Weird Chain 10*, *Full 12-Shape Continuum*) with collision-free `.stl`/`.3mf` export filenames.
- **Complete 12-Shape Polyhedral Library (`D2` – `D20`):** Classic Platonic solids alongside 6 `D2` Coin silhouettes, `D3` barrels/prisms, 6 `D4` styles, odd-sided `D5`/`D7`/`D9` (*Trapezohedron 2×*, *Crystal Barrel 2×*, *Zocchi Prism 1×*), Catalan *Rhombic D12*, and faceted crystal/gem variants with calibrated upright face orientation and equatorial prism alignment.
- **Multi-Die Group Editing, Context Menus & Safe Delete Confirmation:** Select subsets via `All`, `RPG`, `Multi`, or `Ctrl/Shift+Click` across the rail and 3D tray; right-click (or `Shift+F10`) dice, faces, and `Faces: All` for instant batch edits, backed by confirmation gating before removing dice and 50-step Undo/Redo.
- **True `0.00 mm` Hard-Edge Precision & Watertight `manifold-3d` CAD Kernel:** Crease-split crisp facet viewport normals render exact `0.00 mm (Hard Edge)` edges accurately while exporting welded watertight `.stl` and `.3mf` meshes.
- **Matched Insert Blanks (`Insert X-Ray`), Supports & Cancellable Batch Export:** Automatic per-die inner blanks (`Blank = Master − 2 × (EngraveDepth + Clearance)`) with shell-breach verification, point-down fin & edge bumper MSLA supports anchored at `Z = 0`, and cancellable batch exports generating `Masters/`, `Blanks/`, and `Caliper_Specs.md` (with native folder export in Desktop and `.zip` download in web/preview).
- **Suite-Aligned Studio Ergonomics:** Single-row `50 px` header, numerically sorted `Faces` strip with responsive container queries, branded sliders with paired spinbuttons, Midnight-Sapphire Dark & Daylight Light themes, bundled + OS `.ttf`/`.otf` discovery, atomic `.dcproj` Save/Auto-Save, and drag-and-drop import.

---

### Beta Feedback, Companion Tools & Handmade Dice
Testing **Dice Chaos Masters** with your printer & resin setup? Let us know how it prints!
- **Report bugs / request features:** [GitHub Issues](https://github.com/dicechaos/DiceChaosMasters/issues)
- **Companion battlemap & world atlas cartography studio:** [Dice Chaos Maps](https://github.com/dicechaos/DiceChaosMaps)
- **Companion campaign mind-map studio:** [Dice Chaos Connections](https://github.com/dicechaos/DiceChaosConnections)
- **Companion 4K/8K TV battlemap studio:** [Dice Chaos Display](https://github.com/dicechaos/DiceChaosDisplay)
- **Handmade dice & tabletop tools:** [dicechaos.com](https://dicechaos.com)
