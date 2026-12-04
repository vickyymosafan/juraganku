import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { WeatherType } from '../../game/types';

export interface AtmosphereState {
  sunsetFactor: number;
  nightFactor: number;
  wetness: number;
  sunDir: THREE.Vector3;
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
  sunColor: THREE.Color;
  emissiveBoost: number;
}

/**
 * Dynamic Procedural HDRI & Tropical Golden Realism Lighting Rig.
 * Follows Three.js Context7 best practices:
 * - Uses Three.js Sky scattering shader inside a dedicated envScene + warm ground bounce
 * - Re-bakes into a SINGLE REUSABLE PMREMGenerator WebGLRenderTarget (zero shader recompiles!)
 * - Dynamically tunes DirectionalLight shadow frustum & Tropical Golden Hour color temperature
 * - Supports optional power-outage dimming for the Live 3D `pln_padam` Drama Warga!
 */
export class ProceduralHDRI {
  private pmremGenerator: THREE.PMREMGenerator;
  private envScene: THREE.Scene;
  private envSky: Sky;
  private envGroundMesh: THREE.Mesh;
  private envSunLight: THREE.DirectionalLight;
  private envBounceMat: THREE.MeshBasicMaterial;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private lastBakeBucket = -1;
  private lastBakeSunElevation = -999;
  private readonly whiteColor = new THREE.Color('#FFFFFF');

  // Tropical Golden Realism Palette (GTA VI Vice / Nusantara Tropics)
  private readonly zenithDay = new THREE.Color('#2B7EC9');
  private readonly horizonDay = new THREE.Color('#C9EAFA');
  private readonly zenithGolden = new THREE.Color('#473B75');
  private readonly horizonGolden = new THREE.Color('#FF9650');
  private readonly zenithNight = new THREE.Color('#091329');
  private readonly horizonNight = new THREE.Color('#1B2F54');
  private readonly zenithRain = new THREE.Color('#5A7385');
  private readonly horizonRain = new THREE.Color('#9AB0BE');

  private readonly sunDay = new THREE.Color('#FFF5DC');
  private readonly sunGolden = new THREE.Color('#FF9240');
  private readonly sunNight = new THREE.Color('#7CA8F0');
  private readonly groundDay = new THREE.Color('#6F8C60');
  private readonly groundGolden = new THREE.Color('#805B45');
  private readonly groundNight = new THREE.Color('#141E2B');

  public readonly state: AtmosphereState = {
    sunsetFactor: 0,
    nightFactor: 0,
    wetness: 0.14,
    sunDir: new THREE.Vector3(0.5, 0.7, 0.4).normalize(),
    zenithColor: new THREE.Color('#2B7EC9'),
    horizonColor: new THREE.Color('#C9EAFA'),
    sunColor: new THREE.Color('#FFF5DC'),
    emissiveBoost: 0.15,
  };

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(100);
    this.envScene.add(this.envSky);

    // Warm tropical ground hemisphere inside envScene so upward-facing glass/metal reflects warm ground & sky
    this.envBounceMat = new THREE.MeshBasicMaterial({ color: '#6F8C60', side: THREE.BackSide });
    this.envGroundMesh = new THREE.Mesh(
      new THREE.SphereGeometry(90, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      this.envBounceMat,
    );
    this.envScene.add(this.envGroundMesh);

    this.envSunLight = new THREE.DirectionalLight('#FFF5DC', 1.0);
    this.envScene.add(this.envSunLight);
  }

