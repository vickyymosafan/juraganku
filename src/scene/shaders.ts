import * as THREE from 'three';

export interface RiverWaterHandles {
  material: THREE.ShaderMaterial;
  update: (
    elapsed: number,
    sunDir: THREE.Vector3,
    skyColor: THREE.Color,
    sunColor: THREE.Color,
    nightFactor?: number,
  ) => void;
}

export interface SkyDomeHandles {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (
    elapsed: number,
    sunDir: THREE.Vector3,
    zenith: THREE.Color,
    horizon: THREE.Color,
    sunColor: THREE.Color,
    starOpacity: number,
    cloudCover?: number,
  ) => void;
}

export interface SteamParticleHandles {
  points: THREE.Points;
  setOrigins: (origins: THREE.Vector3[]) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export interface RainSystemHandles {
  points: THREE.Points;
  update: (dt: number, active: boolean) => void;
  dispose: () => void;
}

/**
 * Photorealistic Tropical River Water Shader for Sungai Kalibaru:
 * multi-octave capillary ripple normals, depth-based emerald-teal water absorption,
 * Schlick Fresnel sky/golden-hour reflection, animated shoreline foam, warm lamp reflections at night,
 * and sparkling specular sun highlights.
 */
export function createRiverWaterMaterial(): RiverWaterHandles {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
    uWaterDeep: { value: new THREE.Color('#0E4A5C') },
    uWaterShallow: { value: new THREE.Color('#2A8FA3') },
    uFoamColor: { value: new THREE.Color('#EEF8FC') },
    uSkyColor: { value: new THREE.Color('#9EDBF7') },
    uSunColor: { value: new THREE.Color('#FFF6DC') },
    uNightFactor: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float w1 = sin(pos.x * 0.42 + uTime * 1.9 + pos.y * 0.65) * 0.042;
        float w2 = cos(pos.x * 0.78 - uTime * 1.35 - pos.y * 0.95) * 0.024;
        float w3 = sin(pos.x * 1.55 + uTime * 2.8 - pos.y * 1.4) * 0.011;
        pos.z += (w1 + w2 + w3);
        vWave = w1 + w2 + w3;
        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uWaterDeep;
      uniform vec3 uWaterShallow;
      uniform vec3 uFoamColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform float uNightFactor;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float edgeDist = min(vUv.y, 1.0 - vUv.y);
        float shoreMask = 1.0 - smoothstep(0.0, 0.28, edgeDist);

        // Dual-layer flowing capillary ripples for realistic water surface normal
        vec2 uvA = vec2(vWorldPos.x * 0.34 - uTime * 0.45, vWorldPos.z * 0.58 + uTime * 0.08);
        vec2 uvB = vec2(vWorldPos.x * 0.62 - uTime * 0.72, vWorldPos.z * 0.92 - uTime * 0.14);
        float h0 = fbm(uvA) * 0.6 + fbm(uvB) * 0.4;
        float hx = fbm(uvA + vec2(0.08, 0.0)) * 0.6 + fbm(uvB + vec2(0.08, 0.0)) * 0.4;
        float hz = fbm(uvA + vec2(0.0, 0.08)) * 0.6 + fbm(uvB + vec2(0.0, 0.08)) * 0.4;

        vec3 N = normalize(vec3((h0 - hx) * 2.8, 1.0, (h0 - hz) * 2.8));
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Deep river absorption + shallow emerald-teal shoreline tint
        vec3 deep = mix(uWaterDeep, vec3(0.03, 0.09, 0.16), uNightFactor * 0.78);
        vec3 shallow = mix(uWaterShallow, vec3(0.08, 0.19, 0.28), uNightFactor * 0.75);
        vec3 baseCol = mix(deep, shallow, clamp(shoreMask * 0.68 + vWave * 2.4 + 0.26, 0.0, 1.0));

        // Subtle underwater caustic shimmer in shallow edges
        float caustic = smoothstep(0.56, 0.82, h0) * (1.0 - uNightFactor * 0.75);
        baseCol += vec3(0.08, 0.14, 0.16) * caustic * (0.4 + shoreMask * 0.6);

        // Schlick Fresnel sky & environment reflection
        float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        baseCol = mix(baseCol, uSkyColor * (1.05 - uNightFactor * 0.25), clamp(fresnel * 0.72, 0.0, 0.85));

        // Crisp sparkling sun/moon specular highlight
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        float specSharp = pow(max(dot(N, H), 0.0), 110.0) * 1.15;
        float specBroad = pow(max(dot(N, H), 0.0), 18.0) * 0.22;
        baseCol += uSunColor * (specSharp + specBroad);

        // Warm riverside streetlight shimmer reflections at dusk & night
        if (uNightFactor > 0.05) {
          float lampBand = pow(0.5 + 0.5 * cos(vWorldPos.x * 0.42), 6.0);
          float shimmer = smoothstep(0.45, 0.82, h0) * lampBand * smoothstep(0.55, 0.05, edgeDist);
          baseCol += vec3(1.0, 0.72, 0.32) * shimmer * uNightFactor * 0.52;
        }

        // Crisp animated bank foam along stone walls
        float foamNoise = noise(vec2(vWorldPos.x * 0.85 - uTime * 0.85, vWorldPos.z * 1.4));
        float foam = smoothstep(0.075, 0.012, edgeDist + (foamNoise - 0.5) * 0.048);
        baseCol = mix(baseCol, uFoamColor * (1.0 - uNightFactor * 0.5), foam * 0.75);

        gl_FragColor = vec4(baseCol, 1.0);
      }
    `,
  });

  return {
    material,
    update: (elapsed, sunDir, skyColor, sunColor, nightFactor = 0) => {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uNightFactor.value = nightFactor;
    },
  };
}

/**
 * Tropical Golden Realism Sky Dome with Procedural Volumetric High-Altitude Clouds
 * (replaces opaque clay-blob clouds so top-down cameras are NEVER obstructed!)
 * plus smooth sun scattering, golden-hour horizon bloom, and subtle twinkling night stars.
 */
export function createSkyDome(): SkyDomeHandles {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uZenithColor: { value: new THREE.Color('#2B7EC9') },
    uHorizonColor: { value: new THREE.Color('#C9EAFA') },
    uSunColor: { value: new THREE.Color('#FFF5DC') },
    uStarOpacity: { value: 0 },
    uCloudCover: { value: 0.44 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform float uStarOpacity;
      uniform float uCloudCover;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbmCloud(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = p * 2.05 + vec2(3.1, 1.7);
          a *= 0.48;
        }
        return v;
      }

      float hash31(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Rich atmospheric sky gradient with horizon glow band
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.56));
        float horizonBand = pow(1.0 - h, 5.0) * (1.0 - uStarOpacity * 0.7);
        col += uSunColor * horizonBand * 0.14;

        // Warm Mie sun halo & crisp solar disc
        vec3 sunD = normalize(uSunDir);
        float sunAmt = max(dot(dir, sunD), 0.0);
        col += uSunColor * pow(sunAmt, 10.0) * 0.32;
        col += uSunColor * smoothstep(0.9968, 0.9993, sunAmt) * 1.05;

        // High-altitude soft tropical cumulus clouds projected onto sky dome
        if (h > 0.04) {
          vec2 cloudUv = dir.xz / (h + 0.24) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
          float c = fbmCloud(cloudUv);
          float cloudMask = smoothstep(1.0 - uCloudCover, 1.0 - uCloudCover + 0.32, c);
          cloudMask *= smoothstep(0.04, 0.22, h);

          // Silver-lining & golden-hour cloud underlighting
          vec3 cloudLit = mix(vec3(0.98, 0.98, 1.0), uSunColor * 1.12, 0.38 + pow(sunAmt, 4.0) * 0.45);
          vec3 cloudShadow = mix(uHorizonColor * 0.86, uZenithColor * 0.65, 0.45);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.35, 0.85, c));
          cloudCol *= (1.0 - uStarOpacity * 0.72);
          col = mix(col, cloudCol, cloudMask * 0.72);
        }

        // Subtle twinkling night stars
        if (uStarOpacity > 0.02 && h > 0.1) {
          vec3 grid = floor(dir * 130.0);
          float s = hash31(grid);
          if (s > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + s * 90.0);
            col += vec3(0.95, 0.97, 1.0) * uStarOpacity * twinkle * smoothstep(0.1, 0.34, h);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(210, 28, 18);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'sky_dome';
  mesh.frustumCulled = false;

  return {
    mesh,
    material,
    update: (elapsed, sunDir, zenith, horizon, sunColor, starOpacity, cloudCover = 0.44) => {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uZenithColor.value.copy(zenith);
      uniforms.uHorizonColor.value.copy(horizon);
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uStarOpacity.value = starOpacity;
      uniforms.uCloudCover.value = cloudCover;
    },
  };
}

/**
 * GPU-driven soft rising steam particles for hot culinary stalls (gorengan, kopi, bakso).
 */
export function createSteamEmitter(maxParticles = 64): SteamParticleHandles {
  const positions = new Float32Array(maxParticles * 3);
  const seeds = new Float32Array(maxParticles);

  for (let i = 0; i < maxParticles; i++) {
    positions[i * 3] = 0;
    positions[i * 3 + 1] = -100;
    positions[i * 3 + 2] = 0;
    seeds[i] = i / maxParticles;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const uniforms = {
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aSeed;
      varying float vLife;

      void main() {
        float life = fract(uTime * 0.42 + aSeed);
        vLife = life;
        vec3 p = position;
        p.y += life * 1.85;
        p.x += sin(uTime * 2.1 + aSeed * 18.0) * 0.14 * life;
        p.z += cos(uTime * 1.7 + aSeed * 14.0) * 0.12 * life;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((15.0 + life * 22.0) * (18.0 / max(1.0, -mvPos.z)), 4.0, 34.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float soft = smoothstep(0.5, 0.08, d);
        float fade = sin(vLife * 3.14159) * 0.34;
        if (soft * fade < 0.01) discard;
        gl_FragColor = vec4(1.0, 0.99, 0.96, soft * fade);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'culinary_steam';
  points.frustumCulled = false;

  const setOrigins = (origins: THREE.Vector3[]) => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    if (origins.length === 0) {
      for (let i = 0; i < maxParticles; i++) {
        attr.setXYZ(i, 0, -100, 0);
      }
    } else {
      for (let i = 0; i < maxParticles; i++) {
        const o = origins[i % origins.length];
        attr.setXYZ(
          i,
          o.x + (((i * 37) % 10) - 5) * 0.035,
          o.y,
          o.z + (((i * 53) % 10) - 5) * 0.035,
        );
      }
    }
    attr.needsUpdate = true;
  };

  return {
    points,
    setOrigins,
    update: (elapsed) => {
      uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Lightweight 3D tropical rain streaks shown when weather === 'rain'.
 */
export function createRainSystem(count = 460): RainSystemHandles {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 92;
    positions[i * 3 + 1] = Math.random() * 28;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 70;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: '#D9EFFC',
    size: 0.22,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'tropical_rain';
  points.visible = false;
  points.frustumCulled = false;

  return {
    points,
    update: (dt, active) => {
      points.visible = active;
      if (!active) return;
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        let y = attr.getY(i) - dt * 24;
        let x = attr.getX(i) - dt * 3.5;
        if (y < 0.2) {
          y = 26 + Math.random() * 4;
          x = (Math.random() - 0.5) * 92;
        }
        attr.setXY(i, x, y);
      }
      attr.needsUpdate = true;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
