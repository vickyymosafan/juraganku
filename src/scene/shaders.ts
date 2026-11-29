import * as THREE from 'three';

export interface RiverWaterHandles {
  material: THREE.ShaderMaterial;
  update: (elapsed: number, sunDir: THREE.Vector3, skyColor: THREE.Color, sunColor: THREE.Color) => void;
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
 * Stylized GLSL River Water Shader for Sungai Kalibaru:
 * animated multi-wave currents, shoreline foam near both embankments,
 * fresnel sky reflection, and warm sunlight sparkle.
 */
export function createRiverWaterMaterial(): RiverWaterHandles {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
    uWaterDeep: { value: new THREE.Color('#1B7491') },
    uWaterShallow: { value: new THREE.Color('#47C2D8') },
    uFoamColor: { value: new THREE.Color('#F2FBFF') },
    uSkyColor: { value: new THREE.Color('#8ED6F5') },
    uSunColor: { value: new THREE.Color('#FFF7E0') },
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
        float w1 = sin(pos.x * 0.48 + uTime * 2.1 + pos.y * 0.75) * 0.055;
        float w2 = cos(pos.x * 0.85 - uTime * 1.45 - pos.y * 1.1) * 0.035;
        pos.z += (w1 + w2);
        vWave = w1 + w2;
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

      void main() {
        // Distance to north/south river embankments
        float edgeDist = min(vUv.y, 1.0 - vUv.y);
        float shoreMask = 1.0 - smoothstep(0.0, 0.24, edgeDist);

        // Flowing caustic bands
        vec2 flowUv1 = vec2(vWorldPos.x * 0.24 - uTime * 0.52, vWorldPos.z * 0.42);
        vec2 flowUv2 = vec2(vWorldPos.x * 0.41 - uTime * 0.82, vWorldPos.z * 0.65 + 3.1);
        float n1 = noise(flowUv1);
        float n2 = noise(flowUv2);
        float caustic = smoothstep(0.58, 0.86, n1 * 0.55 + n2 * 0.45);

        vec3 baseCol = mix(uWaterDeep, uWaterShallow, clamp(shoreMask * 0.72 + vWave * 2.5 + 0.35, 0.0, 1.0));
        baseCol += vec3(0.11, 0.16, 0.18) * caustic;

        // Animated shoreline foam near embankments
        float foamNoise = noise(vec2(vWorldPos.x * 0.7 - uTime * 0.9, vWorldPos.z * 1.2));
        float foam = smoothstep(0.09, 0.015, edgeDist + (foamNoise - 0.5) * 0.055);
        baseCol = mix(baseCol, uFoamColor, foam * 0.82);

        // Stylized fresnel + sun sparkle
        vec3 N = normalize(vec3(
          (n1 - 0.5) * 0.24,
          1.0,
          (n2 - 0.5) * 0.24
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        baseCol = mix(baseCol, uSkyColor, fresnel * 0.42);

        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0);
        baseCol += uSunColor * spec * 0.65;

        gl_FragColor = vec4(baseCol, 1.0);
      }
    `,
  });

  return {
    material,
    update: (elapsed, sunDir, skyColor, sunColor) => {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uSunColor.value.copy(sunColor);
    },
  };
}

/**
 * Atmospheric Sky Dome with smooth day / golden-hour / starry-night gradient.
 */
export function createSkyDome(): SkyDomeHandles {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uZenithColor: { value: new THREE.Color('#4BA8E0') },
    uHorizonColor: { value: new THREE.Color('#D5F1FA') },
    uSunColor: { value: new THREE.Color('#FFF3C4') },
    uStarOpacity: { value: 0 },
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
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.62));

        // Warm sun halo & disc
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 14.0) * 0.38;
        col += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * 0.95;

        // Subtle twinkling night stars above horizon
        if (uStarOpacity > 0.01 && h > 0.08) {
          vec3 grid = floor(dir * 120.0);
          float s = hash31(grid);
          if (s > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + s * 90.0);
            col += vec3(0.95, 0.97, 1.0) * uStarOpacity * twinkle * smoothstep(0.08, 0.32, h);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(145, 24, 16);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'sky_dome';
  mesh.frustumCulled = false;

  return {
    mesh,
    material,
    update: (elapsed, sunDir, zenith, horizon, sunColor, starOpacity) => {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uZenithColor.value.copy(zenith);
      uniforms.uHorizonColor.value.copy(horizon);
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uStarOpacity.value = starOpacity;
    },
  };
}

/**
 * GPU-driven soft rising steam particles for hot culinary stalls (gorengan, kopi, bakso).
 */
export function createSteamEmitter(maxParticles = 48): SteamParticleHandles {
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
        p.y += life * 1.9;
        p.x += sin(uTime * 2.1 + aSeed * 18.0) * 0.16 * life;
        p.z += cos(uTime * 1.7 + aSeed * 14.0) * 0.14 * life;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((16.0 + life * 24.0) * (18.0 / max(1.0, -mvPos.z)), 4.0, 36.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float soft = smoothstep(0.5, 0.08, d);
        float fade = sin(vLife * 3.14159) * 0.36;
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
          o.x + (((i * 37) % 10) - 5) * 0.04,
          o.y,
          o.z + (((i * 53) % 10) - 5) * 0.04,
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
export function createRainSystem(count = 420): RainSystemHandles {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 86;
    positions[i * 3 + 1] = Math.random() * 28;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 64;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: '#D7EEFA',
    size: 0.24,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'weather_rain';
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
        let x = attr.getX(i) - dt * 2.5;
        if (y < 0.1) {
          y = 24 + Math.random() * 6;
          x = (Math.random() - 0.5) * 86;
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
