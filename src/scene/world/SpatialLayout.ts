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
  // Roadway & Left-Hand Indonesian Traffic (Lajur Kiri!)
  roadCenterZ: 10.0,
  roadMinZ: 7.25,
  roadMaxZ: 12.75,
  roadSurfaceY: 0.08,

  // Eastbound travels -> +X on the NORTH half (driver's LEFT side in Indonesia!)
  eastboundCarZ: 9.05,
  eastboundMotorZ: 8.25,
  eastboundStopX: -4.25,

  // Westbound travels <- -X on the SOUTH half (driver's LEFT side in Indonesia!)
  westboundCarZ: 10.95,
  westboundMotorZ: 11.82,
  westboundStopX: 4.25,

  // Crosswalk & APILL Poles (wider clear aperture so arms NEVER block Gerobak/Ruko!)
  crosswalkHalfX: 2.1,
  apillNorthPoleX: 3.55,
  apillNorthPoleZ: 7.06,
  apillSouthPoleX: -3.55,
  apillSouthPoleZ: 12.94,

  // Obstacle-Free Sidewalks
  sidewalkSurfaceY: 0.16,
  northSidewalkZ: 6.12,
  northCurbWaitZ: 6.66,
  southSidewalkZ: 14.1,
  southCurbWaitZ: 13.34,

  // Dedicated Curbside Bays (100% separated from sidewalk pedestrians & planters!)
  ojolBayX: -6.8,
  ojolBayZ: 7.62,
  grosirBayX: 7.6,
  grosirBayZ: 7.62,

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
  if (z >= 7.35 && z <= 12.65) {
    return SPATIAL.roadSurfaceY;
  }
  if (z > 7.05 && z < 7.35) {
    const t = (z - 7.05) / 0.3;
    return THREE.MathUtils.lerp(SPATIAL.sidewalkSurfaceY, SPATIAL.roadSurfaceY, t);
  }
  if (z > 12.65 && z < 12.95) {
    const t = (12.95 - z) / 0.3;
    return THREE.MathUtils.lerp(SPATIAL.sidewalkSurfaceY, SPATIAL.roadSurfaceY, t);
  }

  // North & South Sidewalks
  if (z >= 5.15 && z <= 7.05 && Math.abs(x) <= 23.0) {
    return SPATIAL.sidewalkSurfaceY;
  }
  if (z >= 12.95 && z <= 15.45) {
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
