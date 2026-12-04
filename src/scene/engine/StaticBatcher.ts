import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function isProtectedNode(obj: THREE.Object3D): boolean {
  if (!obj.visible) return true;
  if (obj.userData?.dynamic === true || obj.userData?.pick !== undefined) return true;
  return false;
}

function hasProtectedAncestor(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (isProtectedNode(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

const bakedSolidMatCache = new Map<string, THREE.MeshStandardMaterial>();

export function disposeStaticBatchCache(): void {
  for (const mat of bakedSolidMatCache.values()) {
    mat.dispose();
  }
  bakedSolidMatCache.clear();
}

function getBakedSolidMaterial(roughness: number, metalness: number, envMapIntensity: number): THREE.MeshStandardMaterial {
  const key = `${roughness.toFixed(1)}_${metalness.toFixed(1)}_${envMapIntensity.toFixed(1)}`;
  let mat = bakedSolidMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness,
      metalness,
      envMapIntensity,
    });
    mat.userData.shared = true;
    bakedSolidMatCache.set(key, mat);
  }
  return mat;
}

function isBakeableSolidStandard(mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return false;
  if (
    mat.map ||
    mat.normalMap ||
    mat.roughnessMap ||
    mat.metalnessMap ||
    mat.alphaMap ||
    mat.emissiveMap ||
    mat.aoMap
  ) {
    return false;
  }
  if (mat.transparent || mat.opacity < 0.999) return false;
  if (mat.side !== THREE.FrontSide) return false;
  if (mat.emissiveIntensity > 0.001 && (mat.emissive.r > 0.001 || mat.emissive.g > 0.001 || mat.emissive.b > 0.001)) {
    return false;
  }
  return true;
}

