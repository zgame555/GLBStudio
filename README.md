<div align="center">

# 🧊 GLB Parts Studio

**Browser-based 3D GLB model part splitter, auto-rigger, and posing studio**  
100% local WebGL 2 processing — zero uploads, zero server setup, works completely offline in a single HTML file.

**English** | [ไทย](README.th.md) | [简体中文](README.zh.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-8b5cf6?style=for-the-badge&logo=githubpages&logoColor=white)](https://zgame555.github.io/GLBStudio/)
[![WebGL 2](https://img.shields.io/badge/WebGL_2-Three.js_0.180-aa91ff?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![React 19](https://img.shields.io/badge/React_19-TypeScript_5.9-61dafb?style=for-the-badge&logo=react&logoColor=14151b)](https://react.dev/)
[![Offline Single HTML](https://img.shields.io/badge/Offline_Single_HTML-3.3_MB-22c55e?style=for-the-badge)](#-quick-start)
[![5 Languages](https://img.shields.io/badge/5_Languages-TH_%7C_EN_%7C_%E4%B8%AD%E6%96%87_%7C_%E6%97%A5%E6%9C%AC%E8%AA%9E_%7C_%ED%95%9C%EA%B5%AD%EC%96%B4-f59e0b?style=for-the-badge)](#4--5-languages--100-offline)

[🌐 Try Live App](https://zgame555.github.io/GLBStudio/) · [🎬 Watch Demo Video](#-demo-video-full-hd) · [✨ Key Features](#-key-features) · [🚀 Quick Start](#-quick-start) · [⌨️ Shortcuts](#%EF%B8%8F-keyboard-shortcuts) · [🛠️ Development](#%EF%B8%8F-development)

<br />

<a href="assets/demo.mp4">
  <img src="assets/demo-preview.gif" alt="GLB Parts Studio Interactive Demo Preview" width="840" />
</a>

> 🎬 **[Watch the Full 1080p HD Demo Video with Soundtrack (`assets/demo.mp4` · 1:09)](assets/demo.mp4)**

</div>

---

## 🎬 Demo Video (Full HD)

A full walkthrough recording is included at [`assets/demo.mp4`](assets/demo.mp4) (`1920×1080` · 30 fps · H.264 with ambient soundtrack), covering the complete end-to-end workflow from inspecting a GLB model to exporting game-ready rigged assets:

| Timestamp | Scene |
| :---: | :--- |
| `00:00` | **Intro & 3D Inspection** — Open `Aether_Knight.glb`, orbit the model, and toggle real-time `Wireframe` overlay |
| `00:10` | **Part Explorer & Materials** — Browse all 14 parts with live 3D thumbnail previews and material palettes |
| `00:15` | **Exploded View** — Spread all 14 parts smoothly outward to inspect joints, layering, and structure |
| `00:25` | **Brush Paint, Isolate & Export** — Paint triangle faces with the Brush tool, `Isolate` + `Focus` on the Sword, and export a validated `.glb` |
| `00:37` | **1-Click 17-Joint Humanoid Rig** — Generate a full 17-joint humanoid skeleton in the `Rig & Pose` tab |
| `00:40` | **100% Rigid Weapon Binding** — Bind `Sword` to `Hand_R` and `Shield` to `Hand_L` at 100% weight |
| `00:45` | **Pose Presets & Shift-Drag IK** — Switch between `Guard` and `T-Pose`, then `Shift + Drag` the blade for 2-Bone IK arm posing |
| `00:55` | **Validated Full-Rig Export** — Export `Aether_Knight_Rig.glb` with automatic reopen verification before download |
| `00:59` | **5-Language Instant Switch** — Switch UI languages live between Thai, English, and Japanese (5 languages built in) |

---

## 📸 Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshot-hero.png" alt="GLB Parts Studio — Part Explorer & Materials" />
      <br />
      <sub><b>Part Explorer &amp; Materials:</b> Live 3D part preview, material swatches, and per-part pivot/export controls.</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshot-explode.png" alt="GLB Parts Studio — Exploded View" />
      <br />
      <sub><b>Exploded View:</b> Separate all 14 armor and weapon parts in 3D space to inspect seams and layout.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="assets/screenshot-pose.png" alt="GLB Parts Studio — 17-Joint Humanoid Rig & Posing" width="76%" />
      <br />
      <sub><b>Rig &amp; Pose:</b> 17-joint humanoid skeleton overlay, 100% weapon binding, pose presets, IK limb drag, and XYZ nudging.</sub>
    </td>
  </tr>
</table>

---

## ✨ Key Features

### 1. ✂️ Precision Mesh Splitting & Face-Level Selection
- **8 Selection Tools:** `Object (V)`, `Box`, `Lasso (L)`, `Brush (B)`, `Face`, `Linked faces (Island)`, `Surface angle`, and `Material`.
- **Flexible Selection Editing:** `Shift` to add, `Alt / Option` to subtract, `Grow` / `Shrink` / `Invert`, `Select through`, and right-drag to orbit while brushing.
- **7 Auto-Split Modes:** Split by `Object`, `Primitive`, `Material`, `Loose parts (Island)`, `Surface angle`, `Bone influence`, or `Vertex color` — with adjustable angle threshold, seam tolerance, and group-count preview before applying.
- **Full Outliner Management:** Search parts, assign categories (`Body`, `Armor`, `Weapon`, `Accessory`, `Other`), toggle visibility/lock, `Isolate (I)`, `Merge`, move selected faces to a new part (`N`), and `Undo` / `Redo` (up to 24 steps).

### 2. 🦴 Auto-Rigging & Interactive Posing
- **1-Click 17-Joint Humanoid Rig:** Estimates joint positions and skin weights automatically from proportions (assumes upright Y-up, `+Z` front).
- **Custom Skeleton Editor:** For non-humanoid meshes, start from a single `Root` bone, add/remove child bones, choose parent hierarchy, and fine-tune rest-pose coordinates in model space.
- **100% Rigid Gear Binding:** Select any part (e.g., `Sword` → `Hand_R`, `Shield` → `Hand_L`) and bind it rigidly at 100% weight so weapons never deform during animation, or reset back to automatic weights anytime.
- **4 Ways to Pose:**
  1. **Presets:** `Guard`, `T-Pose`, and `Reset`.
  2. **Direct Drag Rotation:** Hover over a blade or joint and left-drag to rotate smoothly around the wrist/joint, or dial exact `X / Y / Z` degrees in the right panel.
  3. **2-Bone IK Limb Drag:** Hold `Shift` and drag the blade (or switch to `Move limb` mode) to move the entire arm/leg naturally while bending the elbow/knee and preserving wrist orientation in world space.
  4. **Precision Arrow-Key Nudging:** Select a joint and press `↑ ↓` (`Y`), `← →` (`X`), or `Alt / Option + ↑ ↓` (`Z`) to nudge by `1/400` of the model bounding-box max extent (`Shift` for ×5, hold to repeat).
- **Existing Skinned Models:** Preserves imported skeletons for joint posing and built-in animation clip playback.

### 3. 📦 Validated Export Pipeline
- **Flexible Export Targets:** Single selected part (`.glb`), merged selection (`.glb`), `Remainder.glb`, multi-part / all-parts `.zip` archive with `manifest.json` (hidden parts are included in Export All), full rigged character (`_Rig.glb`), or frozen static pose (`_Pose.glb`).
- **Pivot Control:** Keep `Original position` (for exact reassembly), `Center of part`, or click directly on a static weapon to set a custom `Grip point`.
- **Lossless Texture Preservation & Verification:** Preserves pristine `PNG` and `JPEG` bytes without unnecessary canvas recompression when supported, automatically re-opens and verifies every exported `.glb` before download, and lets you export the original `.glb` or all embedded textures (`Textures.zip`) from Model Details.

### 4. 🌐 5 Languages & 100% Offline
- Default UI language is **Thai (`TH`)**, instantly switchable from the top-right language menu: **ไทย · English · 简体中文 · 日本語 · 한국어** (persisted in `localStorage`).
- [`dist/index.html`](dist/index.html) (~3.3 MB) bundles React 19, Three.js, embedded fonts (`Inter` + `IBM Plex Sans Thai`), third-party notices, and the built-in `Aether_Knight.glb` sample model (14 parts · 9,950 tris) into a single offline file.

---

## 🚀 Quick Start

### Zero-Install Usage (Recommended)
- **Run online (GitHub Pages):** Open **[https://zgame555.github.io/GLBStudio/](https://zgame555.github.io/GLBStudio/)** directly in **Chrome** or **Edge** (WebGL 2 required — still runs 100% locally in your browser with zero uploads).
- **Run completely offline:** Download and open [`dist/index.html`](dist/index.html) directly in **Chrome** or **Edge**. On narrow viewports, use the top-edge buttons to toggle the parts list and inspector; a desktop screen with a mouse is recommended for detailed face editing.

### 1-Minute Walkthrough (Using the Built-in Knight)
1. **Export a single part:** Select `Sword` in the left outliner → press `I` to isolate and `F` to focus → click **Export selected .glb** (or `Shift`-click multiple parts and use **Export** at the top to create a `.zip` with `manifest.json`).
2. **Split fused geometry:** For single-mesh armor/characters, click **Auto split** (try `Material` or `Loose parts`) or press `B` (Brush) / `L` (Lasso) to paint faces manually, then press `N` to move them into a new part.
3. **Rig, bind & pose:**
   - Open the **Rig & Pose** tab → click **Build humanoid rig** (17 joints).
   - Select `Sword` → pick `Hand_R` → click **Bind at 100%** (repeat for `Shield` → `Hand_L`).
   - Click **Guard** or hold `Shift` and drag the sword blade to pose the entire arm with IK.
   - Export **Full rigged .glb** to keep posing elsewhere, or **Bake static pose .glb** for a frozen mesh.

> ⚠️ **Note:** Projects are not auto-saved. Export your work before closing the tab or opening another model.

---

## ⌨️ Keyboard Shortcuts

| Key / Action | Effect |
| :--- | :--- |
| `V` | Switch to `Object` selection mode |
| `B` / `L` | `Brush` face painter / `Lasso` selection |
| `F` / `I` / `R` | `Focus` selection / `Isolate` selection / `Reset view` |
| `H` / `N` | `Hide` selected part / create `New part` from selected faces |
| `Shift` + Click / `Alt (Option)` + Click | Add to selection / subtract from selection |
| Right-drag (while painting) | Orbit camera without breaking brush strokes |
| `Shift` + Drag weapon (`Rig & Pose`) | 2-Bone IK limb drag (bends elbow/knee & keeps world wrist angle) |
| `↑ ↓` / `← →` / `Alt (Option) + ↑ ↓` | Nudge selected joint on `Y` / `X` / `Z` (`Shift` ×5 step) |
| `⌘/Ctrl + Z` / `⇧⌘Z` (`Ctrl + Y`) | Undo / Redo |
| `⌘/Ctrl + A` / `⌘/Ctrl + O` | Select all visible unlocked parts / Open `.glb` file |
| `Esc` | Close modal / cancel active drag / clear selection |

---

## 📋 Scope & Limitations

- Supports self-contained **GLB 2.0** files (default scene, triangle meshes, up to **4 bone weights per vertex**). Does not directly import lines, points, or GPU instancing.
- Auto-split relies on mesh topology and file metadata. Cuts follow triangle edges and may leave open boundaries; hidden geometry beneath armor is not synthesized.
- Brush selection treats transparent surfaces as solid. Verify exported assets in your target engine, especially seams, capes, and layered gear.
- Creating a new rig, editing joint hierarchy, and custom rigid binding apply to rigs created in the current session. Models that already have a skin keep their original skeleton for joint posing and animation preview (posing uses manual joint rotations).
- Skinned parts exported with `Keep rig` enabled preserve the original pivot. Parts sharing a texture atlas retain the full image to preserve UVs.

---

## 🗂️ Project Structure

```text
GLBStudio/
├── dist/index.html        # Self-contained single-file offline build
├── assets/                # Full HD demo video (demo.mp4), preview GIF & screenshots
├── src/
│   ├── main.tsx           # React 19 UI, outliner, tools, modals & export flows
│   ├── view.ts            # WebGL 2 / Three.js viewport, lighting & Exploded View
│   ├── model.ts           # GLB 2.0 loader, part model & 7 Auto-Split modes
│   ├── topology.ts        # Triangle adjacency graph, Island/Angle/Grow/Shrink
│   ├── paint.ts           # Brush / Box / Lasso face selection engine
│   ├── rig.ts             # 17-joint humanoid rig generator & auto skin weighting
│   ├── Pose.tsx           # Rig & Pose panel, rest-pose editor & pose presets
│   ├── poseDrag.ts        # Viewport weapon/joint swing drag controller
│   ├── limbDrag.ts        # 2-Bone IK solver for Shift + Drag limb movement
│   ├── skinPick.ts        # Weighted surface-to-bone picker
│   ├── jointNudge.ts      # Axis-aligned joint position nudging
│   ├── boneOverlay.ts     # 2D skeleton lines & joint handle overlay
│   ├── exporter.ts        # GLB exporter preserving pristine PNG/JPEG image bytes
│   ├── download.ts        # ZIP + manifest.json packager & reopen verification
│   ├── languages.ts       # 5-language system (th, en, zh.json, ja.json, ko.json) + errors.ts
│   └── knight.glb         # Built-in Aether_Knight sample model (14 parts · 9,950 tris)
└── scripts/               # 9 automated test suites, sample generator & notice bundler
```

---

## 🛠️ Development

Requires **Node.js 22.15 or later**.

```bash
# Install dependencies
npm install

# Start Vite dev server
npm run dev

# Type-check + build single-file dist/index.html + embed third-party notices
npm run build

# Preview production bundle
npm run preview
```

> 💡 Root `index.html` is the Vite entry point (use `dist/index.html` to run offline). If moving across OSes and npm misses native Rollup/esbuild optional dependencies, regenerate `package-lock.json` from `package.json` on the target OS.

### Testing & Utility Scripts

```bash
# Run all 9 test suites + locale key parity check + glTF Validator checks
npm test

# Generate & validate sample exports in examples/ (Knight-Rig, Knight-Guard & 14 Guard-Parts)
node --import tsx scripts/sample.mjs

# Regenerate the built-in src/knight.glb sample model
node scripts/knight.mjs
```

- `npm test` validates `topology`, `paint` (brush/box/lasso), `export` (mesh splitting, morph targets, skins, PNG/JPEG byte preservation), `download` (ZIP, duplicate filenames, post-export transforms), `rig`, `skin-pick`, `limb` (IK), `nudge`, and `drag`, reopening each GLB and checking it with **glTF Validator**.
- Three.js is pinned to **`0.180.0`** in `package.json` because [`src/exporter.ts`](src/exporter.ts) hooks into that version's `GLTFExporter` to preserve original PNG and JPEG image bytes where supported.
