import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export type ChapterCameraFocus = 'gerobak' | 'warung' | 'ruko' | 'menara' | 'kavling' | 'distrik';

export class CameraDirector {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private focusTarget: THREE.Vector3 | null = null;
  private focusCamPos: THREE.Vector3 | null = null;

  // Floating 3D Waypoint Beacon guiding player attention to active mission object
  public readonly waypointGroup = new THREE.Group();
  private waypointArrow: THREE.Mesh;
  private waypointRing: THREE.Mesh;
  private waypointBaseY = 4.2;

  constructor(canvas: HTMLCanvasElement, scene: THREE.Scene) {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    const initialFov = aspect < 0.72 ? 52 : aspect < 1.0 ? 45 : 40;
    this.camera = new THREE.PerspectiveCamera(initialFov, aspect, 0.5, 240);
    // Start intimate & crystal-clear on Pak Harjo's Gerobak & queue!
    this.camera.position.set(10.5, 9.8, 15.2);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.screenSpacePanning = false;
    this.controls.rotateSpeed = 0.72;
    this.controls.panSpeed = 0.85;
    this.controls.zoomSpeed = 0.95;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 60;
    this.controls.minPolarAngle = 0.32;
    this.controls.maxPolarAngle = Math.PI / 2.26;
    this.controls.target.set(0, 1.5, 1.2);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.focusTarget = null;
      this.focusCamPos = null;
    });

    // 3D Mission Waypoint Beacon (Inverted Glowing Cone + Pulsing Halo)
    this.waypointGroup.name = 'mission_waypoint_3d';
    const arrowMat = new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    this.waypointArrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.95, 6), arrowMat);
    this.waypointArrow.rotation.x = Math.PI;
    this.waypointRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.82, 20),
      new THREE.MeshBasicMaterial({ color: '#FDE047', side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
    );
    this.waypointRing.rotation.x = -Math.PI / 2;
    this.waypointRing.position.y = -0.65;
    this.waypointGroup.add(this.waypointArrow, this.waypointRing);
    this.waypointGroup.visible = false;
    scene.add(this.waypointGroup);
  }

  public glideTo(target: THREE.Vector3, camPos: THREE.Vector3) {
    this.focusTarget = target.clone();
    this.focusCamPos = camPos.clone();
  }

  public snapTo(target: THREE.Vector3, camPos: THREE.Vector3) {
    this.focusTarget = null;
    this.focusCamPos = null;
    this.camera.position.copy(camPos);
    this.controls.target.copy(target);
    this.controls.update();
  }

  public focusChapter(focus: ChapterCameraFocus) {
    switch (focus) {
      case 'gerobak':
        this.glideTo(new THREE.Vector3(0, 1.4, 1.4), new THREE.Vector3(9.8, 9.0, 14.5));
        break;
      case 'warung':
        this.glideTo(new THREE.Vector3(0, 1.8, 0.8), new THREE.Vector3(12.5, 11.5, 17.5));
        break;
      case 'ruko':
        this.glideTo(new THREE.Vector3(0, 2.4, 0.8), new THREE.Vector3(17.5, 16.0, 24.0));
        break;
      case 'menara':
        this.glideTo(new THREE.Vector3(0, 5.2, -1.0), new THREE.Vector3(21.0, 18.5, 28.5));
        break;
      case 'kavling':
        this.glideTo(new THREE.Vector3(0, 1.8, 3.0), new THREE.Vector3(26.0, 24.5, 34.0));
        break;
      case 'distrik':
        this.glideTo(new THREE.Vector3(0, 2.2, 2.0), new THREE.Vector3(30.0, 26.5, 38.0));
        break;
    }
  }

  public resetForStage(stage: number) {
    if (stage === 0) this.focusChapter('gerobak');
    else if (stage === 1) this.focusChapter('warung');
    else if (stage <= 3) this.focusChapter('ruko');
    else this.focusChapter('menara');
  }

  public setPreset(preset: 'isometric' | 'front' | 'top' | 'side') {
    this.focusTarget = null;
    this.focusCamPos = null;
    if (preset === 'isometric') {
      this.camera.position.set(17.5, 16.2, 24.2);
      this.controls.target.set(0, 2.2, 1.0);
    } else if (preset === 'front') {
      this.camera.position.set(0, 10.2, 26.5);
      this.controls.target.set(0, 2.4, -1.0);
    } else if (preset === 'top') {
      this.camera.position.set(0, 44, 10);
      this.controls.target.set(0, 0, 0);
    } else if (preset === 'side') {
      this.camera.position.set(-28, 14, 14);
      this.controls.target.set(0, 2.2, -2);
    }
    this.controls.update();
  }

  public setWaypoint(pos: THREE.Vector3 | null) {
    if (!pos) {
      this.waypointGroup.visible = false;
      return;
    }
    this.waypointGroup.visible = true;
    this.waypointBaseY = pos.y;
    this.waypointGroup.position.set(pos.x, pos.y, pos.z);
  }

  public update(dt: number, elapsed: number) {
    if (this.focusTarget && this.focusCamPos) {
      const lerpAmt = 1 - Math.exp(-5.2 * dt);
      this.controls.target.lerp(this.focusTarget, lerpAmt);
      this.camera.position.lerp(this.focusCamPos, lerpAmt);
      if (
        this.controls.target.distanceTo(this.focusTarget) < 0.08 &&
        this.camera.position.distanceTo(this.focusCamPos) < 0.12
      ) {
        this.focusTarget = null;
        this.focusCamPos = null;
      }
    }

    this.controls.target.x = Math.max(-30, Math.min(30, this.controls.target.x));
    this.controls.target.z = Math.max(-25, Math.min(26, this.controls.target.z));
    this.controls.target.y = Math.max(0.5, Math.min(11, this.controls.target.y));
    this.controls.update();

    if (this.waypointGroup.visible) {
      this.waypointGroup.position.y = this.waypointBaseY + Math.sin(elapsed * 4.8) * 0.35;
      this.waypointArrow.rotation.y = elapsed * 2.5;
      const s = 1 + Math.sin(elapsed * 5.2) * 0.18;
      this.waypointRing.scale.set(s, s, 1);
    }
  }

  public handleResize(w: number, h: number) {
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.72 ? 52 : aspect < 1.0 ? 45 : 40;
    this.camera.updateProjectionMatrix();
  }

  public dispose() {
    this.controls.dispose();
  }
}