function bakeColorAttribute(geo: THREE.BufferGeometry, tint: THREE.Color) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const existing = geo.attributes.color;
  const colors = new Float32Array(count * 3);
  if (existing) {
    for (let i = 0; i < count; i++) {
      colors[i * 3] = existing.getX(i) * tint.r;
      colors[i * 3 + 1] = existing.getY(i) * tint.g;
      colors[i * 3 + 2] = existing.getZ(i) * tint.b;
    }
  } else {
    for (let i = 0; i < count; i++) {
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Merges static meshes AND unpacks small static InstancedMeshes (`count <= 20`)
 * across shared-material and multi-color untextured `MeshStandardMaterial`s
 * into vertex-colored combined draw calls in `root` local space.
 *
 * Keeps large instanced foliage/crowds (`count > 20`), `userData.pick`,
 * `userData.dynamic`, and `SkinnedMesh` untouched.
 */
export function batchStaticGroup(root: THREE.Object3D, label = 'static_batch'): number {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const relMatrix = new THREE.Matrix4();
  const instMat4 = new THREE.Matrix4();
  const instColor = new THREE.Color();

  interface BucketItem {
    sourceObj: THREE.Object3D;
    geometry: THREE.BufferGeometry;
    relMatrix: THREE.Matrix4;
    bakeTint: THREE.Color | null;
    disposeSourceInstanced: boolean;
  }
  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    bakeVertexColor: boolean;
    items: BucketItem[];
  }

  const buckets = new Map<string, Bucket>();

  const pushEntry = (
    sourceObj: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    relMat: THREE.Matrix4,
    instanceTint: THREE.Color | null,
    disposeSourceInstanced: boolean,
  ) => {
    const hasNormal = Boolean(geo.attributes.normal);
    const hasUv = Boolean(geo.attributes.uv);
    const hasIndex = Boolean(geo.index);

    let targetMat: THREE.Material = mat;
    let bakeTint: THREE.Color | null = null;
    let matBucketId = mat.uuid;
    let hasColorAttr = Boolean(geo.attributes.color);

    if (isBakeableSolidStandard(mat)) {
      const rq = Math.round(mat.roughness * 4) / 4;
      const mq = mat.metalness > 0.35 ? 0.65 : 0.0;
      const eq = Math.round(mat.envMapIntensity * 2) / 2;
      targetMat = getBakedSolidMaterial(rq, mq, eq);
      bakeTint = instanceTint ? mat.color.clone().multiply(instanceTint) : mat.color.clone();
      matBucketId = `solid_${rq}_${mq}_${eq}`;
      hasColorAttr = true;
    }

    const key = `${matBucketId}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}|${hasNormal ? 1 : 0}|${hasUv ? 1 : 0}|${hasColorAttr ? 1 : 0}|${hasIndex ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: targetMat,
        castShadow,
        receiveShadow,
        bakeVertexColor: bakeTint !== null,
        items: [],
      };
      buckets.set(key, bucket);
    }
    bucket.items.push({
      sourceObj,
      geometry: geo,
      relMatrix: relMat,
      bakeTint,
      disposeSourceInstanced,
    });
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (hasProtectedAncestor(obj, root)) return;

    const mat = obj.material;
    if (!mat || Array.isArray(mat)) return;

    const geo = obj.geometry;
    if (!geo || !geo.attributes?.position) return;

    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const inst = obj as THREE.InstancedMesh;
      const canUnpack =
        inst.count > 0 &&
        inst.count <= 24 &&
        !inst.userData?.keepInstanced &&
        (!inst.instanceColor || isBakeableSolidStandard(mat));
      if (!canUnpack) {
        inst.matrixAutoUpdate = false;
        inst.updateMatrix();
        return;
      }
      relMatrix.multiplyMatrices(invRoot, inst.matrixWorld);
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, instMat4);
        const itemRel = relMatrix.clone().multiply(instMat4);
        const tint = inst.instanceColor ? (inst.getColorAt(i, instColor), instColor.clone()) : null;
        pushEntry(inst, geo, mat, inst.castShadow, inst.receiveShadow, itemRel, tint, true);
      }
      return;
    }

    relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
    pushEntry(obj, geo, mat, obj.castShadow, obj.receiveShadow, relMatrix.clone(), null, false);
  });

  if (buckets.size === 0) return 0;

  let mergedDrawCalls = 0;
  const batchGroup = new THREE.Group();
  batchGroup.name = label;
  batchGroup.matrixAutoUpdate = false;
  batchGroup.updateMatrix();
  const removedSources = new Set<THREE.Object3D>();
  const instancedToDispose = new Set<THREE.InstancedMesh>();

  for (const bucket of buckets.values()) {
    // Only merge if there are multiple geometries OR unpacking an InstancedMesh alongside another source
    const uniqueSources = new Set<THREE.Object3D>();
    for (const it of bucket.items) uniqueSources.add(it.sourceObj);

    if (bucket.items.length < 2 || (uniqueSources.size === 1 && bucket.items[0].disposeSourceInstanced)) {
      for (const s of uniqueSources) {
        s.matrixAutoUpdate = false;
        s.updateMatrix();
      }
      continue;
    }

    const clonedGeos: THREE.BufferGeometry[] = [];
    for (const item of bucket.items) {
      const g = item.geometry.clone();
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
          g.deleteAttribute(attrName);
        }
      }
      if (bucket.bakeVertexColor && item.bakeTint) {
        bakeColorAttribute(g, item.bakeTint);
      }
      g.applyMatrix4(item.relMatrix);
      clonedGeos.push(g);
    }

    const merged = mergeGeometries(clonedGeos, false);
    for (const g of clonedGeos) g.dispose();

    if (!merged) {
      for (const s of uniqueSources) {
        s.matrixAutoUpdate = false;
        s.updateMatrix();
      }
      continue;
    }

    const combined = new THREE.Mesh(merged, bucket.material);
    combined.name = `${label}_merged_${mergedDrawCalls}`;
    combined.castShadow = bucket.castShadow;
    combined.receiveShadow = bucket.receiveShadow;
    combined.matrixAutoUpdate = false;
    combined.updateMatrix();
    batchGroup.add(combined);

    for (const item of bucket.items) {
      removedSources.add(item.sourceObj);
      if (item.disposeSourceInstanced && item.sourceObj instanceof THREE.InstancedMesh) {
        instancedToDispose.add(item.sourceObj);
      }
    }
    mergedDrawCalls++;
  }

  for (const inst of instancedToDispose) {
    inst.dispose();
  }
  for (const obj of removedSources) {
    if (obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh)) {
      if (!obj.geometry.userData?.shared) obj.geometry.dispose();
    }
    obj.parent?.remove(obj);
  }

  if (batchGroup.children.length > 0) {
    root.add(batchGroup);
  }

  root.traverse((obj) => {
    if (obj === root) return;
    if (hasProtectedAncestor(obj, root)) return;
    if (obj instanceof THREE.Group && obj.children.length === 0) return;
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
  });

  return mergedDrawCalls;
}
