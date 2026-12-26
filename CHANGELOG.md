# Changelog

All notable changes to **GLB Parts Studio** are documented here.

## [1.2.0] - 2026-12-26

### Added
- **Project Save / Open (`.glbs`) & IndexedDB Autosave / Recovery:** Save full sessions (source model, parts, custom rig, painted weights, pose, animations, equipment attachments, edited textures/PBR, and export settings) into versioned `.glbs` files, with automatic browser crash recovery, last-saved indicator, and storage-full backup prompt.
- **Equipment Slots & Cross-Character Weapon Transfer:** Attach external `.glb` / `.fbx` / `.vrm` weapons or gear to `Right Hand`, `Left Hand`, `Back / Chest`, `Head`, `Waist / Hips`, or any bone with live Offset/Rotation/Scale tuning and export directly onto the character rig.
- **Interactive Bone Mapper (`BoneMap`):** Side-by-side source ↔ target bone mapping modal with auto-suggestion, axis/scale/hierarchy/rest-pose checks, reusable saved profiles (`localStorage`), and `.bonemap.json` export/import.
- **AAA Anime Fantasy Male & Female Characters + Modular Dress-Up Wardrobe:** Added built-in **Characters** switcher featuring separate sculpted **Anime Fantasy (Male)** (`anime-male.glb`) and **Anime Fantasy (Female)** (`anime-female.glb`) base characters — each with 10 baked procedural PBR PNG textures (`512×512` painted anime face/eyes, silky anime hair, woven cloth, stitched leather, engraved mithril armor), neutral **Mannequin** & starter **Underwear/Innerwear** presets, 1-click Male ↔ Female toggle, gendered 13-piece Dress-Up Wardrobe (clothes, armor, weapons), exact 17-joint auto-rigging with bilateral rigid bindings, and WYSIWYG rigged/posed GLB export.
- **Natural Motion Procedural Engine & Expanded Pose/Animation Library:** Upgraded all 41 seamless-loop animations with hierarchical overlapping-action phase lag, trailing wrist/ankle articulation, organic gait dynamics, and periodic quaternion smoothing, alongside 70 searchable humanoid poses across `Base`, `Combat`, `Action`, `Emotion`, `React & Lie`, `MMO & RPG`, `Martial Arts`, and `Fitness` with VRM 0.x/1.0 expression syncing.
- **Timeline Editing & QA Preview:** Auto-Keyframe recording, Reverse clip, Mirror clip L↔R, Easing curves (`Linear` / `Smooth` / `Step`), 4-Pose continuous QA test, Side View, Rest Pose Ghost overlay, Open Boundary Edges overlay, and Foot-Sliding diagnostics.
- **Pre-Export Preflight, Three.js Preset & Export Optimizer:** Pre-export loss/compatibility report, `Three.js (WebGL / R3F)` preset alongside `Godot 4` and `Unity`, max texture downscaling, redundant keyframe pruning, and static vertex deduplication.
- **FBX & VRM Support, Mixamo Integration, Weight Painting, Texture Editing, and 7 Languages:** Full offline FBX/VRM import, Mixamo bone naming & animation retargeting, 3D weight painting heatmap, 2D canvas texture & PBR editor, browser auto-language detection, plus Spanish (`es`) and Indonesian (`id`).
- **Engine Examples & Community Docs:** Added `LICENSE`, `CONTRIBUTING.md`, `examples/godot/`, and `examples/threejs/`.
