# GLB Parts Studio

[English](README.md) | [ไทย](README.th.md) | [简体中文](README.zh.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

A browser-based GLB model part splitter and posing tool powered by WebGL 2. Everything runs locally on your machine with zero model uploads. The default UI language is Thai and can be switched from the top-right language menu (`TH` / `EN` / `ZH` / `JA` / `KO`), with your preference saved in browser storage.

![GLB Parts Studio](docs/screenshot.jpg)

## Quick Start

Open `dist/index.html` directly in Chrome or Edge. This single-file bundle already includes the model viewer, web UI, and the built-in knight sample model, and works completely offline. On narrow screens, buttons at the top edge of the 3D viewport toggle the parts list and inspector panels. A large screen with a mouse is recommended for detailed editing.

## Splitting Parts

1. Drag and drop a `.glb` file onto the workspace or click **Open GLB**. To try it right away, select **Sword** from the left parts list.
2. Click **Export selected .glb** for a single file, or Shift-click multiple parts and use **Export** at the top to export selected parts as separate files in a ZIP archive with `manifest.json`.
3. If armor or accessories share a single mesh with the character, click **Auto split** and try splitting by **Material** or **Loose parts** (disconnected islands), then check the group count before confirming.
4. For connected geometry, press `B` for **Brush** or `L` for **Lasso**. Hold `Shift` to add to the selection, `Alt`/`Option` to subtract, and right-drag to orbit while painting. Press `N` to move selected faces to a new part, name it, and confirm—the remaining faces stay in the original part.
5. Shortcuts: `I` to isolate, `F` to focus, `R` to reset camera fit, `V` to return to part selection mode, and `Ctrl+Z` / `Cmd+Z` to undo part edits.
6. Use the model info menu next to the **Model parts** heading to download the original file or embedded textures (when present).

Keep the pivot at the origin when you plan to reassemble exported parts at the same world coordinates. Use **Anchor** mode to pick a grip/pivot point by clicking on a static weapon. If a part still has a skin and you choose to keep its skeleton, the original pivot is preserved. Hidden parts are still included when exporting all parts. Shared textures preserve the full image to keep UVs intact.

## Skeleton & Posing

- The built-in knight opens as a static model. Switch to the **Rig & Pose** tab and click **Create human rig** to add 17 joints. Try the **Guard** preset, **Rest**, or click and drag joints directly in the viewport. Fine-tune angles with the `X`, `Y`, and `Z` sliders on the right panel.
- For other unrigged models, joint positions and weights are estimated from proportions assuming an upright pose (`+Y` up, facing `+Z`). For non-humanoid models, start from a root bone, open **Edit skeleton**, add child bones, set rest positions in model coordinates, select the parent bone from the list, and confirm.
- Bind weapons by selecting `Sword` in the left list, selecting `Hand_R`, and clicking **Bind at 100%** (repeat for `Shield` and `Hand_L`). Bound parts move rigidly with that bone. Rebinding or editing the skeleton resets the current pose.
- Models that already have a skin use their existing skeleton; you can select and rotate joints directly. Creating a new rig, editing bone hierarchy, and manual weight binding apply to rigs created in the current session.
- Click **Full rigged GLB .glb** to keep the skeleton and pose, or **Bake static pose .glb** to export a posed static mesh. To export a single part, switch back to the **Inspector** tab and choose whether to keep its skeleton or bake it as static. Animation clips are for preview; posing uses manual joint rotations.
- Export your work before closing the page or opening a new model—projects are not auto-saved.

## Dragging & Arrow Keys

1. Open the **Rig & Pose** tab (create a human rig first if unrigged) and choose the select/arrow tool with `V`.
2. Hover over the sword blade until `Hand_R` highlights, then left-drag to rotate around the wrist from anywhere along the blade. On other models, the tool picks the bone with the strongest skin weight at the clicked surface.
3. Hold `Shift` and drag the sword to move the entire arm—the elbow bends automatically while preserving wrist orientation in world space when supported by the rig. You can also switch to **Limb** mode or drag wrist/ankle joints directly. Drag distance is constrained by limb length; rigs without a two-bone parent chain or recognized joint names fall back to rotation.
4. Click a joint or select one (e.g., `Hand_R`) from the dropdown, then press `↑`/`↓` to nudge along `Y`, `←`/`→` along `X`, and `Alt`/`Option` + `↑`/`↓` along `Z` (or use the buttons on the right panel). Default step is `1/400` of the longest bounding-box axis; hold `Shift` for `5×` step, or hold keys for continuous nudging.
5. Using arrow keys in pose mode translates the bone and all its children while keeping their orientations, which can change parent bone segment lengths. Use `Shift`-drag to preserve arm length. While **Edit skeleton** is open, arrow keys adjust rest positions pending confirmation. When typing or adjusting number inputs, arrow keys operate inside that input.
6. Drag empty space to orbit the camera, press `Esc` while dragging to cancel, press `Ctrl+Z` / `Cmd+Z` to undo the last move, and click **Rest** to reset positions and angles.
7. Export **Full rigged GLB .glb** to continue posing later, **Bake static pose .glb** for a static posed mesh, or switch to **Inspector** to export just the sword.

## Limitations

Supports single-file GLB 2.0 with embedded resources, using the main scene and triangle meshes with up to 4 bone weights per vertex. Lines, points, and GPU instancing are not directly supported. Auto-splitting relies on geometry topology and embedded metadata; cuts along triangles may leave open edges, and the tool does not generate hidden body geometry beneath armor. Brush selection treats transparent surfaces as opaque. Always inspect exported models before importing into a game engine—especially skinned meshes, capes, and layered gear.

## For Developers

Requires Node.js `>= 22.15`. Install dependencies with `npm install`, run `npm run dev` to start Vite, and `npm run build` to build the single-file HTML bundle in `dist/`. The root `index.html` is the Vite entry point. If moving across operating systems where Rollup or esbuild native dependencies are incomplete, regenerate `package-lock.json` from `package.json` on the target machine.

- `npm test` — tests topology, brush, box, lasso, mesh splitting, morphs, skinning, PNGs, ZIP export, duplicate filenames, and post-export transforms by re-opening GLBs and validating with `gltf-validator`.
- `node --import tsx scripts/sample.mjs` — generates samples in `examples/` and validates all 14 individual part files.
- `node scripts/knight.mjs` — regenerates the built-in sample knight model.
- Uses Three.js `0.180.0` as pinned in `package.json`, as the exporter relies on this version's `GLTFExporter` to preserve original PNG and JPEG bytes where supported.
