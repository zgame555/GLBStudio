# Godot 4 Example — Loading Rigged Characters & Equipment from GLBStudio

Tested with **Godot 4.3+**.

## Quick Steps

1. In **GLB Parts Studio**, open the built-in Knight (or your own `.glb` / `.fbx` / `.vrm`), create/edit the skeleton, attach any weapon in **Equipment slots**, and add animations (e.g. `Idle`, `Walk`, `Run`, `Slash`).
2. Select Export Preset: **Godot 4 (.glb)** (automatically faces `-Z` forward, sanitizes `NodePath` characters, and scales cm models to meters).
3. Click **Full rigged GLB** and drop the exported `*_Godot.glb` into your Godot 4 project folder.
4. Create a `Node3D` scene, attach [`CharacterPreview.gd`](CharacterPreview.gd), and assign the imported `.glb` scene to `character_scene`.
5. Run the scene and press **1–4** or **Space** to crossfade between all exported animation clips!
