import * as THREE from 'three';

/**
 * Single Source of Truth for Distrik Kalibaru Spatial Coordinates, Elevations,
 * Authentic Indonesian Left-Hand Traffic (Lajur Kiri), and Zero-Clipping Zones.
 *
 * Z-Axis North (-Z) -> South (+Z):
 * - Permukiman Utara & Skyline : z <= -25.0
 * - Main Lot / Kampus / Taman  : z in [-24.0, +3.55]
 * - Courtyard Plaza & Queues   : z in [+3.60, +5.15] (y = 0.16)
 * - North Sidewalk (CLEAR!)    : z in [+5.25, +7.15] (y = 0.16, pedestrians at z = 6.15)
 * - Jl. Kalibaru Raya (2-Lane) : z in [+7.25, +12.75] (y = 0.08, Indonesian Lajur Kiri!)
 *   - Ojol Drop-Off Bay (West) : x = -6.8, z = 7.62 (painted curb bay, 100% off sidewalk)
 *   - Grosir Loading Bay (East): x = +7.4, z = 7.62 (for Live 3D supplier drama)
 *   - Eastbound (-> +X, Left)  : Car z = 9.05, Motor z = 8.22, Stop Line x = -4.25
 *   - Westbound (<- -X, Left)  : Car z = 10.95, Motor z = 11.88, Stop Line x = +4.25
 * - South Sidewalk & Promenade : z in [+12.85, +15.55] (y = 0.16, pedestrians at z = 14.1)
 * - Sungai Kalibaru            : z in [+15.75, +26.25] (water y = -0.18)
 * - Jl. Tepi Sungai Selatan    : z in [+26.6, +30.4] (y = 0.08)
 * - Permukiman Selatan         : z >= +31.5
 */
export const SPATIAL = {
  // Roadway & Left-Hand Indonesian Traffic (5 Non-Overlapping Z Corridors!)
  roadCenterZ: 10.6,
  roadMinZ: 7.0,
  roadMaxZ: 14.2,
  roadDividerZ: 10.95,
  roadSurfaceY: 0.08,

  // Eastbound travels -> +X on the NORTH half (driver's LEFT side in Indonesia!)
  eastboundMotorZ: 8.48,
  eastboundCarZ: 10.02,
  eastboundStopX: -4.25,

  // Westbound travels <- -X on the SOUTH half (driver's LEFT side in Indonesia!)
  westboundCarZ: 11.9,
  westboundMotorZ: 13.45,
  westboundStopX: 4.25,

  // Crosswalk & APILL Poles (wider clear aperture so arms NEVER block Gerobak/Ruko!)
  crosswalkHalfX: 2.1,
  apillNorthPoleX: 3.55,
  apillNorthPoleZ: 6.92,
  apillSouthPoleX: -3.55,
  apillSouthPoleZ: 14.3,

  // Obstacle-Free Sidewalks
  sidewalkSurfaceY: 0.16,
  northSidewalkZ: 5.95,
  northCurbWaitZ: 6.55,
  southSidewalkZ: 15.05,
  southCurbWaitZ: 14.52,

  // Dedicated Curbside Bays (100% separated from sidewalk pedestrians & moving lanes!)
  ojolBayX: -7.6,
  ojolBayZ: 7.42,
  grosirBayX: 7.8,
  grosirBayZ: 7.72,

  // Standard ergonomic seat surface height above standing floor for `sit_chill` rig
  seatTopOffsetY: 0.42,
  tableTopOffsetY: 0.72,

  // Cross Streets (Continuous Through-Roads — zero dead ends!)
  westRoadX: -24.5,
  eastRoadX: 24.5,
  southRiverRoadZ: 28.4,

  // Main Lot & Plaza
  rukoZ: -2.2,
  rukoWidth: 14.4,
  rukoDepth: 6.8,
  verandaSurfaceY: 0.58,
  plazaSurfaceY: 0.16,

  // Drama Stage Zone (Right in front of main shop, clear of sidewalk & queue!)
  dramaStageX: -3.4,
  dramaStageZ: 4.55,
  dramaSecondaryX: -1.9,
  dramaSecondaryZ: 4.65,
} as const;

export interface CircleZone {
  x: number;
  z: number;
  radius: number;
  label: string;
}

