// Run with: node --import tsx scripts/fbx-vrm-test.mjs
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { validateBytes } from 'gltf-validator'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('?url'))
      return { url: 'data:text/javascript,export default "asset"', shortCircuit: true }
    return next(specifier, context)
  },
})
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}

const { readModel, range } = await import('../src/model.ts')
const { exportPart } = await import('../src/exporter.ts')
const { applyVrmExpressions } = await import('../src/vrm.ts')

// --- 1. ASCII FBX 7.4 import test (multi-material + camera noise) ---
const asciiFbx = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",1
		P: "UpAxisSign", "int", "Integer", "",1
		P: "FrontAxis", "int", "Integer", "",2
		P: "FrontAxisSign", "int", "Integer", "",1
		P: "CoordAxis", "int", "Integer", "",0
		P: "CoordAxisSign", "int", "Integer", "",1
		P: "UnitScaleFactor", "double", "Number", "",100
	}
}
Definitions:  {
	Version: 100
	Count: 5
	ObjectType: "Geometry" {
		Count: 1
	}
	ObjectType: "Model" {
		Count: 2
	}
	ObjectType: "Material" {
		Count: 2
	}
}
Objects:  {
	Geometry: 1001, "Geometry::QuadMesh", "Mesh" {
		Vertices: *12 {
			a: 0,0,0, 1,0,0, 1,1,0, 0,1,0
		}
		PolygonVertexIndex: *6 {
			a: 0,1,-3, 0,2,-4
		}
		GeometryVersion: 124
		LayerElementNormal: 0 {
			Version: 101
			MappingInformationType: "ByPolygonVertex"
			ReferenceInformationType: "Direct"
			Normals: *18 {
				a: 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1
			}
		}
		LayerElementUV: 0 {
			Version: 101
			MappingInformationType: "ByPolygonVertex"
			ReferenceInformationType: "IndexToDirect"
			UV: *8 {
				a: 0,0, 1,0, 1,1, 0,1
			}
			UVIndex: *6 {
				a: 0,1,2, 0,2,3
			}
		}
		LayerElementMaterial: 0 {
			Version: 101
			MappingInformationType: "ByPolygon"
			ReferenceInformationType: "IndexToDirect"
			Materials: *2 {
				a: 0,1
			}
		}
		Layer: 0 {
			Version: 100
			LayerElement:  {
				Type: "LayerElementNormal"
				TypedIndex: 0
			}
			LayerElement:  {
				Type: "LayerElementMaterial"
				TypedIndex: 0
			}
			LayerElement:  {
				Type: "LayerElementUV"
				TypedIndex: 0
			}
		}
	}
	Model: 2001, "Model::Blade", "Mesh" {
		Version: 232
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
		}
	}
	Model: 2002, "Model::UnusedCam", "Camera" {
		Version: 232
	}
	Material: 3001, "Material::Steel", "" {
		Version: 102
		ShadingModel: "phong"
		Properties70:  {
			P: "DiffuseColor", "Color", "", "A",0.7,0.75,0.85
			P: "Shininess", "Number", "", "A",40
		}
	}
	Material: 3002, "Material::Gold", "" {
		Version: 102
		ShadingModel: "lambert"
		Properties70:  {
			P: "DiffuseColor", "Color", "", "A",0.9,0.7,0.2
		}
	}
}
Connections:  {
	C: "OO",2001,0
	C: "OO",2002,0
	C: "OO",1001,2001
	C: "OO",3001,2001
	C: "OO",3002,2001
}
`
const fbxBuf = new TextEncoder().encode(asciiFbx).buffer
const fbxModel = await readModel(fbxBuf, 'Blade.fbx')
assert.equal(fbxModel.format, 'fbx')
assert.equal(fbxModel.count, 2)
assert.equal(fbxModel.sources.length, 2, 'Multi-material FBX mesh should split into 2 sources')
assert.equal(fbxModel.parts.length, 1, 'Multi-material FBX mesh should group under 1 logical part')
assert.equal(fbxModel.parts[0].name, 'Blade')
for (const s of fbxModel.sources) {
  assert.ok(s.material instanceof T.MeshStandardMaterial, 'FBX Phong/Lambert should convert to PBR Standard')
}
const exportedFbx = await exportPart({
  root: fbxModel.gltf.scene,
  faces: new Map(fbxModel.sources.map((s) => [s.mesh, range(s.n)])),
  keepRig: true,
  animations: false,
  pivot: 'original',
  clips: [],
  name: 'BladeFromFBX',
})
const fbxVal = await validateBytes(exportedFbx.bytes)
assert.equal(fbxVal.issues.numErrors, 0, JSON.stringify(fbxVal.issues.messages))

await assert.rejects(
  () => readModel(new TextEncoder().encode('not an fbx').buffer, 'broken.fbx'),
  /Invalid FBX file/,
)
console.log('FBX import, multi-material split, PBR conversion and GLB export passed')

// --- 2. Build a synthetic GLB with bones + morph target, then wrap as VRM 0.x and VRM 1.0 ---
async function makeRiggedMorphGlb() {
  const scene = new T.Scene()
  const hips = new T.Bone()
  hips.name = 'J_Bip_C_Hips'
  const head = new T.Bone()
  head.name = 'J_Bip_C_Head'
  head.position.set(0, 1.5, 0)
  hips.add(head)
  const leftArm = new T.Bone()
  leftArm.name = 'J_Bip_L_UpperArm'
  leftArm.position.set(0.2, 1.3, 0)
  hips.add(leftArm)

  const geo = new T.PlaneGeometry(1, 1)
  const vCount = geo.attributes.position.count
  const morphPos = new Float32Array(vCount * 3)
  morphPos[1] = 0.25
  geo.morphAttributes.position = [new T.Float32BufferAttribute(morphPos, 3)]
  geo.morphTargetsRelative = true
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(vCount * 4), 4))
  const w = new Float32Array(vCount * 4)
  for (let i = 0; i < vCount; i++) w[i * 4] = 1
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(w, 4))

  const mesh = new T.SkinnedMesh(geo, new T.MeshStandardMaterial({ name: 'FaceMat' }))
  mesh.name = 'Face'
  scene.add(hips, mesh)
  scene.updateMatrixWorld(true)
  mesh.bind(new T.Skeleton([hips, head, leftArm]))
  const bin = await new GLTFExporter().parseAsync(scene, { binary: true })
  assert.ok(bin instanceof ArrayBuffer)
  return bin
}

function patchGlbJson(glb, mutate) {
  const view = new DataView(glb)
  const jsonLen = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, jsonLen)))
  mutate(json)
  const newJsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const paddedLen = (newJsonBytes.length + 3) & ~3
  const binChunkStart = 20 + jsonLen
  const binTail = new Uint8Array(glb, binChunkStart)
  const out = new Uint8Array(20 + paddedLen + binTail.length)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, 0x46546c67, true)
  outView.setUint32(4, 2, true)
  outView.setUint32(8, out.length, true)
  outView.setUint32(12, paddedLen, true)
  outView.setUint32(16, 0x4e4f534a, true)
  out.fill(0x20, 20, 20 + paddedLen)
  out.set(newJsonBytes, 20)
  out.set(binTail, 20 + paddedLen)
  return out.buffer
}

const baseGlb = await makeRiggedMorphGlb()

// VRM 0.x
const vrm0Buf = patchGlbJson(baseGlb, (json) => {
  const idx = (n) => json.nodes.findIndex((x) => x.name === n)
  json.extensionsUsed = [...(json.extensionsUsed ?? []), 'VRM']
  json.extensionsRequired = ['VRM']
  json.extensions = {
    VRM: {
      exporterVersion: 'UniVRM-0.110',
      meta: { title: 'Aether Avatar', author: 'Studio', licenseName: 'CC0' },
      humanoid: {
        humanBones: [
          { bone: 'hips', node: idx('J_Bip_C_Hips') },
          { bone: 'head', node: idx('J_Bip_C_Head') },
          { bone: 'leftUpperArm', node: idx('J_Bip_L_UpperArm') },
        ],
      },
      blendShapeMaster: {
        blendShapeGroups: [
          {
            name: 'Joy',
            presetName: 'joy',
            binds: [{ mesh: 0, index: 0, weight: 80 }],
          },
        ],
      },
      materialProperties: [
        {
          name: 'FaceMat',
          shader: 'VRM/MToon',
          floatProperties: { _BlendMode: 1, _Cutoff: 0.45, _CullMode: 0 },
        },
      ],
    },
  }
})
const vrm0 = await readModel(vrm0Buf, 'Aether.vrm')
assert.equal(vrm0.format, 'vrm')
assert.equal(vrm0.vrm?.version, '0.x')
assert.equal(vrm0.vrm?.title, 'Aether Avatar')
assert.equal(vrm0.vrm?.author, 'Studio')
assert.equal(vrm0.vrm?.humanoidBones.hips, 'J_Bip_C_Hips')
assert.equal(vrm0.vrm?.humanoidBones.leftUpperArm, 'J_Bip_L_UpperArm')
assert.equal(vrm0.vrm?.expressions.length, 1)
assert.equal(vrm0.sources[0].material.side, T.DoubleSide)
assert.equal(vrm0.sources[0].material.alphaTest, 0.45)

applyVrmExpressions(vrm0.vrm, { Joy: 0.5 })
assert.ok(Math.abs(vrm0.sources[0].mesh.morphTargetInfluences[0] - 0.4) < 1e-6)

// VRM 1.0
const vrm1Buf = patchGlbJson(baseGlb, (json) => {
  const idx = (n) => json.nodes.findIndex((x) => x.name === n)
  json.extensionsUsed = [...(json.extensionsUsed ?? []), 'VRMC_vrm']
  json.extensionsRequired = ['VRMC_vrm']
  json.extensions = {
    VRMC_vrm: {
      specVersion: '1.0',
      meta: { name: 'Aether VRM1', authors: ['Alice', 'Bob'], licenseUrl: 'https://vrm.dev/licenses/1.0/' },
      humanoid: {
        humanBones: {
          hips: { node: idx('J_Bip_C_Hips') },
          head: { node: idx('J_Bip_C_Head') },
          leftUpperArm: { node: idx('J_Bip_L_UpperArm') },
        },
      },
      expressions: {
        preset: {
          happy: {
            morphTargetBinds: [{ node: idx('Face'), index: 0, weight: 1.0 }],
          },
        },
      },
    },
  }
})
const vrm1 = await readModel(vrm1Buf, 'Aether1.vrm')
assert.equal(vrm1.format, 'vrm')
assert.equal(vrm1.vrm?.version, '1.0')
assert.equal(vrm1.vrm?.title, 'Aether VRM1')
assert.equal(vrm1.vrm?.author, 'Alice, Bob')
assert.equal(vrm1.vrm?.humanoidBones.head, 'J_Bip_C_Head')
assert.equal(vrm1.vrm?.expressions.length, 1)
applyVrmExpressions(vrm1.vrm, { happy: 0.75 })
assert.ok(Math.abs(vrm1.sources[0].mesh.morphTargetInfluences[0] - 0.75) < 1e-6)

const exportedVrm = await exportPart({
  root: vrm1.gltf.scene,
  faces: new Map(vrm1.sources.map((s) => [s.mesh, range(s.n)])),
  keepRig: true,
  animations: false,
  pivot: 'original',
  clips: [],
  name: 'VRM1Export',
})
const vrmVal = await validateBytes(exportedVrm.bytes)
assert.equal(vrmVal.issues.numErrors, 0, JSON.stringify(vrmVal.issues.messages))
console.log('VRM 0.x and VRM 1.0 parsing, humanoid mapping, MToon, expressions and GLB export passed')
