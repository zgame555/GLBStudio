# Contributing to GLB Parts Studio

Thank you for helping build an open, 100% offline 3D toolkit for game developers!

## Development Setup

Requires **Node.js 22.15+**.

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run all automated test suites + glTF Validator + 7-language parity checks
npm run build    # Type-check + build single-file dist/index.html + embed third-party notices
```

## Architecture Principles

1. **100% Local & Offline:** Never introduce external runtime network fetches or cloud dependencies. The single-file bundle [`dist/index.html`](dist/index.html) must work directly from `file://`.
2. **Validated Exports:** Every GLB export path must pass **Khronos glTF Validator** with `0` errors and preserve geometry, skinning, textures, and world transforms accurately.
3. **Immutable Source Assets:** Keep source geometries and pristine PNG/JPEG buffers intact until explicitly edited by the user.
4. **7-Language Parity:** Every user-facing string added via `t(th, en)` must have translations in `src/zh.json`, `src/ja.json`, `src/ko.json`, `src/es.json`, and `src/id.json`. `npm test` enforces 100% key parity automatically.

## Good First Issues

- **New UI Translations:** Add a new locale JSON file (e.g. `fr.json`, `de.json`, `pt.json`, `vi.json`), register it in `src/languages.ts` and `src/errors.ts`, and include it in `scripts/test.mjs`.
- **Bone Mapping Profiles:** Add canonical bone aliases in `src/mixamo.ts` (e.g. Unreal Control Rig, Cascadeur, Character Creator, MMD) with unit tests in `scripts/mixamo-mirror-test.mjs`.
- **Regression Fixtures:** Add minimal procedural GLB/FBX/VRM test cases under `scripts/` covering tricky UV seams, non-uniform scales, multi-material splits, or retargeting edge cases.

## Pull Request Checklist

- [ ] `npm test` passes with zero errors and zero `gltf-validator` errors.
- [ ] `npm run build` succeeds and updates `dist/index.html` cleanly if needed.
- [ ] New features include unit/integration tests under `scripts/`.
- [ ] All 7 UI languages remain in sync.