/**
 * Static solid obstacles on/near the sidewalks & plaza so dynamic walkers
 * steer cleanly around them and NEVER clip into poles, trees, or planters.
 */
export const STATIC_OBSTACLES: CircleZone[] = [
  { x: SPATIAL.apillNorthPoleX, z: SPATIAL.apillNorthPoleZ, radius: 0.55, label: 'apill_ne' },
  { x: SPATIAL.apillSouthPoleX, z: SPATIAL.apillSouthPoleZ, radius: 0.55, label: 'apill_sw' },
  { x: -8.6, z: 4.65, radius: 0.72, label: 'planter_left' },
  { x: 8.6, z: 4.65, radius: 0.72, label: 'planter_right' },
];

/**
 * Unified surface elevation lookup for grounding characters, props, and vehicles
 * precisely on asphalt, sidewalks, ramps, plazas, or ruko verandas.
 */
export function getSurfaceHeight(x: number, z: number, propertyStage = 0): number {
  // Smooth curb ramp transitions entering/leaving Jl. Kalibaru Raya
  if (z >= 7.1 && z <= 14.1) {
    return SPATIAL.roadSurfaceY;
  }
  if (z > 6.85 && z < 7.1) {
    const t = (z - 6.85) / 0.25;
    return THREE.MathUtils.lerp(SPATIAL.sidewalkSurfaceY, SPATIAL.roadSurfaceY, t);
  }
  if (z > 14.1 && z < 14.35) {
    const t = (14.35 - z) / 0.25;
    return THREE.MathUtils.lerp(SPATIAL.sidewalkSurfaceY, SPATIAL.roadSurfaceY, t);
  }

  // North & South Sidewalks
  if (z >= 5.15 && z <= 6.85 && Math.abs(x) <= 23.0) {
    return SPATIAL.sidewalkSurfaceY;
  }
  if (z >= 14.35 && z <= 15.65) {
    return SPATIAL.sidewalkSurfaceY;
  }

  // South Riverbank Road
  if (z >= 26.7 && z <= 30.1) {
    return SPATIAL.roadSurfaceY;
  }

  // Cross Streets
  if (z < 7.25 && (Math.abs(x - SPATIAL.westRoadX) < 2.3 || Math.abs(x - SPATIAL.eastRoadX) < 2.3)) {
    return SPATIAL.roadSurfaceY;
  }

  // Main Property Veranda & Plaza
  if (propertyStage >= 2) {
    if (Math.abs(x) <= 7.6 && z >= -5.8 && z <= 3.05) {
      return SPATIAL.verandaSurfaceY;
    }
    if (Math.abs(x) <= 9.2 && z >= -7.1 && z <= 5.25) {
      return SPATIAL.plazaSurfaceY;
    }
  } else if (propertyStage === 1) {
    if (Math.abs(x) <= 6.2 && z >= -4.2 && z <= 4.4) {
      return 0.16;
    }
  } else {
    if (Math.abs(x) <= 4.9 && z >= -3.2 && z <= 4.6) {
      return 0.11;
    }
  }

  return 0.0;
}

/**
 * Computes a gentle steering push vector to keep pedestrians clear of static poles & planters.
 */
export function computeObstacleAvoidance(
  x: number,
  z: number,
  personalRadius = 0.38,
  out = new THREE.Vector2(),
): THREE.Vector2 {
  out.set(0, 0);
  for (const obs of STATIC_OBSTACLES) {
    const dx = x - obs.x;
    const dz = z - obs.z;
    const minDist = obs.radius + personalRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 1e-5) {
      const dist = Math.sqrt(distSq);
      const strength = (minDist - dist) / minDist;
      out.x += (dx / dist) * strength;
      out.y += (dz / dist) * strength;
    }
  }
  return out;
}

/**
 * Computes an exact zero-clipping seated character anchor given the standing floor elevation.
 * Pairs with `sit_chill` (`hipY = 0.85`, `bodyRootY = -0.34`, seat top at `floorY + 0.42m`).
 */
export function makeSeatAnchor(
  floorY: number,
  x: number,
  z: number,
  rotY: number,
): { pos: THREE.Vector3; rotY: number } {
  return { pos: new THREE.Vector3(x, floorY, z), rotY };
}