  public update(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    hour: number,
    weather: WeatherType,
    isPowerOutage = false,
  ): AtmosphereState {
    let sunsetFactor = 0;
    let nightFactor = 0;
    if (hour >= 15.8 && hour < 19.0) {
      sunsetFactor = Math.min(1, (hour - 15.8) / 2.6);
    } else if (hour >= 19.0) {
      sunsetFactor = Math.max(0, 1 - (hour - 19.0) / 1.3);
      nightFactor = Math.min(1, (hour - 18.6) / 1.8);
    } else if (hour < 8.0) {
      sunsetFactor = Math.max(0, (8.0 - hour) / 1.5) * 0.52;
    }

    const st = this.state;
    st.sunsetFactor = sunsetFactor;
    st.nightFactor = nightFactor;
    st.wetness =
      weather === 'rain' ? 0.92 : Math.min(0.45, 0.12 + sunsetFactor * 0.14 + nightFactor * 0.22);

    // 1. Atmospheric Sky & Horizon Colors
    st.horizonColor.copy(weather === 'rain' ? this.horizonRain : this.horizonDay);
    st.zenithColor.copy(weather === 'rain' ? this.zenithRain : this.zenithDay);

    if (sunsetFactor > 0) {
      st.horizonColor.lerp(this.horizonGolden, sunsetFactor * 0.88);
      st.zenithColor.lerp(this.zenithGolden, sunsetFactor * 0.82);
    }
    if (nightFactor > 0) {
      st.horizonColor.lerp(this.horizonNight, nightFactor * 0.94);
      st.zenithColor.lerp(this.zenithNight, nightFactor * 0.95);
    }

    if (scene.background instanceof THREE.Color) {
      scene.background.copy(st.horizonColor);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(st.horizonColor);
      // Crisp horizon blend that hides distant map edges naturally without washing out foreground
      scene.fog.density =
        weather === 'rain'
          ? 0.0092
          : 0.0054 + sunsetFactor * 0.0014 + nightFactor * 0.0012;
    }

    // 2. Cinematic Sun Arc & Transmittance Color
    const tDay = Math.max(0, Math.min(1, (hour - 6.2) / 13.8));
    const elevationDeg = Math.max(6, Math.sin(tDay * Math.PI) * 58);
    const azimuthDeg = -55 + tDay * 115;
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    st.sunDir.setFromSphericalCoords(1, phi, theta).normalize();

    sunLight.position.copy(st.sunDir).multiplyScalar(48);
    // Keep slight south-front offset so storefronts & faces are always attractively key-lit
    sunLight.position.z = Math.max(14, sunLight.position.z);

    st.sunColor.copy(this.sunDay);
    if (sunsetFactor > 0) st.sunColor.lerp(this.sunGolden, sunsetFactor * 0.88);
    if (nightFactor > 0) st.sunColor.lerp(this.sunNight, nightFactor * 0.92);
    sunLight.color.copy(st.sunColor);

    const outageMult = isPowerOutage ? 0.52 : 1.0;
    const baseSunIntensity =
      weather === 'rain' ? 1.25 : 2.35 - sunsetFactor * 0.35 - nightFactor * 1.65;
    sunLight.intensity = Math.max(0.45, baseSunIntensity);

    hemiLight.color.copy(st.horizonColor).lerp(this.whiteColor, 0.35);
    hemiLight.groundColor
      .copy(this.groundDay)
      .lerp(this.groundGolden, sunsetFactor * 0.7)
      .lerp(this.groundNight, nightFactor * 0.85);
    hemiLight.intensity = (0.85 - nightFactor * 0.42) * outageMult;

    // 3. Emissive boost for shop interiors, neon signs, street lamps & car headlights
    st.emissiveBoost = 0.14 + sunsetFactor * 0.65 + nightFactor * 1.45;

    // 4. Re-bake Procedural HDRI Environment Map only when sky changes noticeably (reusing RenderTarget!)
    const weatherCode = weather === 'rain' ? 2 : weather === 'cloudy' ? 1 : weather === 'hot' ? 3 : 0;
    const bucketId = weatherCode * 100 + Math.round(sunsetFactor * 4) * 10 + Math.round(nightFactor * 4);
    const elevDelta = Math.abs(elevationDeg - this.lastBakeSunElevation);
    if (!this.envRenderTarget || bucketId !== this.lastBakeBucket || elevDelta >= 7.5) {
      this.lastBakeBucket = bucketId;
      this.lastBakeSunElevation = elevationDeg;
      this.bakeEnvironment(scene, st, weather);
    }

    // Scale IBL intensity smoothly with day/night cycle
    scene.environmentIntensity =
      (weather === 'rain' ? 0.72 : 0.92 - nightFactor * 0.48 + sunsetFactor * 0.15) * outageMult;

    return st;
  }

  private bakeEnvironment(scene: THREE.Scene, st: AtmosphereState, weather: WeatherType) {
    const uniforms = this.envSky.material.uniforms;
    uniforms['turbidity'].value = weather === 'rain' ? 10.0 : 3.2 + st.sunsetFactor * 4.8;
    uniforms['rayleigh'].value = weather === 'rain' ? 0.8 : 1.8 - st.nightFactor * 1.55 + st.sunsetFactor * 1.1;
    uniforms['mieCoefficient'].value = 0.005 + st.sunsetFactor * 0.014;
    uniforms['mieDirectionalG'].value = 0.82;
    (uniforms['sunPosition'].value as THREE.Vector3).copy(st.sunDir);

    this.envBounceMat.color
      .copy(this.groundDay)
      .lerp(this.groundGolden, st.sunsetFactor * 0.7)
      .lerp(this.groundNight, st.nightFactor * 0.9);

    // Context7 Three.js best practice: reuse the existing PMREM render target so texture identity stays constant!
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
    }
    this.envRenderTarget = this.pmremGenerator.fromScene(this.envScene, 0.04, 0.1, 200);
    scene.environment = this.envRenderTarget.texture;
  }

  public dispose() {
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    this.envGroundMesh.geometry.dispose();
    this.envBounceMat.dispose();
    this.envSky.geometry.dispose();
    this.envSky.material.dispose();
    this.pmremGenerator.dispose();
  }
}
