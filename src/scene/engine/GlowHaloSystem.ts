import * as THREE from 'three';

export interface GlowHaloEntry {
  x: number;
  y: number;
  z: number;
  color: string | number;
  size: number;
  nightOnly?: boolean;
}

/**
 * Single-draw-call additive soft radial glow sprites (`THREE.Points`) replacing
 * full-screen 11-pass `UnrealBloomPass` on default Low/Balanced profiles while
 * keeping warm streetlamps, Taman bollards, and Ruko neons glowing vividly.
 */
export class GlowHaloSystem {
  public readonly points: THREE.Points;

  private readonly entries: GlowHaloEntry[] = [];
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.ShaderMaterial;
  private geometry: THREE.BufferGeometry;
  private dirty = false;

  constructor() {
    this.texture = GlowHaloSystem.createRadialGlowTexture();
    this.geometry = new THREE.BufferGeometry();

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.texture },
        uNightAlpha: { value: 0.25 },
        uPixelRatio: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec3 aColor;
        attribute float aNightOnly;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uNightAlpha;
        uniform float uPixelRatio;

        void main() {
          vColor = aColor;
          vAlpha = mix(0.65, uNightAlpha, aNightOnly);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (180.0 / max(1.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * vAlpha;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vColor * tex.rgb, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'glow_halo_points';
    this.points.frustumCulled = false;
    this.points.matrixAutoUpdate = false;
    this.points.updateMatrix();
  }

  private static createRadialGlowTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.28, 'rgba(255, 245, 220, 0.55)');
      grad.addColorStop(0.65, 'rgba(255, 230, 180, 0.14)');
      grad.addColorStop(1.0, 'rgba(255, 220, 160, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public add(entry: GlowHaloEntry) {
    this.entries.push(entry);
    this.dirty = true;
  }

  public addMany(entries: GlowHaloEntry[]) {
    for (const e of entries) this.entries.push(e);
    this.dirty = true;
  }

  public clear() {
    this.entries.length = 0;
    this.dirty = true;
  }

  public rebuildIfNeeded() {
    if (!this.dirty) return;
    this.dirty = false;

    const count = this.entries.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const nightOnly = new Float32Array(count);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const e = this.entries[i];
      positions[i * 3] = e.x;
      positions[i * 3 + 1] = e.y;
      positions[i * 3 + 2] = e.z;
      tmpColor.set(e.color);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
      sizes[i] = e.size;
      nightOnly[i] = e.nightOnly === false ? 0.0 : 1.0;
    }

    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    nextGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    nextGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    nextGeo.setAttribute('aNightOnly', new THREE.BufferAttribute(nightOnly, 1));

    this.geometry.dispose();
    this.geometry = nextGeo;
    this.points.geometry = nextGeo;
  }

  public setLighting(nightFactor: number, pixelRatio: number, isBlackout = false) {
    this.rebuildIfNeeded();
    if (isBlackout) {
      this.material.uniforms.uNightAlpha.value = 0.04;
    } else {
      // Softly visible in daylight (0.12), warm bright at night (0.95)
      this.material.uniforms.uNightAlpha.value = 0.12 + nightFactor * 0.85;
    }
    this.material.uniforms.uPixelRatio.value = Math.min(2.0, pixelRatio);
  }

  public dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
    this.points.parent?.remove(this.points);
  }
}
