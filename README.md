<div align="center">

# 🧊 GLB Parts Studio

**Browser-based 3D GLB model part splitter, auto-rigger, and posing studio**  
100% local WebGL 2 processing — zero uploads, zero server setup, works completely offline in a single HTML file.

**English** | [ไทย](README.th.md) | [简体中文](README.zh.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-8b5cf6?style=for-the-badge&logo=githubpages&logoColor=white)](https://zgame555.github.io/GLBStudio/)
[![WebGL 2](https://img.shields.io/badge/WebGL_2-Three.js_0.180-aa91ff?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![React 19](https://img.shields.io/badge/React_19-TypeScript_5.9-61dafb?style=for-the-badge&logo=react&logoColor=14151b)](https://react.dev/)
[![Offline Single HTML](https://img.shields.io/badge/Offline_Single_HTML-3.3_MB-22c55e?style=for-the-badge)](#-quick-start)
[![7 Languages](https://img.shields.io/badge/7_Languages-TH_%7C_EN_%7C_%E4%B8%AD%E6%96%87_%7C_%E6%97%A5%E6%9C%AC%E8%AA%9E_%7C_%ED%95%9C%EA%B5%AD%EC%96%B4_%7C_ES_%7C_ID-f59e0b?style=for-the-badge)](#4--7-languages--100-offline)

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

### 2. 🦴 Auto-Rigging, Mixamo, Weight Painting & Animation Timeline
- **Multi-Format Character Import:** Open **GLB 2.0**, **FBX** (binary/ASCII with multi-material splitting & PBR conversion), and **VRM** (`0.x` and `1.0` with humanoid bone mapping, MToon cutout/transparency handling, metadata inspection, and live **VRM Expressions** sliders).
- **1-Click 17-Joint Humanoid Rig & Mixamo Bone Naming:** Estimates joint positions and skin weights automatically from proportions, with a 1-click **Auto-name for Mixamo** option (`mixamorigHips`, `mixamorigLeftArm`, …) for both custom and imported skeletons.
- **Mixamo Animation Import & Retargeting:** Import `.fbx` or `.glb` animations (including skeleton-only Mixamo clips) onto any rigged model with cross-skeleton rest-pose delta retargeting and automatic hip-height root-motion scaling.
- **Built-in Starter Characters — AAA Anime Fantasy (Male & Female) + Aether Knight:** Switch instantly in the header between **Anime Fantasy (Male)**, **Anime Fantasy (Female)**, and **Aether Knight**. Both Anime Fantasy characters feature sculpted smooth anatomy, 10 baked procedural PNG textures (`512×512` painted anime face/eyes + silky hair halo + woven cloth/leather/filigree armor), neutral **Mannequin** / starter **Underwear** modes, and a 1-click gendered **Dress-Up Wardrobe** (`Tunic` / `Corset Blouse`, `Trousers` / `Pleated Skirt`, `Boots`, `Gloves`, `Belt & Pouch`, `Crimson Cloak`, `Chest Armor` / `Valkyrie Cuirass`, `Pauldrons`, `Gauntlets`, `Greaves`, `Runeblade` / `Valkyrie Blade`, `Magic Staff` / `Crescent Staff`, `Kite Shield`), with WYSIWYG rigged GLB export of only the worn pieces.
- **OpenGame GCD Online Browser (2,375+ Characters, 168 Poses & 168 Animations):** Browse, search, and filter [OpenGame Game Character Database](https://opengame.io/gcd) characters directly from the header **Characters** menu (with `T-Pose`/`A-Pose` 4-side turnaround previews, Draco `small` / uncompressed `plain` / `animated` GLB streaming, and FBX `.zip` download), extract static **Poses** from any of the 168 clips (auto **peak-motion frame** detection, custom `0–100%` frame picker, **Save** to pose library, or portable cross-skeleton `.pose.json` download), capture a pose from any live animation frame, and apply any of 168 Mixamo-compatible animations directly in **Rig & Pose** — with proper `mixamorig:` colon bone-name track sanitization for Three.js `AnimationMixer`. Assets are streamed on demand from OpenGame and are **not** bundled or redistributed with GLBStudio (see OpenGame GCD license terms: free in your own games including commercial, no redistribution as a pack or library).
- **4-Side Character Turnaround PNG Export:** Export a dark-studio 4-side orthographic turnaround sheet (`Front`, `Left`, `Back`, `Right`) from **Rig & Pose → Preview & QA** or **Model Info**.
- **Character Pose Library & Custom Poses:** 70 built-in searchable humanoid poses across `Base`, `Combat`, `Action`, `Emotion`, `React & Lie` (hit reactions, knockdown, lying/sleeping), `MMO & RPG` (`Sword Dance`, `Cast Spell`, `Bow Aim`, `Gun Aim`, `Swap Weapon`, `Drink Potion`, `Drink Water`, `Eat Food`, `Meditate`, `Taunt`, `Loot & Gather`, `Pray`, `Charge Point`), `Martial Arts` (Boxing, Muay Thai, Kung Fu, Tai Chi, Karate, High Kick, Iaido), and `Fitness` (`Push-Up`, `Plank`, `Squat`, `Sit-Up`, `Lunge`, `Yoga Tree`, `Warrior Yoga`, `Full Stretch`) — automatically syncing VRM 0.x/1.0 facial expressions, with real-time **Pose Blend (0–100%)**, saved custom poses (`localStorage`), and `.pose.json` export/import.
- **Built-in Procedural Character Animations (Natural Motion Engine):** 41 seamless-loop character animations with hierarchical overlapping-action follow-through, trailing wrist/ankle articulation, subtle breathing, and periodic quaternion smoothing across **Motion**, **Emotion**, **React & Lie**, **MMO & RPG**, **Martial Arts**, and **Fitness**, with adjustable **Motion Intensity**, crossfade clip switching, and full glTF 2.0 export compatibility across GLBStudio, Mixamo, VRM, Unity, and FBX rigs.
- **Interactive Animation Timeline:** Play/pause, loop, playback speed (`0.25×`–`2×`), frame counter & stepping, clip rename/create/duplicate/delete, **Auto-Keyframe** recording, **Reverse**, **Mirror Clip L↔R**, **Easing Curves (`Linear` / `Smooth` / `Step`)**, per-bone diamond keyframe lanes, and live Timeline ↔ Pose slider synchronization.
- **Bone Mirroring:** Real-time **Live X-Mirror Pose**, 1-click **L → R**, **R → L**, and **Flip L↔R**, plus rest-pose **Mirror position** and **Mirror bone** creation in the skeleton editor.
- **3D Weight Painting:** Real-time blue-to-red weight heatmap visualization with **Add**, **Subtract**, **Set**, and **Smooth** brushes, adjustable weight/strength/radius, **Mirror X** painting, strict 4-weight glTF normalization, and stroke undo.
- **Custom Skeleton Editor & 100% Rigid Gear Binding:** Start from a single `Root` bone, add/remove/mirror child bones, bind weapons rigidly at 100% weight, and pose with presets (`Guard`, `T-Pose`, `Rest`), direct weapon drag, 2-bone IK (`Shift + Drag`), or arrow-key nudging.

### 3. 🎨 Texture Editing & Validated Engine Export Pipeline
- **Built-in 2D Texture & PBR Material Editor:** Paint directly on material textures with **Brush**, **Fill**, **Eyedropper**, and optional **UV Wireframe** overlay; adjust **Hue / Saturation / Brightness / Contrast**; tweak live PBR sliders (`Base Color`, `Metalness`, `Roughness`, `Emissive`, `Opacity`); upload replacement images; or download PNGs.
- **Project Save / Open (`.glbs`) & Crash Recovery:** Save full editing sessions (source asset, part splits, custom rig, painted skin weights, current pose, animations, equipment slots, edited textures/PBR, and export settings) in versioned `.glbs` files (`⌘/Ctrl + S`), with automatic **IndexedDB Autosave** and instant crash recovery on reload.
- **Equipment Slots & Cross-Character Weapon Transfer:** Attach external `.glb` / `.fbx` / `.vrm` weapons or gear to `Right Hand`, `Left Hand`, `Back / Chest`, `Head`, `Waist / Hips`, or any custom bone with live Offset / Rotation / Scale controls, preview across animations, and export rigidly mounted on the character skeleton.
- **Interactive Bone Mapper (`BoneMap`):** Side-by-side source ↔ target bone matching with auto-suggestion, axis/scale/hierarchy/rest-pose compatibility warnings, saved reusable profiles (`localStorage`), and `.bonemap.json` import/export.
- **Pre-Export QA & Diagnostics:** Continuous **4-Pose Test** (`Idle → Walk → Run → Slash`), quick **Side View**, **Rest Ghost** overlay, **Open Boundary Edges** visualizer, **Foot-Sliding** diagnostics, and pre-export **Preflight** warnings.
- **Godot 4, Unity & Three.js Export Presets + Optimizer:** Export with **Standard glTF 2.0**, **Godot 4** (`-Z` forward, sanitized `NodePath`s, cm-to-meter scaling), **Unity** (Unity Humanoid Avatar naming, cm-to-meter scaling), or **Three.js** (`AnimationMixer`-safe names, cm-to-meter scaling), plus optional max texture downscaling, redundant keyframe pruning, and static vertex deduplication. See [`examples/godot/`](examples/godot/) and [`examples/threejs/`](examples/threejs/) for ready-to-run engine preview scenes.
- **Flexible Export Targets:** Single selected part (`.glb`), merged selection (`.glb`), `Remainder.glb`, multi-part / all-parts `.zip` archive with `manifest.json`, full rigged + animated character (`_Rig.glb`), or frozen static pose (`_Pose.glb`).
- **Pivot Control & Lossless Verification:** Keep `Original position`, `Center of part`, or custom `Grip point`; preserves unmodified `PNG`/`JPEG` bytes verbatim, writes freshly edited textures cleanly, and re-opens and verifies every exported `.glb` before download.

### 4. 🌐 7 Languages & 100% Offline
- Instant live UI switching across **7 languages**: **ไทย · English · 简体中文 · 日本語 · 한국어 · Español · Bahasa Indonesia**, with automatic browser language detection (`Use device language`) and `localStorage` persistence.
- [`dist/index.html`](dist/index.html) bundles React 19, Three.js, embedded fonts (`Inter` + `IBM Plex Sans Thai`), third-party notices, and the built-in `Aether_Knight.glb` sample model into a single offline file.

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

> 💡 Projects auto-save locally to IndexedDB for crash recovery, and you can press `⌘/Ctrl + S` anytime to save a portable `.glbs` project file.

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
| `⌘/Ctrl + S` / `Space` / `K` | Save project (`.glbs`) / Play or Pause animation / Add keyframe (`Rig & Pose`) |
| `⌘/Ctrl + Z` / `⇧⌘Z` (`Ctrl + Y`) | Undo / Redo |
| `⌘/Ctrl + A` / `⌘/Ctrl + O` | Select all visible unlocked parts / Open `.glb` file |
| `Esc` | Close modal / cancel active drag / clear selection |

---

## 📋 Scope & Limitations

- Supports self-contained **GLB 2.0**, **FBX** (binary/ASCII), and **VRM** (`0.x` / `1.0`) files (triangle meshes, up to **4 bone weights per vertex**). External file paths referenced by FBX textures stay offline and do not perform network fetches.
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
│   ├── main.tsx                   # App shell, state orchestration & keyboard shortcuts
│   ├── components/
│   │   ├── ui/Primitives.tsx      # Shared controls (Logo, Btn, Select, Toggle, Slider, AccordionSection)
│   │   ├── layout/                # HeaderBar, PartsSidebar, WardrobePanel, ViewportOverlay, InspectorPanel, StudioModals, FooterBar
│   │   ├── gcd/                   # Modular OpenGame GCD browser (Local/Online Characters, Detail, Poses & Animations)
│   │   ├── Pose.tsx               # Rig & Pose panel with collapsible accordions, IK, weight paint & Mixamo tools
│   │   ├── Timeline.tsx           # Collapsible animation timeline dock & keyframe lane UI
│   │   ├── TextureEditor.tsx      # Interactive 2D texture & PBR material editor modal
│   │   ├── BoneMapper.tsx         # Interactive source ↔ target Bone Mapping modal
│   │   └── FaceExpressions.tsx    # VRM & built-in anime facial expression sliders
│   ├── gcd.ts                     # OpenGame GCD API client, catalogue parser & local folder indexer
│   ├── view.ts            # WebGL 2 / Three.js viewport, lighting, weight paint & Exploded View
│   ├── model.ts           # GLB / FBX / VRM loader, part model & 7 Auto-Split modes
│   ├── fbx.ts             # Offline FBX parser, PBR material conversion & multi-material split
│   ├── vrm.ts             # VRM 0.x / 1.0 metadata, humanoid mapping, MToon & expressions
│   ├── mixamo.ts          # Automatic Mixamo bone naming & cross-skeleton animation retargeting
│   ├── mirror.ts          # Live X-mirror pose, L↔R flip & rest-pose skeleton mirroring
│   ├── weightPaint.ts     # 3D skin weight brush (Add/Sub/Set/Smooth/Mirror) & heatmap overlay
│   ├── poses.ts           # 25-pose humanoid & emotion library, pose blending & VRM expression sync
│   ├── characterAnims.ts  # 14 procedural motion & emotion character animations
│   ├── animation.ts       # Keyframe clip editor, reverse, mirror, easing & track compiler
│   ├── Timeline.tsx       # Collapsible animation timeline dock & keyframe lane UI
│   ├── textureEdit.ts     # 2D canvas texture & PBR editing, UV wireframe & HSL adjustments
│   ├── TextureEditor.tsx  # Interactive 2D texture & material editor modal
│   ├── project.ts         # Versioned .glbs project save/open & IndexedDB autosave/recovery
│   ├── equipment.ts       # Equipment slots & cross-character weapon/gear loader
│   ├── equipmentMount.ts  # Pure Three.js bone-mounted equipment attachment helper
│   ├── boneMap.ts         # BoneMap auto-suggestion, compatibility report & profiles
│   ├── BoneMapper.tsx     # Interactive source ↔ target Bone Mapping modal
│   ├── diagnostics.ts     # Open boundary edges, foot-sliding analysis & export preflight
│   ├── optimize.ts        # Texture downscaling, keyframe pruning & vertex deduplication
│   ├── exportPresets.ts   # Godot 4, Unity & Three.js export presets (facing, meters, Humanoid naming)
│   ├── topology.ts        # Triangle adjacency graph, Island/Angle/Grow/Shrink
│   ├── paint.ts           # Brush / Box / Lasso face selection engine
│   ├── rig.ts             # 17-joint humanoid rig generator & auto skin weighting
│   ├── Pose.tsx           # Rig & Pose panel, weight painting, mirroring, VRM & Mixamo tools
│   ├── poseDrag.ts        # Viewport weapon/joint swing drag controller
│   ├── limbDrag.ts        # 2-Bone IK solver for Shift + Drag limb movement
│   ├── skinPick.ts        # Weighted surface-to-bone picker
│   ├── jointNudge.ts      # Axis-aligned joint position nudging
│   ├── boneOverlay.ts     # 2D skeleton lines & joint handle overlay
│   ├── exporter.ts        # GLB exporter preserving pristine PNG/JPEG bytes & engine presets
│   ├── download.ts        # ZIP + manifest.json packager & reopen verification
│   ├── languages.ts       # 7-language system (th, en, zh, ja, ko, es, id) + errors.ts
│   └── knight.glb         # Built-in Aether_Knight sample model (14 parts · 9,950 tris)
├── examples/              # Ready-to-run Godot 4 & Three.js character preview scenes
├── LICENSE                # MIT License (code & bundled procedural Knight)
├── CONTRIBUTING.md        # Contributor setup, architecture rules & good first issues
├── CHANGELOG.md           # Release history
└── scripts/               # 15 automated test suites, sample generator & notice bundler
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
# Run all 15 test suites + 7-language locale checks + glTF Validator checks
npm test

# Generate & validate sample exports in examples/ (Knight-Rig, Knight-Guard & 14 Guard-Parts)
node --import tsx scripts/sample.mjs

# Regenerate the built-in src/knight.glb sample model
node scripts/knight.mjs

# Search / download OpenGame GCD assets locally into gitignored downloads/gcd/
npm run gcd -- search knight --style anime --limit 5
npm run gcd -- character istra-gale-of-observatory --variant small --turnarounds
npm run gcd -- animations --group Locomotion --download standard_walk
npm run gcd -- pose sword_and_shield_idle --frame peak
npm run gcd -- sync-all --variant small --concurrency 8
```

- `npm test` validates `topology`, `paint` (brush/box/lasso), `export` (mesh splitting, morph targets, skins, PNG/JPEG byte preservation), `download` (ZIP, duplicate filenames, post-export transforms), `rig`, `skin-pick`, `limb` (IK), `nudge`, and `drag`, reopening each GLB and checking it with **glTF Validator**.
- Three.js is pinned to **`0.180.0`** in `package.json` because [`src/exporter.ts`](src/exporter.ts) hooks into that version's `GLTFExporter` to preserve original PNG and JPEG image bytes where supported.
