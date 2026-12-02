import * as THREE from 'three';

/**
 * Single Source of Truth for Map 2: Alun-Alun Situbondo (-7.70595, 114.0057083).
 *
 * Calibrated directly from 6 REA Google Maps captures (2D 18z + North/Full/South/West/East Satellite).
 * Local XZ grid aligns the Alun-Alun rectangle cleanly to cardinal X/Z (+14 deg from True North)
 * at proportional 1:1.6 scale so all 22 buildings (B01-B22), 8 roads (R01-R08), Bundaran, and
 * Saluran Irigasi Bantongan (W01) maintain realistic proportions with zero overlap/clipping.
 *
 * Coordinate Overview:
 * - Center of Alun-Alun Situbondo : (0, 0, 0)
 * - North Arterial (R01 Jl. Achmad Yani / Jl. Pantura) : z = -52, width = 10.5m (4 lanes LHT + median)
 * - NE Roundabout (R02 Bundaran Alun-Alun Situbondo)   : (48, -52), outer R = 9.2m, island R = 4.4m
 * - West Border (R03 Jl. KH. Wahid Hasyim)             : x = -46, width = 6.8m (z in [-52, +50])
 * - East Border (R04 Jl. A. Jakfar)                    : x = +46, width = 7.2m (Bundaran to +50, then angles SE)
 * - South Border (R05 Jl. Kartini)                     : z = +50, width = 7.0m (fronting Gazebo & Pendopo)
 * - North Branch (R06 Jl. Sucipto)                     : x = +48, z <= -60, width = 6.6m
 * - East Frontage (R07 Jl. Hasanudin)                  : x >= +56, z = -43, width = 5.0m
 * - SE Branch (R08 Jl. Cendrawasih)                    : x = +50, z >= +54, width = 6.0m
 * - West Canal (W01 Saluran Irigasi Bantongan)         : x = -76, water width = 6.5m, N-S with 2 bridges
 */
export const SITUBONDO_SPATIAL = {
  // Playable city bounds (used for Context7 dynamic DirectionalLight shadow frustum fitting!)
  boundsMin: new THREE.Vector3(-110, -2, -98),
  boundsMax: new THREE.Vector3(106, 22, 102),

  // Road & sidewalk elevations
  groundY: 0.0,
  roadY: 0.08,
  sidewalkY: 0.16,
  canalWaterY: -0.55,
  canalBedY: -1.15,

  // R01 Jl. Achmad Yani / Jl. Pantura (4-lane divided LHT arterial)
  panturaZ: -52,
  panturaWidth: 10.5,
  panturaWestLaneZ: -49.2, // Eastbound -> +X on South side? Wait: Indonesian LHT!
  // Indonesian Left-Hand Traffic (Lajur Kiri):
  // - Eastbound (-> +X) drives on the NORTH half (driver's left): z = -54.7
  // - Westbound (<- -X) drives on the SOUTH half (driver's left): z = -49.3
  panturaEastboundZ: -54.7,
  panturaWestboundZ: -49.3,

  // R02 Bundaran Alun-Alun Situbondo
  bundaranX: 48,
  bundaranZ: -52,
  bundaranOuterR: 9.4,
  bundaranIslandR: 4.3,
  bundaranRingRoadR: 6.9,

  // R03 Jl. KH. Wahid Hasyim (West flank of Alun-Alun)
  wahidHasyimX: -46,
  wahidHasyimWidth: 6.8,
  // LHT: Southbound (-> +Z) drives on EAST side (-44.3), Northbound (-> -Z) on WEST side (-47.7)
  wahidSouthboundX: -44.3,
  wahidNorthboundX: -47.7,

  // R04 Jl. A. Jakfar (East flank of Alun-Alun)
  jakfarX: 46,
  jakfarWidth: 7.2,
  // LHT: Southbound (-> +Z) drives on EAST side (+47.8), Northbound (-> -Z) on WEST side (+44.2)
  jakfarSouthboundX: 47.8,
  jakfarNorthboundX: 44.2,

  // R05 Jl. Kartini (South flank of Alun-Alun)
  kartiniZ: 50,
  kartiniWidth: 7.0,
  // LHT: Eastbound (-> +X) drives on NORTH side (+48.3), Westbound (<- -X) on SOUTH side (+51.7)
  kartiniEastboundZ: 48.3,
  kartiniWestboundZ: 51.7,

  // R06 Jl. Sucipto (North of Bundaran)
  suciptoX: 48,
  suciptoWidth: 6.6,

  // R07 Jl. Hasanudin (Frontage south of Pantura east of Bundaran)
  hasanudinZ: -42.5,
  hasanudinWidth: 4.8,

  // R08 Jl. Cendrawasih (South of SE intersection)
  cendrawasihX: 50,
  cendrawasihWidth: 6.0,

  // W01 Saluran Irigasi Bantongan (West canal)
  canalX: -76,
  canalWaterWidth: 6.4,
  canalTotalWidth: 8.4,

  // Alun-Alun interior park bounds (safely inset from surrounding sidewalks)
  parkMinX: -40.5,
  parkMaxX: 40.5,
  parkMinZ: -44.5,
  parkMaxZ: 44.5,
} as const;

export const SITUBONDO_CAMERA_PRESETS: Record<
  'overview' | 'north' | 'west' | 'south' | 'east' | 'bundaran' | 'masjid' | 'pendopo' | 'rutan' | 'stasiun',
  { target: [number, number, number]; pos: [number, number, number] }
> = {
  overview: { target: [0, 2, 0], pos: [68, 56, 86] },
  north: { target: [4, 2, -52], pos: [6, 32, -8] },
  west: { target: [-58, 4, 4], pos: [-14, 26, 26] },
  south: { target: [0, 3, 62], pos: [34, 28, 104] },
  east: { target: [64, 3, -6], pos: [16, 28, 22] },
  bundaran: { target: [48, 2, -52], pos: [20, 22, -22] },
  masjid: { target: [-61, 6, 8], pos: [-26, 18, 24] },
  pendopo: { target: [0, 4, 73], pos: [26, 20, 40] },
  rutan: { target: [68, 3, -4], pos: [32, 24, 18] },
  stasiun: { target: [70, 2.5, -32], pos: [52, 15, -49] },
};
