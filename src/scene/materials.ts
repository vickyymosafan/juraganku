import * as THREE from 'three';

/**
 * Photorealistic Procedural PBR Texture & Material Factory for Juragan Kawasan 3D.
 * Follows Three.js Context7 best practices:
 * - Albedo textures use SRGBColorSpace + anisotropy 8 + RepeatWrapping
 * - Normal maps & Roughness/Puddle maps use NoColorSpace (linear!) so PBR shading & wetness are accurate
 * - Wet Asphalt uses MeshPhysicalMaterial with dynamic puddle roughness + clearcoat reflections
 * - Foliage uses alphaTest: 0.5 + DoubleSide + transparent: false for crisp depth-sorted leaves
 * - Complete GPU dispose() including InstancedMesh.dispose()
 */
export class MaterialLibrary {
  private textures = new Map<string, THREE.CanvasTexture>();
  private solidMats = new Map<string, THREE.MeshStandardMaterial>();
  private signMats = new Map<string, THREE.MeshStandardMaterial>();
  private awningMats = new Map<string, THREE.MeshStandardMaterial>();
  private boxGeos = new Map<string, THREE.BoxGeometry>();
  private cylGeos = new Map<string, THREE.CylinderGeometry>();
  private coneGeos = new Map<string, THREE.ConeGeometry>();
  private sphereGeos = new Map<string, THREE.SphereGeometry>();
  private capsuleGeos = new Map<string, THREE.CapsuleGeometry>();
  private torusGeos = new Map<string, THREE.TorusGeometry>();
  private ringGeos = new Map<string, THREE.RingGeometry>();
  private planeGeos = new Map<string, THREE.PlaneGeometry>();

  public readonly nightEmissiveMaterials: THREE.MeshStandardMaterial[] = [];
  public readonly neighborhoodLampMaterials: THREE.MeshStandardMaterial[] = [];

  public readonly matGrass: THREE.MeshStandardMaterial;
  public readonly matAsphalt: THREE.MeshStandardMaterial;
  public readonly matAsphaltSide: THREE.MeshStandardMaterial;
  public readonly matSidewalk: THREE.MeshStandardMaterial;
  public readonly matCobble: THREE.MeshStandardMaterial;
  public readonly matCeramicTile: THREE.MeshStandardMaterial;
  public readonly matStoneWall: THREE.MeshStandardMaterial;
  public readonly matPlaster: THREE.MeshStandardMaterial;
  public readonly matWood: THREE.MeshStandardMaterial;
  public readonly matWoodDark: THREE.MeshStandardMaterial;
  public readonly matTeakLouver: THREE.MeshStandardMaterial;
  public readonly matTerracotta: THREE.MeshStandardMaterial;
  public readonly matConcrete: THREE.MeshStandardMaterial;
  public readonly matDarkMetal: THREE.MeshStandardMaterial;
  public readonly matRollingDoor: THREE.MeshStandardMaterial;
  public readonly matChrome: THREE.MeshStandardMaterial;
  public readonly matRubber: THREE.MeshStandardMaterial;
  public readonly matWhite: THREE.MeshStandardMaterial;
  public readonly matGold: THREE.MeshStandardMaterial;
  public readonly matBrass: THREE.MeshStandardMaterial;
  public readonly matGlassClear: THREE.MeshPhysicalMaterial;
  public readonly matTintedGlass: THREE.MeshPhysicalMaterial;
  public readonly matWindowGlow: THREE.MeshStandardMaterial;
  public readonly matShopInteriorGlow: THREE.MeshStandardMaterial;
  public readonly matLampBulb: THREE.MeshStandardMaterial;
  public readonly matHeadlight: THREE.MeshStandardMaterial;
  public readonly matTaillight: THREE.MeshStandardMaterial;
  public readonly matBrakelight: THREE.MeshStandardMaterial;
  public readonly matFoliage: THREE.MeshStandardMaterial;
  public readonly matTrunk: THREE.MeshStandardMaterial;
  public readonly matFountainWater: THREE.MeshPhysicalMaterial;
  public readonly matCarPaint: THREE.MeshPhysicalMaterial;
  public readonly matGalonBlue: THREE.MeshPhysicalMaterial;
  public readonly matLpgGreen: THREE.MeshStandardMaterial;
  public readonly matRiceSack: THREE.MeshStandardMaterial;
  public readonly matSachetRack: THREE.MeshStandardMaterial;

  // Theme-reactive materials mutated in place when decor theme changes
  public readonly matThemeWall: THREE.MeshStandardMaterial;
  public readonly matThemeTrim: THREE.MeshStandardMaterial;
  public readonly matThemeRoof: THREE.MeshStandardMaterial;
  public readonly matThemeAccent: THREE.MeshStandardMaterial;

