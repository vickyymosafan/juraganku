import * as THREE from 'three';

/**
 * Procedural PBR Texture & Material Factory for Juragan Kawasan 3D.
 * Produces cached CanvasTextures (albedo + subtle bump maps) and shared MeshStandardMaterials
 * for warm stylized Indonesian diorama craft with zero runtime leaks.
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

  public readonly nightEmissiveMaterials: THREE.MeshStandardMaterial[] = [];

  public readonly matGrass: THREE.MeshStandardMaterial;
  public readonly matAsphalt: THREE.MeshStandardMaterial;
  public readonly matSidewalk: THREE.MeshStandardMaterial;
  public readonly matCobble: THREE.MeshStandardMaterial;
  public readonly matCeramicTile: THREE.MeshStandardMaterial;
  public readonly matStoneWall: THREE.MeshStandardMaterial;
  public readonly matWood: THREE.MeshStandardMaterial;
  public readonly matWoodDark: THREE.MeshStandardMaterial;
  public readonly matTeakLouver: THREE.MeshStandardMaterial;
  public readonly matTerracotta: THREE.MeshStandardMaterial;
  public readonly matConcrete: THREE.MeshStandardMaterial;
  public readonly matDarkMetal: THREE.MeshStandardMaterial;
  public readonly matChrome: THREE.MeshStandardMaterial;
  public readonly matRubber: THREE.MeshStandardMaterial;
  public readonly matWhite: THREE.MeshStandardMaterial;
  public readonly matGold: THREE.MeshStandardMaterial;
  public readonly matBrass: THREE.MeshStandardMaterial;
  public readonly matGlassClear: THREE.MeshStandardMaterial;
  public readonly matTintedGlass: THREE.MeshStandardMaterial;
  public readonly matWindowGlow: THREE.MeshStandardMaterial;
  public readonly matLampBulb: THREE.MeshStandardMaterial;
  public readonly matHeadlight: THREE.MeshStandardMaterial;
  public readonly matTaillight: THREE.MeshStandardMaterial;

  // Theme-reactive materials mutated in place when decor theme changes
  public readonly matThemeWall: THREE.MeshStandardMaterial;
  public readonly matThemeTrim: THREE.MeshStandardMaterial;
  public readonly matThemeRoof: THREE.MeshStandardMaterial;
  public readonly matThemeAccent: THREE.MeshStandardMaterial;

  constructor() {
    const grassTex = this.createGrassTexture();
    const asphaltTex = this.createAsphaltTexture();
    const cobbleTex = this.createCobblestoneTexture();
    const ceramicTex = this.createCeramicTileTexture();
    const woodTex = this.createWoodPlankTexture();
    const roofTileTex = this.createTerracottaTileTexture();
    const stoneTex = this.createRiverStoneTexture();

    this.matGrass = this.registerShared(
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 }),
    );
    this.matAsphalt = this.registerShared(
      new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.88, metalness: 0.04 }),
    );
    this.matSidewalk = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#E3DAC9', roughness: 0.85, metalness: 0.02 }),
    );
    this.matCobble = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: cobbleTex,
        bumpMap: cobbleTex,
        bumpScale: 0.06,
        roughness: 0.84,
        metalness: 0.03,
      }),
    );
    this.matCeramicTile = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: ceramicTex,
        bumpMap: ceramicTex,
        bumpScale: 0.03,
        roughness: 0.48,
        metalness: 0.05,
      }),
    );
    this.matStoneWall = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: stoneTex,
        bumpMap: stoneTex,
        bumpScale: 0.1,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    this.matWood = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        bumpMap: woodTex,
        bumpScale: 0.05,
        roughness: 0.74,
        metalness: 0.04,
      }),
    );
    this.matWoodDark = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        color: '#7C4F32',
        roughness: 0.76,
        metalness: 0.04,
      }),
    );
    this.matTeakLouver = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        color: '#A56336',
        roughness: 0.64,
        metalness: 0.06,
      }),
    );
    this.matTerracotta = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: roofTileTex,
        bumpMap: roofTileTex,
        bumpScale: 0.09,
        roughness: 0.7,
        metalness: 0.05,
      }),
    );
    this.matConcrete = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#CFC8BC', roughness: 0.86, metalness: 0.02 }),
    );
    this.matDarkMetal = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#2B3340', roughness: 0.42, metalness: 0.62 }),
    );
    this.matChrome = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.18, metalness: 0.88 }),
    );
    this.matRubber = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#1B1F26', roughness: 0.92, metalness: 0.04 }),
    );
    this.matWhite = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#FBF7EE', roughness: 0.75, metalness: 0.03 }),
    );
    this.matGold = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#E9B434', roughness: 0.3, metalness: 0.68 }),
    );
    this.matBrass = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#C98E2C', roughness: 0.34, metalness: 0.72 }),
    );
    this.matGlassClear = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#CBEBF7',
        roughness: 0.12,
        metalness: 0.22,
        transparent: true,
        opacity: 0.46,
      }),
    );
    this.matTintedGlass = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#5B9BB4',
        roughness: 0.1,
        metalness: 0.38,
        transparent: true,
        opacity: 0.68,
      }),
    );
    this.matWindowGlow = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FFE9B0',
        emissive: new THREE.Color('#FFB84D'),
        emissiveIntensity: 0.22,
        roughness: 0.3,
        metalness: 0.08,
      }),
    );
    this.matLampBulb = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FFF6D6',
        emissive: new THREE.Color('#FFCC5C'),
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.0,
      }),
    );
    this.matHeadlight = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#FFFDF0',
        emissive: new THREE.Color('#FFE999'),
        emissiveIntensity: 0.75,
        roughness: 0.15,
        metalness: 0.1,
      }),
    );
    this.matTaillight = this.registerShared(
      new THREE.MeshStandardMaterial({
        color: '#F87171',
        emissive: new THREE.Color('#DC2626'),
        emissiveIntensity: 0.7,
        roughness: 0.22,
        metalness: 0.1,
      }),
    );
    this.nightEmissiveMaterials.push(this.matWindowGlow, this.matLampBulb);

    this.matThemeWall = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#F5EAD6', roughness: 0.82, metalness: 0.02 }),
    );
    this.matThemeTrim = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#1F5C4A', roughness: 0.65, metalness: 0.06 }),
    );
    this.matThemeRoof = this.registerShared(
      new THREE.MeshStandardMaterial({
        map: roofTileTex,
        color: '#D86743',
        roughness: 0.7,
        metalness: 0.05,
      }),
    );
    this.matThemeAccent = this.registerShared(
      new THREE.MeshStandardMaterial({ color: '#E39D2E', roughness: 0.5, metalness: 0.18 }),
    );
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
          roughness: 0.42,
          metalness: 0.08,
          ...(extra?.emissive
            ? { emissive: new THREE.Color(extra.emissive), emissiveIntensity: extra.emissiveIntensity ?? 0.35 }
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
          roughness: 0.5,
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
    repeat?: [number, number],
  ): THREE.CanvasTexture {
    const existing = this.textures.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    draw(ctx, width, height);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
    }
    tex.needsUpdate = true;
    this.textures.set(key, tex);
    return tex;
  }

  private createGrassTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'grass_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#75B05A';
        ctx.fillRect(0, 0, w, h);
        // Subtle sunlit mowing bands
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.fillRect(0, 0, w, h / 2);
        for (let i = 0; i < 320; i++) {
          const x = (i * 71) % w;
          const y = (i * 113) % h;
          ctx.fillStyle = i % 3 === 0 ? '#659C4D' : i % 3 === 1 ? '#87C06A' : '#96CC78';
          ctx.fillRect(x, y, 5, 5);
        }
      },
      [20, 20],
    );
  }

  private createAsphaltTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'asphalt_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#3B424D';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 600; i++) {
          const x = (i * 73) % w;
          const y = (i * 137) % h;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.09)';
          ctx.fillRect(x, y, 3, 3);
        }
        // Double dashed warm yellow road median
        ctx.fillStyle = '#F5CF5E';
        ctx.fillRect(14, h / 2 - 5, 86, 10);
        ctx.fillRect(142, h / 2 - 5, 86, 10);
        // Crisp white edge lines
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(0, 10, w, 5);
        ctx.fillRect(0, h - 15, w, 5);
      },
      [16, 1],
    );
  }

  private createCobblestoneTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'cobble_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#D7C6AA';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 4;
        const rw = w / cols;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (rw / 2);
          for (let c = -1; c <= cols; c++) {
            const shade = ((r * 7 + c * 13) & 3) * 7;
            ctx.fillStyle = `rgb(${232 - shade}, ${217 - shade}, ${192 - shade})`;
            ctx.beginPath();
            ctx.roundRect(c * rw + offset + 3, r * rh + 3, rw - 6, rh - 6, 4);
            ctx.fill();
          }
        }
      },
      [5, 4],
    );
  }

  private createCeramicTileTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'ceramic_tile_v1',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#C9BBA3';
        ctx.fillRect(0, 0, w, h);
        const cells = 4;
        const cw = w / cells;
        const ch = h / cells;
        for (let r = 0; r < cells; r++) {
          for (let c = 0; c < cells; c++) {
            const checker = (r + c) % 2 === 0;
            ctx.fillStyle = checker ? '#EFE6D5' : '#E5D8C1';
            ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, 3);
          }
        }
      },
      [6, 4],
    );
  }

  private createWoodPlankTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'wood_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#A66B42';
        ctx.fillRect(0, 0, w, h);
        const planks = 6;
        const ph = h / planks;
        for (let i = 0; i < planks; i++) {
          const y = i * ph;
          const delta = (i % 3) * 8 - 8;
          ctx.fillStyle = `rgb(${168 + delta}, ${108 + delta}, ${66 + delta})`;
          ctx.fillRect(0, y + 2, w, ph - 3);
          ctx.fillStyle = 'rgba(42,22,10,0.22)';
          ctx.fillRect(0, y, w, 2);
          for (let g = 0; g < 18; g++) {
            ctx.fillStyle = 'rgba(65,34,14,0.08)';
            ctx.fillRect(0, y + 4 + ((g * 7) % Math.max(8, ph - 6)), w, 2);
          }
        }
      },
      [2, 2],
    );
  }

  private createTerracottaTileTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'terracotta_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#B84B2A';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 8;
        const tw = w / cols;
        const th = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const ox = (r % 2) * (tw * 0.5);
            const shade = ((r * 5 + c * 11) % 3) * 9;
            ctx.fillStyle = `rgb(${205 - shade}, ${92 - shade}, ${54 - shade})`;
            ctx.beginPath();
            ctx.roundRect(((c * tw + ox) % w) + 2, r * th + 2, tw - 4, th - 4, 6);
            ctx.fill();
          }
        }
      },
      [3, 3],
    );
  }

  private createRiverStoneTexture(): THREE.CanvasTexture {
    return this.makeCanvas(
      'stone_v2',
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#8F8A80';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 6; c++) {
            const shade = ((r * 13 + c * 7) % 5) * 8;
            ctx.fillStyle = `rgb(${155 - shade}, ${150 - shade}, ${142 - shade})`;
            ctx.beginPath();
            ctx.roundRect(c * 42 + ((r % 2) * 18) - 8, r * 42 + 4, 36, 34, 8);
            ctx.fill();
          }
        }
      },
      [14, 1],
    );
  }

  private createStripedAwningTexture(colorA: string, colorB: string): THREE.CanvasTexture {
    return this.makeCanvas(`awning_v2:${colorA}:${colorB}`, 256, 128, (ctx, w, h) => {
      const stripes = 8;
      const sw = w / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
        ctx.fillRect(i * sw, 0, sw + 1, h);
      }
      // Subtle woven fabric horizontal shadow + scallop bottom hem
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, h - 18, w, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, 0, w, 16);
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

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, 0, w, h * 0.42);

      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 16;
      ctx.strokeRect(12, 12, w - 24, h - 24);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColor;
      const mainFontSize = title.length > 18 ? 46 : title.length > 14 ? 54 : 62;
      ctx.font = `800 ${mainFontSize}px "Fredoka", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(title.toUpperCase(), w / 2, subtitle ? h * 0.4 : h * 0.52, w - 56);

      if (subtitle) {
        ctx.fillStyle = borderColor;
        ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(subtitle, w / 2, h * 0.74, w - 56);
      }
    });
  }

  private createForSaleSignTexture(plotName: string, priceText: string, lockedText?: string): THREE.CanvasTexture {
    return this.makeCanvas(`forsale_v2:${plotName}:${priceText}:${lockedText ?? ''}`, 512, 256, (ctx, w, h) => {
      ctx.fillStyle = lockedText ? '#E5B454' : '#FFD43B';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#2B2418';
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      ctx.fillStyle = lockedText ? '#5C4726' : '#C83E3B';
      ctx.fillRect(18, 18, w - 36, 72);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 42px "Fredoka", sans-serif';
      ctx.fillText(lockedText ? `🔒 ${lockedText}` : 'DIJUAL KAVLING', w / 2, 55, w - 50);

      ctx.fillStyle = '#1E1A14';
      ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(plotName, w / 2, 134, w - 48);

      ctx.fillStyle = '#154734';
      ctx.font = '800 44px "JetBrains Mono", monospace';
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

    const builtins = [
      this.matGrass,
      this.matAsphalt,
      this.matSidewalk,
      this.matCobble,
      this.matCeramicTile,
      this.matStoneWall,
      this.matWood,
      this.matWoodDark,
      this.matTeakLouver,
      this.matTerracotta,
      this.matConcrete,
      this.matDarkMetal,
      this.matChrome,
      this.matRubber,
      this.matWhite,
      this.matGold,
      this.matBrass,
      this.matGlassClear,
      this.matTintedGlass,
      this.matWindowGlow,
      this.matLampBulb,
      this.matHeadlight,
      this.matTaillight,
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

export function disposeGroupChildren(group: THREE.Group) {
  group.traverse((child) => {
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
