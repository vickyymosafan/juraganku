import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { GraphicsQuality } from '../../game/types';

/**
 * Stage 4 Photorealistic Post-Processing Pipeline (Context7 Three.js r174 verified).
 * Pass Chain Order:
 *   RenderPass -> GTAOPass (OUTPUT.Default, ultra only) -> UnrealBloomPass (high threshold)
 *   -> SMAAPass (linear buffer BEFORE OutputPass!) -> OutputPass (ACESFilmic + SRGBColorSpace)
 *
 * Adaptive Graphics Quality:
 * - 'low'      : bypasses EffectComposer (direct renderer.render) for low-end mobile devices
 * - 'balanced' : RenderPass + UnrealBloomPass + SMAAPass + OutputPass (crisp 60 FPS!)
 * - 'ultra'    : Full GTAOPass contact shadows + UnrealBloomPass + SMAAPass + OutputPass
 */
export class PostProcessingPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.Camera;

  private composer: EffectComposer;
  private renderTarget: THREE.WebGLRenderTarget;
  private renderPass: RenderPass;
  private gtaoPass: GTAOPass;
  private bloomPass: UnrealBloomPass;
  private smaaPass: SMAAPass;
  private outputPass: OutputPass;

  private quality: GraphicsQuality = 'balanced';
  private enabled = true;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const w = Math.max(1, renderer.domElement.clientWidth || window.innerWidth);
    const h = Math.max(1, renderer.domElement.clientHeight || window.innerHeight);

    // HalfFloat HDR render target preserves >1.0 emissive luminance for crisp selective UnrealBloom
    this.renderTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(w, h);

    // 1. Base PBR Scene Render Pass
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. Subtle Architectural Corner Grounding (GTAO — enabled on 'ultra' only!)
    this.gtaoPass = new GTAOPass(scene, camera, w, h);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.56;
    this.gtaoPass.setSceneClipBox(new THREE.Box3(new THREE.Vector3(-48, -2, -38), new THREE.Vector3(48, 22, 46)));
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.42,
      distanceExponent: 1.4,
      thickness: 0.95,
      scale: 0.85,
      samples: 12,
      screenSpaceRadius: false,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 8,
    });
    this.gtaoPass.enabled = false;
    this.composer.addPass(this.gtaoPass);

    // 3. Selective Subtle HDR Bloom (threshold 0.94 so ONLY emissive lamps/neon/headlights glow!)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.34, 0.94);
    this.composer.addPass(this.bloomPass);

    // 4. SMAA Anti-Aliasing (MUST execute BEFORE OutputPass per Context7 Three.js pipeline!)
    this.smaaPass = new SMAAPass(w, h);
    this.composer.addPass(this.smaaPass);

    // 5. Final ACESFilmic Tone Mapping + SRGB Output Pass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public setQuality(q: GraphicsQuality) {
    this.quality = q;
    if (q === 'low') {
      this.enabled = false;
      this.gtaoPass.enabled = false;
      this.bloomPass.enabled = false;
      this.smaaPass.enabled = false;
    } else if (q === 'balanced') {
      this.enabled = true;
      this.gtaoPass.enabled = false;
      this.bloomPass.enabled = true;
      this.smaaPass.enabled = true;
    } else {
      this.enabled = true;
      this.gtaoPass.enabled = true;
      this.bloomPass.enabled = true;
      this.smaaPass.enabled = true;
    }
  }

  public setBloomAtmosphere(nightFactor: number, sunsetFactor: number) {
    if (this.quality === 'low') return;
    this.bloomPass.strength = 0.16 + sunsetFactor * 0.1 + nightFactor * 0.22;
    this.bloomPass.threshold = 0.96 - nightFactor * 0.14;
  }

  public setSize(width: number, height: number, pixelRatio: number) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  public render() {
    if (!this.enabled) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.composer.render();
  }

  public dispose() {
    this.gtaoPass.dispose();
    this.bloomPass.dispose();
    this.smaaPass.dispose();
    this.outputPass.dispose();
    this.renderPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