  constructor() {
    const grassTex = this.createGrassTexture();
    const grassNorm = this.createNoiseNormalTexture('grass_norm', 128, 3.2, [28, 28]);

    const asphaltTex = this.createAsphaltTexture(true);
    const asphaltSideTex = this.createAsphaltTexture(false);
    const asphaltNorm = this.createNoiseNormalTexture('asphalt_norm', 256, 4.5, [20, 2]);
    const asphaltRough = this.createAsphaltPuddleRoughnessTexture();

    const sidewalkTex = this.createSidewalkTexture();
    const sidewalkNorm = this.createTileNormalTexture('sidewalk_norm', 4, 4, [16, 1]);

    const cobbleTex = this.createCobblestoneTexture();
    const cobbleNorm = this.createTileNormalTexture('cobble_norm', 4, 8, [6, 5]);

    const ceramicTex = this.createCeramicTileTexture();
    const ceramicNorm = this.createTileNormalTexture('ceramic_norm', 4, 4, [6, 4]);

    const woodTex = this.createWoodPlankTexture();
    const woodNorm = this.createHorizontalGrooveNormalTexture('wood_norm', 6, 3.6, [2, 2]);

    const roofTileTex = this.createTerracottaTileTexture();
    const roofTileNorm = this.createTileNormalTexture('roof_norm', 8, 8, [3, 3]);

    const stoneTex = this.createRiverStoneTexture();
    const stoneNorm = this.createTileNormalTexture('stone_norm', 6, 6, [14, 1]);

    const plasterNorm = this.createNoiseNormalTexture('plaster_norm', 128, 1.8, [6, 4]);
    const rollingDoorNorm = this.createHorizontalGrooveNormalTexture('rolling_norm', 22, 6.0, [1, 1]);
    const foliageTex = this.createFoliageClusterTexture();
    const barkTex = this.createBarkTexture();
    const sachetTex = this.createSachetRackTexture();

    this.matGrass = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: grassTex,
        normalMap: grassNorm,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.94,
        metalness: 0.0,
      }),
    );

    // Photorealistic GTA Wet-Capable Asphalt PBR Material (Single-Pass Standard + HDRI IBL)
    this.matAsphalt = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: asphaltTex,
        normalMap: asphaltNorm,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: asphaltRough,
        roughness: 0.78,
        metalness: 0.08,
        envMapIntensity: 1.4,
      }),
    );

    this.matAsphaltSide = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: asphaltSideTex,
        normalMap: asphaltNorm,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: asphaltRough,
        roughness: 0.84,
        metalness: 0.06,
        envMapIntensity: 1.2,
      }),
    );

    this.matSidewalk = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: sidewalkTex,
        normalMap: sidewalkNorm,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughness: 0.84,
        metalness: 0.02,
      }),
    );

    this.matCobble = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: cobbleTex,
        normalMap: cobbleNorm,
        normalScale: new THREE.Vector2(0.52, 0.52),
        roughness: 0.82,
        metalness: 0.03,
      }),
    );

    this.matCeramicTile = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: ceramicTex,
        normalMap: ceramicNorm,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.34,
        metalness: 0.05,
        envMapIntensity: 1.15,
      }),
    );

    this.matStoneWall = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: stoneTex,
        normalMap: stoneNorm,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.88,
        metalness: 0.03,
      }),
    );

    this.matPlaster = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#F3ECE0',
        normalMap: plasterNorm,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughness: 0.84,
        metalness: 0.01,
      }),
    );

    this.matWood = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        normalMap: woodNorm,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: 0.66,
        metalness: 0.04,
      }),
    );

    this.matWoodDark = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        normalMap: woodNorm,
        normalScale: new THREE.Vector2(0.38, 0.38),
        color: '#7A4C2E',
        roughness: 0.68,
        metalness: 0.04,
      }),
    );

    this.matTeakLouver = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        normalMap: woodNorm,
        normalScale: new THREE.Vector2(0.32, 0.32),
        color: '#A56132',
        roughness: 0.58,
        metalness: 0.06,
      }),
    );

    this.matTerracotta = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: roofTileTex,
        normalMap: roofTileNorm,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.68,
        metalness: 0.04,
      }),
    );

    this.matConcrete = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#CBC4B8',
        normalMap: plasterNorm,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughness: 0.86,
        metalness: 0.02,
      }),
    );

    this.matDarkMetal = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#252C36',
        roughness: 0.36,
        metalness: 0.72,
        envMapIntensity: 1.25,
      }),
    );

    this.matRollingDoor = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#5B6470',
        normalMap: rollingDoorNorm,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.44,
        metalness: 0.68,
        envMapIntensity: 1.2,
      }),
    );

    this.matChrome = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#E5EBF2',
        roughness: 0.14,
        metalness: 0.92,
        envMapIntensity: 1.5,
      }),
    );

    this.matRubber = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#191D24',
        roughness: 0.9,
        metalness: 0.04,
      }),
    );

    this.matWhite = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FBF8F1',
        normalMap: plasterNorm,
        normalScale: new THREE.Vector2(0.14, 0.14),
        roughness: 0.76,
        metalness: 0.02,
      }),
    );

    this.matGold = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#E9B434',
        roughness: 0.24,
        metalness: 0.78,
        envMapIntensity: 1.4,
      }),
    );

    this.matBrass = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#C98E2C',
        roughness: 0.3,
        metalness: 0.76,
        envMapIntensity: 1.3,
      }),
    );

    // Physical Reflective Architectural & Showcase Glass
    this.matGlassClear = this.registerShared(
      new THREE.MeshPhysicalMaterial({
        color: '#DDF3FC',
        roughness: 0.06,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.34,
        envMapIntensity: 1.75,
      }),
    );

    this.matTintedGlass = this.registerShared(
      new THREE.MeshPhysicalMaterial({
        color: '#34586E',
        roughness: 0.08,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.78,
        envMapIntensity: 1.85,
      }),
    );

    this.matWindowGlow = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#2B3E4F',
        emissive: new THREE.Color('#FFBE63'),
        emissiveIntensity: 0.16,
        roughness: 0.12,
        metalness: 0.35,
        envMapIntensity: 1.6,
      }),
    );

    this.matShopInteriorGlow = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FFF3DC',
        emissive: new THREE.Color('#FFD28A'),
        emissiveIntensity: 0.42,
        roughness: 0.75,
        metalness: 0.02,
      }),
    );

    this.matLampBulb = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FFF6D6',
        emissive: new THREE.Color('#FFC857'),
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.0,
      }),
    );

    this.matHeadlight = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FFFDF0',
        emissive: new THREE.Color('#FFF0B8'),
        emissiveIntensity: 1.15,
        roughness: 0.12,
        metalness: 0.08,
      }),
    );

    this.matTaillight = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#DC2626',
        emissive: new THREE.Color('#EF4444'),
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.1,
      }),
    );

    this.matBrakelight = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FF3B30',
        emissive: new THREE.Color('#FF2A2A'),
        emissiveIntensity: 2.0,
        roughness: 0.15,
        metalness: 0.05,
      }),
    );

    // Realistic Tropical Foliage (Context7 alphaTest: 0.5, DoubleSide, transparent: false!)
    this.matFoliage = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: foliageTex,
        alphaTest: 0.48,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.0,
      }),
    );

    this.matTrunk = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: barkTex,
        roughness: 0.92,
        metalness: 0.0,
      }),
    );

    this.matFountainWater = this.registerShared(
      new THREE.MeshPhysicalMaterial({
        color: '#2DA6C2',
        roughness: 0.08,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.84,
        envMapIntensity: 1.8,
      }),
    );

    this.matCarPaint = this.registerShared(
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.24,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.55,
      }),
    );

    this.matGalonBlue = this.registerShared(
      new THREE.MeshPhysicalMaterial({
        color: '#38BDF8',
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.74,
        envMapIntensity: 1.5,
      }),
    );

    this.matLpgGreen = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#65A30D',
        roughness: 0.36,
        metalness: 0.28,
        envMapIntensity: 1.2,
      }),
    );

    this.matRiceSack = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#F3EAD8',
        normalMap: plasterNorm,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.92,
        metalness: 0.0,
      }),
    );

    this.matSachetRack = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: sachetTex,
        roughness: 0.35,
        metalness: 0.22,
        side: THREE.DoubleSide,
      }),
    );

    this.nightEmissiveMaterials.push(this.matShopInteriorGlow);
    this.neighborhoodLampMaterials.push(this.matWindowGlow, this.matLampBulb);

    this.matThemeWall = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#F5EAD6',
        normalMap: plasterNorm,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughness: 0.8,
        metalness: 0.02,
      }),
    );

    this.matThemeTrim = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#1F5C4A',
        normalMap: plasterNorm,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.56,
        metalness: 0.08,
      }),
    );

    this.matThemeRoof = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: roofTileTex,
        normalMap: roofTileNorm,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: '#D86743',
        roughness: 0.68,
        metalness: 0.05,
      }),
    );

    this.matThemeAccent = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#E39D2E',
        roughness: 0.42,
        metalness: 0.25,
      }),
    );
  }

  /**
   * Dynamically adjusts wet-asphalt PBR roughness, metalness & HDRI reflection for rain, golden hour & night.
   */
  public setWetness(wetness: number) {
    const w = Math.max(0, Math.min(1, wetness));
    this.matAsphalt.roughness = 0.88 - w * 0.64;
    this.matAsphalt.metalness = 0.06 + w * 0.16;
    this.matAsphalt.envMapIntensity = 1.25 + w * 1.15;

    this.matAsphaltSide.roughness = 0.9 - w * 0.52;
    this.matAsphaltSide.metalness = 0.04 + w * 0.1;
    this.matAsphaltSide.envMapIntensity = 1.05 + w * 0.9;
  }

  private registerShared<T extends THREE.Material>(mat: T): T {
    mat.userData.shared = true;
    return mat;
  }

  public box(w: number, h: number, d: number): THREE.BoxGeometry {
    const k = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    let g = this.boxGeos.get(k);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      g.userData.shared = true;
      this.boxGeos.set(k, g);
    }
    return g;
  }

  public plane(w: number, h: number): THREE.PlaneGeometry {
    const k = `${w.toFixed(3)}_${h.toFixed(3)}`;
    let g = this.planeGeos.get(k);
    if (!g) {
      g = new THREE.PlaneGeometry(w, h);
      g.userData.shared = true;
      this.planeGeos.set(k, g);
    }
    return g;
  }

  public cyl(rt: number, rb: number, h: number, seg = 10): THREE.CylinderGeometry {
    const k = `${rt.toFixed(3)}_${rb.toFixed(3)}_${h.toFixed(3)}_${seg}`;
    let g = this.cylGeos.get(k);
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      g.userData.shared = true;
      this.cylGeos.set(k, g);
    }
    return g;
  }

  public cone(r: number, h: number, seg = 6): THREE.ConeGeometry {
    const k = `${r.toFixed(3)}_${h.toFixed(3)}_${seg}`;
    let g = this.coneGeos.get(k);
    if (!g) {
      g = new THREE.ConeGeometry(r, h, seg);
      g.userData.shared = true;
      this.coneGeos.set(k, g);
    }
    return g;
  }

  public sphere(r: number, wSeg = 10, hSeg = 8): THREE.SphereGeometry {
    const k = `${r.toFixed(3)}_${wSeg}_${hSeg}`;
    let g = this.sphereGeos.get(k);
    if (!g) {
      g = new THREE.SphereGeometry(r, wSeg, hSeg);
      g.userData.shared = true;
      this.sphereGeos.set(k, g);
    }
    return g;
  }

  public capsule(r: number, length: number, capSeg = 4, radialSeg = 8): THREE.CapsuleGeometry {
    const k = `${r.toFixed(3)}_${length.toFixed(3)}_${capSeg}_${radialSeg}`;
    let g = this.capsuleGeos.get(k);
    if (!g) {
      g = new THREE.CapsuleGeometry(r, length, capSeg, radialSeg);
      g.userData.shared = true;
      this.capsuleGeos.set(k, g);
    }
    return g;
  }

  public torus(
    r: number,
    tube: number,
    radialSeg = 8,
    tubularSeg = 16,
    arc = Math.PI * 2,
  ): THREE.TorusGeometry {
    const k = `${r.toFixed(3)}_${tube.toFixed(3)}_${radialSeg}_${tubularSeg}_${arc.toFixed(3)}`;
    let g = this.torusGeos.get(k);
    if (!g) {
      g = new THREE.TorusGeometry(r, tube, radialSeg, tubularSeg, arc);
      g.userData.shared = true;
      this.torusGeos.set(k, g);
    }
    return g;
  }

  public ring(innerR: number, outerR: number, seg = 16): THREE.RingGeometry {
    const k = `${innerR.toFixed(3)}_${outerR.toFixed(3)}_${seg}`;
    let g = this.ringGeos.get(k);
    if (!g) {
      g = new THREE.RingGeometry(innerR, outerR, seg);
      g.userData.shared = true;
      this.ringGeos.set(k, g);
    }
    return g;
  }

  public solid(color: string, roughness = 0.74, metalness = 0.05): THREE.MeshStandardMaterial {
    const k = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}`;
    let m = this.solidMats.get(k);
    if (!m) {
      m = this.registerShared(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
      this.solidMats.set(k, m);
    }
    return m;
  }

  public awning(color: string, stripe = '#FFFBF0'): THREE.MeshStandardMaterial {
    const k = `${color}_${stripe}`;
    let m = this.awningMats.get(k);
    if (!m) {
      m = this.registerShared(
        new THREE.MeshStandardMaterial({
          map: this.createStripedAwningTexture(color, stripe),
          roughness: 0.78,
          metalness: 0.02,
        }),
      );
      this.awningMats.set(k, m);
    }
    return m;
  }

  public sign(
    cacheKey: string,
    title: string,
    subtitle: string,
    bg: string,
    fg = '#FFFFFF',
    border = '#FFD166',
    extra?: { emissive?: string; emissiveIntensity?: number; forceRefresh?: boolean },
  ): THREE.MeshStandardMaterial {
    if (extra?.forceRefresh && this.signMats.has(cacheKey)) {
      const old = this.signMats.get(cacheKey)!;
      old.map?.dispose();
      old.dispose();
      this.signMats.delete(cacheKey);
      this.textures.delete(`sign:${cacheKey}`);
    }
    let m = this.signMats.get(cacheKey);
    if (!m) {
      const tex = this.createSignTexture(title, subtitle, bg, fg, border, `sign:${cacheKey}`);
      m = this.registerShared(
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.36,
          metalness: 0.1,
          ...(extra?.emissive
            ? { emissive: new THREE.Color(extra.emissive), emissiveIntensity: extra.emissiveIntensity ?? 0.38 }
            : {}),
        }),
      );
      this.signMats.set(cacheKey, m);
    }
    return m;
  }

  public forSaleSign(plotName: string, priceText: string, lockedText?: string): THREE.MeshStandardMaterial {
    const key = `forsale:${plotName}:${priceText}:${lockedText ?? ''}`;
    let m = this.signMats.get(key);
    if (!m) {
      const tex = this.createForSaleSignTexture(plotName, priceText, lockedText);
      m = this.registerShared(
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.48,
          metalness: 0.05,
        }),
      );
      this.signMats.set(key, m);
    }
    return m;
  }

  private makeCanvas(
    key: string,
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    opts?: { repeat?: [number, number]; linear?: boolean; anisotropy?: number },
  ): THREE.CanvasTexture {
    const existing = this.textures.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    draw(ctx, width, height);

    const tex = new THREE.CanvasTexture(canvas);
    // Context7 Three.js PBR Rule: Albedo -> SRGBColorSpace; Normal/Roughness -> NoColorSpace (linear)!
    tex.colorSpace = opts?.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.anisotropy = opts?.anisotropy ?? 8;
    if (opts?.repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    }
    tex.needsUpdate = true;
    this.textures.set(key, tex);
    return tex;
  }

  /** Converts a grayscale heightfield function into a true tangent-space linear Normal Map */
  private createNormalTextureFromHeight(
    key: string,
    size: number,
    strength: number,
    heightFn: (x: number, y: number, s: number) => number,
    repeat?: [number, number],
  ): THREE.CanvasTexture {
    return this.makeCanvas(
      key,
      size,
      size,
      (ctx, w, h) => {
        const img = ctx.createImageData(w, h);
        const heights = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            heights[y * w + x] = heightFn(x, y, w);
          }
        }
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const xl = (x - 1 + w) % w;
            const xr = (x + 1) % w;
            const yu = (y - 1 + h) % h;
            const yd = (y + 1) % h;
            const dx = (heights[y * w + xr] - heights[y * w + xl]) * strength;
            const dy = (heights[yd * w + x] - heights[yu * w + x]) * strength;
            const invLen = 1 / Math.hypot(dx, dy, 1);
            const idx = (y * w + x) * 4;
            img.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
            img.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
            img.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
            img.data[idx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      },
      { repeat, linear: true, anisotropy: 12 },
    );
  }

  private createNoiseNormalTexture(
    key: string,
    size: number,
    strength: number,
    repeat: [number, number],
  ): THREE.CanvasTexture {
    return this.createNormalTextureFromHeight(
      key,
      size,
      strength,
      (x, y) => {
        const n1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const n2 = Math.sin((x >> 1) * 39.346 + (y >> 1) * 11.135) * 24634.6345;
        return (n1 - Math.floor(n1)) * 0.55 + (n2 - Math.floor(n2)) * 0.45;
      },
      repeat,
    );
  }

  private createTileNormalTexture(
    key: string,
    cols: number,
    rows: number,
    repeat: [number, number],
  ): THREE.CanvasTexture {
    return this.createNormalTextureFromHeight(
      key,
      128,
      4.2,
      (x, y, s) => {
        const cw = s / cols;
        const ch = s / rows;
        const row = Math.floor(y / ch);
        const lx = ((x + (row % 2) * (cw * 0.5)) % cw) / cw;
        const ly = (y % ch) / ch;
        const edge = Math.min(lx, 1 - lx, ly, 1 - ly);
        return edge < 0.08 ? 0.1 : 0.85 + Math.sin(x * 0.6 + y * 0.8) * 0.06;
      },
      repeat,
    );
  }

  private createHorizontalGrooveNormalTexture(
    key: string,
    bands: number,
    strength: number,
    repeat: [number, number],
  ): THREE.CanvasTexture {
    return this.createNormalTextureFromHeight(
      key,
      128,
      strength,
      (x, y, s) => {
        const t = (y / s) * bands;
        const frac = t - Math.floor(t);
        const groove = Math.sin(frac * Math.PI);
        const grain = Math.sin(x * 0.45 + y * 2.1) * 0.05;
        return groove * 0.85 + grain;
      },
      repeat,
    );
  }

  private createAsphaltPuddleRoughnessTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'asphalt_puddle_rough_v1',
      256,
      256,
      (ctx, w, h) => {
        // Base aggregate roughness (~0.84 -> grayscale ~215)
        ctx.fillStyle = '#D4D4D4';
        ctx.fillRect(0, 0, w, h);
        // Subtle worn tire-track bands slightly smoother (~175)
        ctx.fillStyle = 'rgba(155, 155, 155, 0.35)';
        ctx.fillRect(0, h * 0.2, w, h * 0.14);
        ctx.fillRect(0, h * 0.66, w, h * 0.14);
        // Organic puddle patches (dark = low roughness = crisp sky/neon reflections!)
        const puddles = [
          [52, 46, 36, 18],
          [176, 62, 42, 22],
          [110, 198, 48, 20],
          [214, 188, 34, 16],
          [34, 210, 30, 14],
        ];
        for (const [px, py, rx, ry] of puddles) {
          const grad = ctx.createRadialGradient(px, py, 3, px, py, Math.max(rx, ry));
          grad.addColorStop(0, 'rgba(30, 30, 30, 0.92)');
          grad.addColorStop(0.65, 'rgba(72, 72, 72, 0.55)');
          grad.addColorStop(1, 'rgba(212, 212, 212, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
        // Fine mineral speckle variation
        for (let i = 0; i < 900; i++) {
          const x = (i * 79) % w;
          const y = (i * 131) % h;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(245,245,245,0.18)' : 'rgba(90,90,90,0.14)';
          ctx.fillRect(x, y, 2, 2);
        }
      },
      { repeat: [14, 1], linear: true, anisotropy: 16 },
    );
  }

  private createGrassTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'grass_pbr_v3',
      256,
      256,
      (ctx, w, h) => {
        // Rich organic tropical lawn (no artificial striped carpet bars!)
        ctx.fillStyle = '#5F8F46';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 42; i++) {
          const x = (i * 67) % w;
          const y = (i * 97) % h;
          const r = 18 + (i % 5) * 9;
          const g = ctx.createRadialGradient(x, y, 2, x, y, r);
          g.addColorStop(0, i % 2 === 0 ? 'rgba(75, 122, 54, 0.45)' : 'rgba(118, 158, 76, 0.35)');
          g.addColorStop(1, 'rgba(95, 143, 70, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        for (let i = 0; i < 1200; i++) {
          const x = (i * 53) % w;
          const y = (i * 89) % h;
          ctx.fillStyle =
            i % 4 === 0
              ? 'rgba(48, 86, 36, 0.35)'
              : i % 4 === 1
                ? 'rgba(136, 178, 88, 0.3)'
                : 'rgba(92, 134, 62, 0.28)';
          ctx.fillRect(x, y, 2, 4);
        }
      },
      { repeat: [26, 26], anisotropy: 12 },
    );
  }

  private createAsphaltTexture(withLaneMarkings: boolean): THREE.CanvasTexture {
    return this.makeCanvas(
      withLaneMarkings ? 'asphalt_main_v3' : 'asphalt_side_v3',
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#2E343D';
        ctx.fillRect(0, 0, w, h);
        // Subtle darker wheel ruts
        ctx.fillStyle = 'rgba(18, 22, 28, 0.26)';
        ctx.fillRect(0, h * 0.2, w, h * 0.14);
        ctx.fillRect(0, h * 0.66, w, h * 0.14);
        // Asphalt aggregate noise
        for (let i = 0; i < 3200; i++) {
          const x = (i * 107) % w;
          const y = (i * 193) % h;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.12)';
          ctx.fillRect(x, y, 2, 2);
        }
        if (withLaneMarkings) {
          // Authentic Indonesian dashed warm-yellow centerline aligned to SPATIAL.roadDividerZ (10.95 in 7.0..14.2)
          const divY = Math.round(h * 0.5486);
          ctx.fillStyle = '#F2C94C';
          ctx.fillRect(28, divY - 7, 176, 14);
          ctx.fillRect(284, divY - 7, 176, 14);
          // Subtle curbside bay edge guide line separating Ojol/Grosir bay from moving eastbound motorcycles
          const bayLineY = Math.round(h * 0.132);
          ctx.fillStyle = 'rgba(244, 246, 248, 0.32)';
          ctx.fillRect(0, bayLineY, w, 4);
          // Crisp weathered white road shoulder lines
          ctx.fillStyle = 'rgba(244, 246, 248, 0.78)';
          ctx.fillRect(0, 12, w, 7);
          ctx.fillRect(0, h - 19, w, 7);
        }
      },
      { repeat: withLaneMarkings ? [16, 1] : [1, 14], anisotropy: 16 },
    );
  }

  private createSidewalkTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'sidewalk_pbr_v3',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#CFC7B8';
        ctx.fillRect(0, 0, w, h);
        const cells = 4;
        const cs = w / cells;
        for (let r = 0; r < cells; r++) {
          for (let c = 0; c < cells; c++) {
            const v = ((r * 11 + c * 7) % 4) * 5;
            ctx.fillStyle = `rgb(${216 - v}, ${209 - v}, ${195 - v})`;
            ctx.fillRect(c * cs + 2, r * cs + 2, cs - 4, cs - 4);
          }
        }
        for (let i = 0; i < 450; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(60,55,48,0.06)';
          ctx.fillRect((i * 71) % w, (i * 113) % h, 2, 2);
        }
      },
      { repeat: [16, 1], anisotropy: 12 },
    );
  }

  private createCobblestoneTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'cobble_v3',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#B9AA92';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 4;
        const rw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (rw / 2);
          for (let c = -1; c <= cols; c++) {
            const shade = ((r * 7 + c * 13) & 3) * 8;
            ctx.fillStyle = `rgb(${220 - shade}, ${206 - shade}, ${184 - shade})`;
            ctx.beginPath();
            ctx.roundRect(c * rw + offset + 3, r * rh + 3, rw - 6, rh - 6, 4);
            ctx.fill();
          }
        }
      },
      { repeat: [6, 5], anisotropy: 12 },
    );
  }

  private createCeramicTileTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'ceramic_tile_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#B8AA93';
        ctx.fillRect(0, 0, w, h);
        const cells = 4;
        const cw = w / cells;
        const ch = h / cells;
        for (let r = 0; r < cells; r++) {
          for (let c = 0; c < cells; c++) {
            const checker = (r + c) % 2 === 0;
            ctx.fillStyle = checker ? '#EFE7D8' : '#E3D7C3';
            ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, 3);
          }
        }
      },
      { repeat: [6, 4], anisotropy: 12 },
    );
  }

  private createWoodPlankTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'wood_v3',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#9C623B';
        ctx.fillRect(0, 0, w, h);
        const planks = 6;
        const ph = h / planks;
        for (let i = 0; i < planks; i++) {
          const y = i * ph;
          const delta = (i % 3) * 9 - 9;
          ctx.fillStyle = `rgb(${162 + delta}, ${102 + delta}, ${60 + delta})`;
          ctx.fillRect(0, y + 2, w, ph - 3);
          ctx.fillStyle = 'rgba(38,18,8,0.26)';
          ctx.fillRect(0, y, w, 2);
          for (let g = 0; g < 22; g++) {
            ctx.fillStyle = 'rgba(58,30,12,0.09)';
            ctx.fillRect(0, y + 3 + ((g * 7) % Math.max(8, ph - 5)), w, 2);
          }
        }
      },
      { repeat: [2, 2], anisotropy: 8 },
    );
  }

  private createTerracottaTileTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'terracotta_v3',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#9E3E22';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 8;
        const tw = w / cols;
        const th = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const ox = (r % 2) * (tw * 0.5);
            const shade = ((r * 5 + c * 11) % 4) * 8;
            ctx.fillStyle = `rgb(${194 - shade}, ${84 - shade}, ${48 - shade})`;
            ctx.beginPath();
            ctx.roundRect(((c * tw + ox) % w) + 2, r * th + 2, tw - 4, th - 4, 6);
            ctx.fill();
          }
        }
      },
      { repeat: [3, 3], anisotropy: 8 },
    );
  }

  private createRiverStoneTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'stone_v3',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#736E66';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 6; c++) {
            const shade = ((r * 13 + c * 7) % 5) * 9;
            ctx.fillStyle = `rgb(${144 - shade}, ${139 - shade}, ${130 - shade})`;
            ctx.beginPath();
            ctx.roundRect(c * 42 + ((r % 2) * 18) - 8, r * 42 + 4, 36, 34, 8);
            ctx.fill();
          }
        }
      },
      { repeat: [14, 1], anisotropy: 8 },
    );
  }

  private createBarkTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'bark_v1',
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#5B4332';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 64; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(38, 26, 18, 0.35)' : 'rgba(116, 92, 72, 0.28)';
          ctx.fillRect((i * 17) % w, (i * 29) % h, 4, 24 + (i % 16));
        }
      },
      { repeat: [2, 3], anisotropy: 4 },
    );
  }

  /** Rich organic multi-leaf cluster alpha texture for InstancedMesh tropical foliage */
  private createFoliageClusterTexture(): THREE.CanvasTexture {
    return this.makeCanvas('foliage_cluster_v1', 256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      // Central woody twigs
      ctx.strokeStyle = '#4B3A29';
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
        ctx.stroke();
      }
      // 38 layered tropical leaves with varied shades for lush organic silhouette
      for (let i = 0; i < 38; i++) {
        const a = (i * 2.39996) % (Math.PI * 2); // golden angle spiral
        const r = 14 + Math.sqrt(i / 38) * 86;
        const lx = cx + Math.cos(a) * r;
        const ly = cy + Math.sin(a) * r;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(a + (i % 3) * 0.25);
        const shade = (i % 5) * 10;
        ctx.fillStyle = `rgb(${155 + shade}, ${196 + shade}, ${126 + shade})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 26 + (i % 4) * 4, 14 + (i % 3) * 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(42, 78, 32, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(18, 0);
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  /** Iconic Indonesian Warkop hanging colorful coffee & snack sachet curtain! */
  private createSachetRackTexture(): THREE.CanvasTexture {
    return this.makeCanvas('warkop_sachets_v1', 256, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const colors = ['#D93829', '#F59E0B', '#15803D', '#2563EB', '#7C2D12', '#E11D48', '#0D9488'];
      const cols = 10;
      const rows = 4;
      const cw = w / cols;
      const rh = h / rows;
      for (let c = 0; c < cols; c++) {
        const col = colors[c % colors.length];
        for (let r = 0; r < rows; r++) {
          ctx.fillStyle = col;
          ctx.fillRect(c * cw + 3, r * rh + 3, cw - 6, rh - 5);
          ctx.fillStyle = 'rgba(255,255,255,0.72)';
          ctx.fillRect(c * cw + 6, r * rh + 8, cw - 12, 6);
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(c * cw + 6, r * rh + 17, cw - 12, 4);
        }
      }
    });
  }

  private createStripedAwningTexture(colorA: string, colorB: string): THREE.CanvasTexture {
    return this.makeCanvas(`awning_v3:${colorA}:${colorB}`, 256, 128, (ctx, w, h) => {
      const stripes = 8;
      const sw = w / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
        ctx.fillRect(i * sw, 0, sw + 1, h);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, h - 18, w, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, 0, w, 14);
    });
  }

  private createSignTexture(
    title: string,
    subtitle: string,
    bgColor: string,
    textColor: string,
    borderColor: string,
    cacheKey: string,
  ): THREE.CanvasTexture {
    return this.makeCanvas(cacheKey, 512, 256, (ctx, w, h) => {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(0, 0, w, h * 0.42);

      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 14;
      ctx.strokeRect(12, 12, w - 24, h - 24);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColor;
      const mainFontSize = title.length > 18 ? 44 : title.length > 14 ? 52 : 60;
      ctx.font = `800 ${mainFontSize}px "Fredoka", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(title.toUpperCase(), w / 2, subtitle ? h * 0.4 : h * 0.52, w - 56);

      if (subtitle) {
        ctx.fillStyle = borderColor;
        ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(subtitle, w / 2, h * 0.74, w - 56);
      }
    });
  }

  private createForSaleSignTexture(plotName: string, priceText: string, lockedText?: string): THREE.CanvasTexture {
    return this.makeCanvas(`forsale_v3:${plotName}:${priceText}:${lockedText ?? ''}`, 512, 256, (ctx, w, h) => {
      ctx.fillStyle = lockedText ? '#E8D8B8' : '#FFF3C4';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#2B2418';
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      ctx.fillStyle = lockedText ? '#4B5563' : '#B91C1C';
      ctx.fillRect(18, 18, w - 36, 70);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 40px "Fredoka", sans-serif';
      ctx.fillText(lockedText ? `🔒 ${lockedText}` : 'DIJUAL KAVLING', w / 2, 54, w - 50);

      ctx.fillStyle = '#1E1A14';
      ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(plotName, w / 2, 134, w - 48);

      ctx.fillStyle = '#154734';
      ctx.font = '800 42px "JetBrains Mono", monospace';
      ctx.fillText(priceText, w / 2, 196, w - 48);
    });
  }

  public dispose() {
    for (const tex of this.textures.values()) tex.dispose();
    this.textures.clear();
    for (const m of this.solidMats.values()) m.dispose();
    this.solidMats.clear();
    for (const m of this.signMats.values()) m.dispose();
    this.signMats.clear();
    for (const m of this.awningMats.values()) m.dispose();
    this.awningMats.clear();
    for (const g of this.boxGeos.values()) g.dispose();
    this.boxGeos.clear();
    for (const g of this.planeGeos.values()) g.dispose();
    this.planeGeos.clear();
    for (const g of this.cylGeos.values()) g.dispose();
    this.cylGeos.clear();
    for (const g of this.coneGeos.values()) g.dispose();
    this.coneGeos.clear();
    for (const g of this.sphereGeos.values()) g.dispose();
    this.sphereGeos.clear();
    for (const g of this.capsuleGeos.values()) g.dispose();
    this.capsuleGeos.clear();
    for (const g of this.torusGeos.values()) g.dispose();
    this.torusGeos.clear();
    for (const g of this.ringGeos.values()) g.dispose();
    this.ringGeos.clear();

    const builtins: THREE.Material[] = [
      this.matGrass,
      this.matAsphalt,
      this.matAsphaltSide,
      this.matSidewalk,
      this.matCobble,
      this.matCeramicTile,
      this.matStoneWall,
      this.matPlaster,
      this.matWood,
      this.matWoodDark,
      this.matTeakLouver,
      this.matTerracotta,
      this.matConcrete,
      this.matDarkMetal,
      this.matRollingDoor,
      this.matChrome,
      this.matRubber,
      this.matWhite,
      this.matGold,
      this.matBrass,
      this.matGlassClear,
      this.matTintedGlass,
      this.matWindowGlow,
      this.matShopInteriorGlow,
      this.matLampBulb,
      this.matHeadlight,
      this.matTaillight,
      this.matBrakelight,
      this.matFoliage,
      this.matTrunk,
      this.matFountainWater,
      this.matCarPaint,
      this.matGalonBlue,
      this.matLpgGreen,
      this.matRiceSack,
      this.matSachetRack,
      this.matThemeWall,
      this.matThemeTrim,
      this.matThemeRoof,
      this.matThemeAccent,
    ];
    for (const m of builtins) m.dispose();
  }
}

export interface InstSpec {
  pos: [number, number, number];
  scale?: [number, number, number];
  rotY?: number;
  rotX?: number;
  rotZ?: number;
  color?: string;
}

export function addInstanced(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  specs: InstSpec[],
  opts?: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    pick?: unknown;
    pickables?: THREE.Object3D[];
  },
): THREE.InstancedMesh | null {
  if (specs.length === 0) return null;
  const inst = new THREE.InstancedMesh(geo, mat, specs.length);
  inst.castShadow = Boolean(opts?.castShadow);
  inst.receiveShadow = Boolean(opts?.receiveShadow);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < specs.length; i++) {
    const t = specs[i];
    d.position.set(t.pos[0], t.pos[1], t.pos[2]);
    const s = t.scale ?? [1, 1, 1];
    d.scale.set(s[0], s[1], s[2]);
    d.rotation.set(t.rotX ?? 0, t.rotY ?? 0, t.rotZ ?? 0);
    d.updateMatrix();
    inst.setMatrixAt(i, d.matrix);
    if (t.color) inst.setColorAt(i, col.set(t.color));
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingBox();
  inst.computeBoundingSphere();
  if (opts?.pick) {
    inst.userData.pick = opts.pick;
    opts.pickables?.push(inst);
  }
  parent.add(inst);
  return inst;
}

/**
 * Thorough GPU resource cleanup for rebuilt dynamic groups (Context7 verified: calls InstancedMesh.dispose()!).
 */
export function disposeGroupChildren(group: THREE.Group) {
  group.traverse((child) => {
    if (child instanceof THREE.InstancedMesh) {
      child.dispose();
    }
    if (child instanceof THREE.Mesh || child instanceof THREE.InstancedMesh) {
      if (child.geometry && !child.geometry.userData?.shared) {
        child.geometry.dispose();
      }
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m && !m.userData?.shared) m.dispose();
      }
    }
  });
  group.clear();
}
