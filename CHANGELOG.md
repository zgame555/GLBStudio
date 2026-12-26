# Changelog

All notable changes to **GLB Parts Studio** are documented here.

## [1.2.0] - 2026-12-26

### Added
- **Project Save / Open (`.glbs`) & IndexedDB Autosave / Recovery:** Save full sessions (source model, parts, custom rig, painted weights, pose, animations, equipment attachments, edited textures/PBR, and export settings) into versioned `.glbs` files, with automatic browser crash recovery, last-saved indicator, and storage-full backup prompt.
- **Equipment Slots & Cross-Character Weapon Transfer:** Attach external `.glb` / `.fbx` / `.vrm` weapons or gear to `Right Hand`, `Left Hand`, `Back / Chest`, `Head`, `Waist / Hips`, or any bone with live Offset/Rotation/Scale tuning and export directly onto the character rig.
- **Interactive Bone Mapper (`BoneMap`):** Side-by-side source ↔ target bone mapping modal with auto-suggestion, axis/scale/hierarchy/rest-pose checks, reusable saved profiles (`localStorage`), and `.bonemap.json` export/import.
- **Character Pose Library & Procedural Character Animations:** 70 categorized, searchable humanoid poses across `Base`, `Combat`, `Action`, `Emotion`, `React & Lie`, `MMO & RPG` (`Sword Dance`, `Cast Spell`, `Bow Aim`, `Gun Aim`, `Swap Weapon`, `Drink Potion`, `Drink Water`, `Eat Food`, `Meditate`, `Taunt`, `Loot & Gather`, `Pray`, `Charge Point`), `Martial Arts` (Boxing, Muay Thai, Kung Fu, Tai Chi, Karate, High Kick, Iaido), and `Fitness` (`Push-Up`, `Plank`, `Squat`, `Sit-Up`, `Lunge`, `Yoga Tree`, `Warrior Yoga`, `Full Stretch`) with automatic VRM 0.x/1.0 expression syncing, live 0–100% SLERP Pose Blend, saved custom poses + `.pose.json`, and 41 seamless-loop procedural character animations across all 6 animation categories with intensity scaling and crossfade switching.
- **Timeline Editing & QA Preview:** Auto-Keyframe recording, Reverse clip, Mirror clip L↔R, Easing curves (`Linear` / `Smooth` / `Step`), 4-Pose continuous QA test, Side View, Rest Pose Ghost overlay, Open Boundary Edges overlay, and Foot-Sliding diagnostics.
- **Pre-Export Preflight, Three.js Preset & Export Optimizer:** Pre-export loss/compatibility report, `Three.js (WebGL / R3F)` preset alongside `Godot 4` and `Unity`, max texture downscaling, redundant keyframe pruning, and static vertex deduplication.
- **FBX & VRM Support, Mixamo Integration, Weight Painting, Texture Editing, and 7 Languages:** Full offline FBX/VRM import, Mixamo bone naming & animation retargeting, 3D weight painting heatmap, 2D canvas texture & PBR editor, browser auto-language detection, plus Spanish (`es`) and Indonesian (`id`).
- **Engine Examples & Community Docs:** Added `LICENSE`, `CONTRIBUTING.md`, `examples/godot/`, and `examples/threejs/`.
