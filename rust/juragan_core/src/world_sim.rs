//! High-frequency 60 FPS deterministic 3D world simulation & linear-memory matrix
//! generator for pedestrians, LHT Indonesian traffic vehicles, APILL Pelican
//! crosswalk state machine, and pooled golden coin particles.
//!
//! Runs natively inside Rust WASM with zero JS garbage collection and exports
//! column-major Three.js `Matrix4` (`[f32; 16]`) buffers directly into WASM linear memory.

use core::f32::consts::{PI, TAU};

pub const PED_COUNT: usize = 12;
pub const PED_HALF_COUNT: usize = PED_COUNT / 2;
pub const PED_LIMB_COUNT: usize = PED_COUNT * 2;
pub const VEHICLE_COUNT: usize = 6;
pub const VEHICLE_STRIDE: usize = 9;
pub const VEHICLE_BOX_STRIDE: usize = 6;
pub const COIN_COUNT: usize = 80;
pub const TRAFFIC_LEN: usize = 14;

const ROAD_SURFACE_Y: f32 = 0.08;
const SIDEWALK_SURFACE_Y: f32 = 0.16;
const EASTBOUND_MOTOR_Z: f32 = 8.48;
const EASTBOUND_CAR_Z: f32 = 10.02;
const EASTBOUND_STOP_X: f32 = -4.25;
const WESTBOUND_CAR_Z: f32 = 11.90;
const WESTBOUND_MOTOR_Z: f32 = 13.45;
const WESTBOUND_STOP_X: f32 = 4.25;
const NORTH_SIDEWALK_Z: f32 = 5.95;
const NORTH_CURB_WAIT_Z: f32 = 6.55;
const SOUTH_SIDEWALK_Z: f32 = 15.05;
const SOUTH_CURB_WAIT_Z: f32 = 14.52;
const ROAD_HALF_LEN: f32 = 48.0;
const ROAD_TOTAL_LEN: f32 = ROAD_HALF_LEN * 2.0;
const CROSSWALK_SLOTS_X: [f32; 4] = [-1.45, -0.5, 0.5, 1.45];
const SIDEWALK_CANDIDATES_X: [f32; 8] = [-19.5, -13.5, -8.0, -3.5, 4.2, 9.5, 15.0, 19.5];

/// Static obstacles mirrored from `SpatialLayout.ts`: `(x, z, radius)`
const STATIC_OBSTACLES: [(f32, f32, f32); 4] = [
    (3.55, 6.92, 0.55),
    (-3.55, 14.30, 0.55),
    (-8.6, 4.65, 0.72),
    (8.6, 4.65, 0.72),
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum TrafficPhase {
    VehiclesGreen = 0,
    VehiclesYellow = 1,
    AllRedClear = 2,
    PedGreen = 3,
    PedFlash = 4,
    PostPedRed = 5,
}

impl TrafficPhase {
    pub fn from_code(code: u8) -> Self {
        match code {
            0 => Self::VehiclesGreen,
            1 => Self::VehiclesYellow,
            2 => Self::AllRedClear,
            3 => Self::PedGreen,
            4 => Self::PedFlash,
            _ => Self::PostPedRed,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum PedSide {
    North,
    South,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum PedState {
    Sidewalk,
    ApproachingCurb,
    WaitingCurb,
    Crossing,
}

#[derive(Clone, Copy, Debug)]
struct Pedestrian {
    x: f32,
    z: f32,
    rot_y: f32,
    side: PedSide,
    state: PedState,
    target_x: f32,
    target_z: f32,
    cross_slot_x: f32,
    walk_speed: f32,
    current_speed: f32,
    walk_phase: f32,
    walk_blend: f32,
    pause_timer: f32,
    seed: f32,
}

#[derive(Clone, Copy, Debug)]
struct Vehicle {
    x: f32,
    y: f32,
    lane_z: f32,
    current_z: f32,
    dir: f32,
    max_speed: f32,
    current_speed: f32,
    half_length: f32,
    half_width: f32,
    wheel_radius: f32,
    wheel_rot: f32,
    bob_phase: f32,
    is_motor: bool,
    is_braking: bool,
}

#[derive(Clone, Copy, Debug, Default)]
struct ParkedObstacle {
    active: bool,
    x: f32,
    z: f32,
    half_length: f32,
    half_width: f32,
}

#[derive(Clone, Copy, Debug)]
struct CoinParticle {
    active: bool,
    px: f32,
    py: f32,
    pz: f32,
    vx: f32,
    vy: f32,
    vz: f32,
    age: f32,
    life: f32,
    rot_y: f32,
}

#[derive(Default, Clone, Copy)]
struct WalkPose {
    pelvis_y: f32,
    torso_twist_y: f32,
    torso_tilt_z: f32,
    torso_pitch_x: f32,
    l_hip_x: f32,
    l_knee_x: f32,
    r_hip_x: f32,
    r_knee_x: f32,
    l_shoulder_x: f32,
    l_elbow_x: f32,
    r_shoulder_x: f32,
    r_elbow_x: f32,
}

/// Column-major 4x4 matrix matching Three.js `Matrix4.elements`.
#[inline]
fn mat4_translation(tx: f32, ty: f32, tz: f32) -> [f32; 16] {
    [
        1.0, 0.0, 0.0, 0.0, //
        0.0, 1.0, 0.0, 0.0, //
        0.0, 0.0, 1.0, 0.0, //
        tx, ty, tz, 1.0,
    ]
}

/// Column-major rotation from Euler('XYZ') + translation, matching Three.js `Matrix4.compose`.
#[inline]
fn mat4_euler_xyz_translation(rx: f32, ry: f32, rz: f32, tx: f32, ty: f32, tz: f32) -> [f32; 16] {
    let (sx, cx) = rx.sin_cos();
    let (sy, cy) = ry.sin_cos();
    let (sz, cz) = rz.sin_cos();
    let ae = cy * cz;
    let af = cy * sz;
    let be = cx * cz;
    let bf = cx * sz;

    // Three.js `makeRotationFromEuler` 'XYZ' (R = Rx * Ry * Rz):
    // row 0: [ cy*cz,           -cy*sz,            sy    ]
    // row 1: [ sx*sy*cz+cx*sz,  -sx*sy*sz+cx*cz,  -sx*cy ]
    // row 2: [-cx*sy*cz+sx*sz,   cx*sy*sz+sx*cz,   cx*cy ]
    [
        ae,
        sx * sy * cz + bf,
        -sy * be + sx * sz,
        0.0,
        -af,
        -sx * sy * sz + be,
        sy * bf + sx * cz,
        0.0,
        sy,
        -sx * cy,
        cx * cy,
        0.0,
        tx,
        ty,
        tz,
        1.0,
    ]
}

/// Column-major Y rotation + translation (+ optional uniform scale).
#[inline]
fn mat4_rot_y_translation_scale(ry: f32, tx: f32, ty: f32, tz: f32, scale: f32) -> [f32; 16] {
    let (sy, cy) = ry.sin_cos();
    [
        cy * scale,
        0.0,
        -sy * scale,
        0.0,
        0.0,
        scale,
        0.0,
        0.0,
        sy * scale,
        0.0,
        cy * scale,
        0.0,
        tx,
        ty,
        tz,
        1.0,
    ]
}

#[inline]
fn mat4_mul(a: &[f32; 16], b: &[f32; 16]) -> [f32; 16] {
    let mut out = [0.0f32; 16];
    let mut col = 0;
    while col < 4 {
        let c = col * 4;
        let b0 = b[c];
        let b1 = b[c + 1];
        let b2 = b[c + 2];
        let b3 = b[c + 3];
        out[c] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[c + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[c + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[c + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
        col += 1;
    }
    out
}

#[inline]
fn write_mat4(dst: &mut [f32], slot: usize, mat: &[f32; 16]) {
    let start = slot * 16;
    dst[start..start + 16].copy_from_slice(mat);
}

#[inline]
fn lerp_angle(current: f32, target: f32, alpha: f32) -> f32 {
    let mut diff = target - current;
    while diff > PI {
        diff -= TAU;
    }
    while diff < -PI {
        diff += TAU;
    }
    current + diff * alpha
}

#[inline]
fn get_surface_height(x: f32, z: f32) -> f32 {
    if (7.10..=14.10).contains(&z) {
        return ROAD_SURFACE_Y;
    }
    if z > 6.85 && z < 7.10 {
        let t = (z - 6.85) / 0.25;
        return SIDEWALK_SURFACE_Y + (ROAD_SURFACE_Y - SIDEWALK_SURFACE_Y) * t;
    }
    if z > 14.10 && z < 14.35 {
        let t = (14.35 - z) / 0.25;
        return SIDEWALK_SURFACE_Y + (ROAD_SURFACE_Y - SIDEWALK_SURFACE_Y) * t;
    }
    if (5.15..=6.85).contains(&z) && x.abs() <= 23.0 {
        return SIDEWALK_SURFACE_Y;
    }
    if (14.35..=15.65).contains(&z) {
        return SIDEWALK_SURFACE_Y;
    }
    0.0
}

#[inline]
fn compute_walk_pose(phase: f32, blend: f32) -> WalkPose {
    let b = blend.clamp(0.0, 1.0);
    let s = phase.sin();
    let c_leg = (phase + 0.55).cos();

    WalkPose {
        pelvis_y: -(phase * 2.0).cos() * 0.014 * b,
        torso_twist_y: s * 0.052 * b,
        torso_tilt_z: s * 0.016 * b,
        torso_pitch_x: 0.03 * b,
        l_hip_x: -s * 0.34 * b,
        l_knee_x: (0.04 + c_leg.max(0.0) * 0.48) * b,
        r_hip_x: s * 0.34 * b,
        r_knee_x: (0.04 + (-c_leg).max(0.0) * 0.48) * b,
        l_shoulder_x: s * 0.24 * b,
        l_elbow_x: (-0.1 - (-s).max(0.0) * 0.21) * b,
        r_shoulder_x: -s * 0.24 * b,
        r_elbow_x: (-0.1 - s.max(0.0) * 0.21) * b,
    }
}

/// Complete high-frequency 3D simulation state and contiguous output buffers for Three.js.
pub struct WorldSim {
    rng: u32,
    pedestrians: Vec<Pedestrian>,
    vehicles: Vec<Vehicle>,
    parked_obstacles: [ParkedObstacle; 2],
    coins: Vec<CoinParticle>,
    phase: TrafficPhase,
    phase_timer: f32,
    ped_waiting_count: u32,
    crossing_count: u32,
    crosswalk_has_ped: bool,
    crosswalk_has_vehicle: bool,
    stopped_vehicles: u32,
    min_veh_gap: f32,
    pub coins_dirty: bool,

    // Contiguous Matrix4 buffers (`[f32; 16]` per instance) read directly via WASM linear memory
    pub ped_torso: Vec<f32>,
    pub ped_pelvis: Vec<f32>,
    pub ped_head: Vec<f32>,
    pub ped_hair_short: Vec<f32>,
    pub ped_hair_hijab: Vec<f32>,
    pub ped_upper_arm: Vec<f32>,
    pub ped_forearm: Vec<f32>,
    pub ped_thigh: Vec<f32>,
    pub ped_shin: Vec<f32>,
    pub ped_shoe: Vec<f32>,
    pub coins_mats: Vec<f32>,
    pub vehicles_buf: Vec<f32>,
    pub vehicle_boxes_buf: Vec<f32>,
    pub traffic_buf: Vec<f32>,
}

impl Default for WorldSim {
    fn default() -> Self {
        Self::new()
    }
}

impl WorldSim {
    pub fn new() -> Self {
        let mut sim = Self {
            rng: 0x6A09_E667,
            pedestrians: Vec::with_capacity(PED_COUNT),
            vehicles: Vec::with_capacity(VEHICLE_COUNT),
            parked_obstacles: [ParkedObstacle::default(); 2],
            coins: Vec::with_capacity(COIN_COUNT),
            phase: TrafficPhase::VehiclesGreen,
            phase_timer: 0.0,
            ped_waiting_count: 0,
            crossing_count: 0,
            crosswalk_has_ped: false,
            crosswalk_has_vehicle: false,
            stopped_vehicles: 0,
            min_veh_gap: 99.0,
            coins_dirty: true,
            ped_torso: vec![0.0; PED_COUNT * 16],
            ped_pelvis: vec![0.0; PED_COUNT * 16],
            ped_head: vec![0.0; PED_COUNT * 16],
            ped_hair_short: vec![0.0; PED_HALF_COUNT * 16],
            ped_hair_hijab: vec![0.0; PED_HALF_COUNT * 16],
            ped_upper_arm: vec![0.0; PED_LIMB_COUNT * 16],
            ped_forearm: vec![0.0; PED_LIMB_COUNT * 16],
            ped_thigh: vec![0.0; PED_LIMB_COUNT * 16],
            ped_shin: vec![0.0; PED_LIMB_COUNT * 16],
            ped_shoe: vec![0.0; PED_LIMB_COUNT * 16],
            coins_mats: vec![0.0; COIN_COUNT * 16],
            vehicles_buf: vec![0.0; VEHICLE_COUNT * VEHICLE_STRIDE],
            vehicle_boxes_buf: vec![0.0; VEHICLE_COUNT * VEHICLE_BOX_STRIDE],
            traffic_buf: vec![0.0; TRAFFIC_LEN],
        };
        sim.init_pedestrians();
        sim.init_vehicles();
        sim.init_coins();
        sim.sync_pedestrian_matrices(0.0);
        sim.sync_vehicles_buf();
        sim.sync_traffic_buf(0.0);
        sim
    }

    #[inline]
    fn rand01(&mut self) -> f32 {
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng = x;
        (x as f32) / (u32::MAX as f32)
    }

    fn pick_sidewalk_x(&mut self, current_x: f32) -> f32 {
        for _ in 0..5 {
            let idx = ((self.rand01() * SIDEWALK_CANDIDATES_X.len() as f32) as usize)
                .min(SIDEWALK_CANDIDATES_X.len() - 1);
            let pick = SIDEWALK_CANDIDATES_X[idx] + (self.rand01() - 0.5) * 2.2;
            if (pick - current_x).abs() > 4.0 {
                return pick.clamp(-20.5, 20.5);
            }
        }
        if current_x > 0.0 {
            -12.0
        } else {
            12.0
        }
    }

    fn init_pedestrians(&mut self) {
        self.pedestrians.clear();
        for i in 0..PED_COUNT {
            let side = if i % 2 == 0 {
                PedSide::North
            } else {
                PedSide::South
            };
            let slot_x = CROSSWALK_SLOTS_X[i % CROSSWALK_SLOTS_X.length_const()];
            let wants_cross_now = i == 2 || i == 5 || i == 8;
            let start_x = if wants_cross_now {
                slot_x + if i % 2 == 0 { -3.4 } else { 3.4 }
            } else {
                -18.0 + (i as f32) * 3.3
            };
            let base_z = match side {
                PedSide::North => NORTH_SIDEWALK_Z,
                PedSide::South => SOUTH_SIDEWALK_Z,
            };
            let start_z = base_z + (((i % 3) as f32) - 1.0) * 0.16;

            let target_x = if wants_cross_now {
                slot_x
            } else {
                self.pick_sidewalk_x(start_x)
            };
            let target_z = if wants_cross_now {
                match side {
                    PedSide::North => NORTH_CURB_WAIT_Z,
                    PedSide::South => SOUTH_CURB_WAIT_Z,
                }
            } else {
                base_z + (self.rand01() - 0.5) * 0.3
            };

            self.pedestrians.push(Pedestrian {
                x: start_x,
                z: start_z,
                rot_y: (target_x - start_x).atan2(target_z - start_z),
                side,
                state: if wants_cross_now {
                    PedState::ApproachingCurb
                } else {
                    PedState::Sidewalk
                },
                target_x,
                target_z,
                cross_slot_x: slot_x,
                walk_speed: 1.14 + ((i % 4) as f32) * 0.065,
                current_speed: 1.14,
                walk_phase: (i as f32) * 1.27,
                walk_blend: 1.0,
                pause_timer: 0.0,
                seed: (i as f32) * 2.13,
            });
        }
    }

    fn init_vehicles(&mut self) {
        type VehicleCfg = (f32, f32, f32, f32, f32, f32, bool, f32);
        let cfgs: [VehicleCfg; VEHICLE_COUNT] = [
            // lane_z, dir, start_x, max_speed, half_length, half_width, is_motor, wheel_radius
            (WESTBOUND_CAR_Z, -1.0, 24.5, 5.8, 1.98, 0.82, false, 0.30), // angkot
            (EASTBOUND_CAR_Z, 1.0, -24.0, 6.4, 1.86, 0.82, false, 0.30), // mpv
            (WESTBOUND_MOTOR_Z, -1.0, 11.0, 7.4, 1.02, 0.38, true, 0.29), // ojol_motor
            (EASTBOUND_CAR_Z, 1.0, -9.0, 5.9, 1.92, 0.82, false, 0.30),  // pickup
            (EASTBOUND_MOTOR_Z, 1.0, -27.5, 7.6, 0.96, 0.38, true, 0.29), // motor 1
            (WESTBOUND_MOTOR_Z, -1.0, 26.0, 7.1, 0.96, 0.38, true, 0.29), // motor 2
        ];
        self.vehicles.clear();
        for (idx, cfg) in cfgs.iter().enumerate() {
            self.vehicles.push(Vehicle {
                x: cfg.2,
                y: ROAD_SURFACE_Y,
                lane_z: cfg.0,
                current_z: cfg.0,
                dir: cfg.1,
                max_speed: cfg.3,
                current_speed: cfg.3 * 0.75,
                half_length: cfg.4,
                half_width: cfg.5,
                wheel_radius: cfg.7,
                wheel_rot: 0.0,
                bob_phase: (idx as f32) * 1.7,
                is_motor: cfg.6,
                is_braking: false,
            });
        }
    }

    pub fn set_parked_obstacle(
        &mut self,
        slot: u8,
        active: bool,
        x: f32,
        z: f32,
        half_length: f32,
        half_width: f32,
    ) {
        if let Some(obs) = self.parked_obstacles.get_mut(slot as usize) {
            obs.active = active;
            obs.x = x;
            obs.z = z;
            obs.half_length = half_length.max(0.2);
            obs.half_width = half_width.max(0.2);
        }
    }

    fn init_coins(&mut self) {
        self.coins.clear();
        let hidden = mat4_rot_y_translation_scale(0.0, 0.0, -100.0, 0.0, 0.0);
        for i in 0..COIN_COUNT {
            self.coins.push(CoinParticle {
                active: false,
                px: 0.0,
                py: -100.0,
                pz: 0.0,
                vx: 0.0,
                vy: 0.0,
                vz: 0.0,
                age: 0.0,
                life: 0.0,
                rot_y: 0.0,
            });
            write_mat4(&mut self.coins_mats, i, &hidden);
        }
        self.coins_dirty = true;
    }

    fn has_vehicle_near_crosswalk(&self, margin_x: f32) -> bool {
        self.vehicles
            .iter()
            .any(|v| v.x + v.half_length > -margin_x && v.x - v.half_length < margin_x)
    }

    pub fn force_apill_phase(&mut self, phase_code: u8) {
        self.phase = TrafficPhase::from_code(phase_code);
        self.phase_timer = 0.0;
        self.sync_traffic_buf(0.0);
    }

    /// Deterministically stages QA scenarios matching `DistrictCharacters.setupRoadQaScenario`.
    /// `mode = 0` -> `'ped_crossing'`, `mode = 1` -> `'veh_green'`.
    pub fn setup_qa_scenario(&mut self, mode: u8) {
        if mode == 0 {
            self.phase = TrafficPhase::PedGreen;
            self.phase_timer = 0.0;
            let east_x = [-7.1f32, -13.0, -5.6];
            let west_x = [7.1f32, 12.6];
            let mut ei = 0usize;
            let mut wci = 0usize;
            let mut wmi = 0usize;
            for v in &mut self.vehicles {
                if v.dir > 0.0 {
                    v.x = if v.is_motor {
                        -5.5
                    } else {
                        let x = east_x[ei % east_x.len()];
                        ei += 1;
                        x
                    };
                } else if v.is_motor {
                    v.x = if wmi == 0 { 5.6 } else { 10.4 };
                    wmi += 1;
                } else {
                    v.x = west_x[wci % west_x.len()];
                    wci += 1;
                }
                v.current_z = v.lane_z;
                v.current_speed = 0.0;
                v.is_braking = true;
            }
            let crossing_cfgs = [
                (0usize, -1.35f32, 9.6f32, true, 0.6f32),
                (1, -0.4, 11.5, true, 2.1),
                (2, 0.55, 11.8, false, 1.2),
                (3, 1.45, 9.1, false, 3.0),
            ];
            for (idx, x, z, to_south, phase) in crossing_cfgs {
                if let Some(p) = self.pedestrians.get_mut(idx) {
                    p.x = x;
                    p.z = z;
                    p.side = if to_south {
                        PedSide::North
                    } else {
                        PedSide::South
                    };
                    p.state = PedState::Crossing;
                    p.cross_slot_x = x;
                    p.target_x = x;
                    p.target_z = if to_south {
                        SOUTH_CURB_WAIT_Z + 0.45
                    } else {
                        NORTH_CURB_WAIT_Z - 0.45
                    };
                    p.rot_y = if to_south { 0.0 } else { PI };
                    p.current_speed = p.walk_speed;
                    p.walk_phase = phase;
                    p.walk_blend = 1.0;
                    p.pause_timer = 0.0;
                }
            }
        } else {
            self.phase = TrafficPhase::VehiclesGreen;
            self.phase_timer = 0.0;
            let preset_x = [8.5f32, -7.2, 2.0, -15.5, 4.5, -11.0];
            for (i, veh) in self.vehicles.iter_mut().enumerate() {
                veh.x = preset_x[i % preset_x.len()];
                veh.current_z = veh.lane_z;
                veh.current_speed = veh.max_speed * 0.9;
                veh.is_braking = false;
            }
            let wait_cfgs = [
                (0usize, -1.25f32, PedSide::North),
                (1, 0.6, PedSide::North),
                (2, -0.6, PedSide::South),
                (3, 1.25, PedSide::South),
            ];
            for (idx, x, side) in wait_cfgs {
                if let Some(p) = self.pedestrians.get_mut(idx) {
                    p.side = side;
                    p.state = PedState::WaitingCurb;
                    p.x = x;
                    p.z = match side {
                        PedSide::North => NORTH_CURB_WAIT_Z,
                        PedSide::South => SOUTH_CURB_WAIT_Z,
                    };
                    p.cross_slot_x = x;
                    p.target_x = x;
                    p.target_z = p.z;
                    p.rot_y = match side {
                        PedSide::North => 0.0,
                        PedSide::South => PI,
                    };
                    p.current_speed = 0.0;
                    p.walk_blend = 0.0;
                    p.pause_timer = 0.0;
                }
            }
        }
        self.ped_waiting_count = self
            .pedestrians
            .iter()
            .filter(|p| p.state == PedState::WaitingCurb)
            .count() as u32;
        self.crossing_count = self
            .pedestrians
            .iter()
            .filter(|p| p.state == PedState::Crossing)
            .count() as u32;
        self.crosswalk_has_ped = self
            .pedestrians
            .iter()
            .any(|p| p.z > 6.85 && p.z < 14.35);
        self.crosswalk_has_vehicle = self.has_vehicle_near_crosswalk(2.9);
        self.stopped_vehicles = self
            .vehicles
            .iter()
            .filter(|v| v.current_speed <= 0.04)
            .count() as u32;
        self.sync_pedestrian_matrices(0.0);
        self.sync_vehicles_buf();
        self.sync_traffic_buf(0.0);
    }

    pub fn spawn_coin_burst(&mut self, wx: f32, wy: f32, wz: f32, count: u32) {
        let mut spawned = 0u32;
        for idx in 0..self.coins.len() {
            if self.coins[idx].active {
                continue;
            }
            let r1 = self.rand01();
            let r2 = self.rand01();
            let r3 = self.rand01();
            let r4 = self.rand01();
            let r5 = self.rand01();
            let angle = r2 * TAU;
            let spd = 1.8 + r3 * 2.8;
            let c = &mut self.coins[idx];
            c.active = true;
            c.age = 0.0;
            c.life = 0.75 + r1 * 0.45;
            c.px = wx;
            c.py = wy + 0.65;
            c.pz = wz;
            c.vx = angle.cos() * spd;
            c.vy = 4.9 + r4 * 3.0;
            c.vz = angle.sin() * spd;
            c.rot_y = r5 * PI;
            self.coins_dirty = true;
            spawned += 1;
            if spawned >= count {
                break;
            }
        }
    }

    pub fn step(&mut self, dt: f32, elapsed: f32) {
        let clamped_dt = dt.clamp(0.0, 0.05);

        // 1. Sense crosswalk occupancy & update APILL Traffic Light state machine
        let mut ped_waiting_count = 0u32;
        let mut crossing_count = 0u32;
        let mut crosswalk_has_ped = false;
        for p in &self.pedestrians {
            if p.state == PedState::WaitingCurb {
                ped_waiting_count += 1;
            }
            if p.state == PedState::Crossing {
                crossing_count += 1;
            }
            if p.z > 6.85 && p.z < 14.35 {
                crosswalk_has_ped = true;
            }
        }
        let crosswalk_has_vehicle = self.has_vehicle_near_crosswalk(2.9);
        self.ped_waiting_count = ped_waiting_count;
        self.crossing_count = crossing_count;
        self.crosswalk_has_ped = crosswalk_has_ped;
        self.crosswalk_has_vehicle = crosswalk_has_vehicle;

        self.phase_timer += clamped_dt;
        match self.phase {
            TrafficPhase::VehiclesGreen => {
                let min_green = if ped_waiting_count > 0 { 5.4 } else { 11.5 };
                if self.phase_timer >= min_green {
                    self.phase = TrafficPhase::VehiclesYellow;
                    self.phase_timer = 0.0;
                }
            }
            TrafficPhase::VehiclesYellow => {
                if self.phase_timer >= 2.4 {
                    self.phase = TrafficPhase::AllRedClear;
                    self.phase_timer = 0.0;
                }
            }
            TrafficPhase::AllRedClear => {
                if self.phase_timer >= 1.4 && (!crosswalk_has_vehicle || self.phase_timer >= 4.5) {
                    self.phase = TrafficPhase::PedGreen;
                    self.phase_timer = 0.0;
                }
            }
            TrafficPhase::PedGreen => {
                if self.phase_timer >= 7.5 {
                    self.phase = TrafficPhase::PedFlash;
                    self.phase_timer = 0.0;
                }
            }
            TrafficPhase::PedFlash => {
                if self.phase_timer >= 3.0 {
                    self.phase = TrafficPhase::PostPedRed;
                    self.phase_timer = 0.0;
                }
            }
            TrafficPhase::PostPedRed => {
                if self.phase_timer >= 1.2 && (!crosswalk_has_ped || self.phase_timer >= 8.0) {
                    self.phase = TrafficPhase::VehiclesGreen;
                    self.phase_timer = 0.0;
                }
            }
        }

        // 2. Update Pedestrians (strict crosswalk rules, curb safety, calm walk)
        let can_start_cross =
            self.phase == TrafficPhase::PedGreen && !crosswalk_has_vehicle && !self.has_vehicle_near_crosswalk(3.3);

        for i in 0..self.pedestrians.len() {
            let mut ped = self.pedestrians[i];

            if ped.state == PedState::WaitingCurb {
                let wait_facing = if ped.side == PedSide::North { 0.0 } else { PI };
                ped.rot_y = lerp_angle(ped.rot_y, wait_facing, (clamped_dt * 7.5).min(1.0));
                ped.current_speed = 0.0;
                ped.walk_blend = (ped.walk_blend - clamped_dt * 4.5).max(0.0);

                if can_start_cross {
                    ped.state = PedState::Crossing;
                    ped.target_x = ped.cross_slot_x;
                    ped.target_z = match ped.side {
                        PedSide::North => SOUTH_CURB_WAIT_Z + 0.48,
                        PedSide::South => NORTH_CURB_WAIT_Z - 0.48,
                    };
                }
                self.pedestrians[i] = ped;
                continue;
            }

            if ped.pause_timer > 0.0 {
                ped.pause_timer -= clamped_dt;
                ped.current_speed = 0.0;
                ped.walk_blend = (ped.walk_blend - clamped_dt * 4.5).max(0.0);
                self.pedestrians[i] = ped;
                continue;
            }

            let dx = ped.target_x - ped.x;
            let dz = ped.target_z - ped.z;
            let dist = dx.hypot(dz);

            if dist < 0.22 {
                match ped.state {
                    PedState::ApproachingCurb => {
                        ped.state = PedState::WaitingCurb;
                        ped.x = ped.target_x;
                        ped.z = ped.target_z;
                        ped.current_speed = 0.0;
                    }
                    PedState::Crossing => {
                        ped.side = match ped.side {
                            PedSide::North => PedSide::South,
                            PedSide::South => PedSide::North,
                        };
                        ped.state = PedState::Sidewalk;
                        let r = self.rand01();
                        ped.target_x = self.pick_sidewalk_x(ped.x);
                        let sw_z = match ped.side {
                            PedSide::North => NORTH_SIDEWALK_Z,
                            PedSide::South => SOUTH_SIDEWALK_Z,
                        };
                        ped.target_z = sw_z + (r - 0.5) * 0.3;
                    }
                    PedState::Sidewalk => {
                        let r1 = self.rand01();
                        let r2 = self.rand01();
                        let r3 = self.rand01();
                        ped.pause_timer = 0.6 + r1 * 1.4;
                        if r2 < 0.45 {
                            ped.state = PedState::ApproachingCurb;
                            let slot_idx = ((r3 * CROSSWALK_SLOTS_X.len() as f32) as usize)
                                .min(CROSSWALK_SLOTS_X.len() - 1);
                            ped.cross_slot_x = CROSSWALK_SLOTS_X[slot_idx];
                            ped.target_x = ped.cross_slot_x;
                            ped.target_z = match ped.side {
                                PedSide::North => NORTH_CURB_WAIT_Z,
                                PedSide::South => SOUTH_CURB_WAIT_Z,
                            };
                        } else {
                            ped.target_x = self.pick_sidewalk_x(ped.x);
                            let sw_z = match ped.side {
                                PedSide::North => NORTH_SIDEWALK_Z,
                                PedSide::South => SOUTH_SIDEWALK_Z,
                            };
                            ped.target_z = sw_z + (r3 - 0.5) * 0.3;
                        }
                    }
                    PedState::WaitingCurb => {}
                }
                self.pedestrians[i] = ped;
                continue;
            }

            let desired_speed = if ped.state == PedState::Crossing {
                (ped.walk_speed + 0.14).max(1.32)
            } else {
                ped.walk_speed
            };
            ped.current_speed += (desired_speed - ped.current_speed) * (clamped_dt * 6.0).min(1.0);
            let step_len = dist.min(ped.current_speed * clamped_dt);

            let next_x = ped.x + (dx / dist) * step_len;
            let mut next_z = ped.z + (dz / dist) * step_len;

            if ped.state != PedState::Crossing {
                next_z = match ped.side {
                    PedSide::North => next_z.clamp(5.55, NORTH_CURB_WAIT_Z),
                    PedSide::South => next_z.clamp(SOUTH_CURB_WAIT_Z, 15.45),
                };
            }

            ped.x = next_x;
            ped.z = next_z;
            ped.walk_blend = (ped.walk_blend + clamped_dt * 4.2).min(1.0);
            ped.walk_phase += step_len * 5.3;
            let desired_rot = dx.atan2(dz);
            ped.rot_y = lerp_angle(ped.rot_y, desired_rot, (clamped_dt * 8.0).min(1.0));
            self.pedestrians[i] = ped;
        }

        // 3. Pedestrian-to-Pedestrian & Static Obstacle Avoidance
        let n_ped = self.pedestrians.len();
        for i in 0..n_ped {
            for j in (i + 1)..n_ped {
                let dx = self.pedestrians[j].x - self.pedestrians[i].x;
                let dz = self.pedestrians[j].z - self.pedestrians[i].z;
                let d_sq = dx * dx + dz * dz;
                let min_sep = 0.64f32;
                if d_sq > 0.0001 && d_sq < min_sep * min_sep {
                    let d = d_sq.sqrt();
                    let push = (min_sep - d) * 0.42;
                    let nx = dx / d;
                    let nz = dz / d;
                    self.pedestrians[i].x -= nx * push;
                    self.pedestrians[j].x += nx * push;

                    let a = self.pedestrians[i];
                    if a.state == PedState::Crossing
                        || match a.side {
                            PedSide::North => a.z - nz * push <= NORTH_CURB_WAIT_Z,
                            PedSide::South => a.z - nz * push >= SOUTH_CURB_WAIT_Z,
                        }
                    {
                        self.pedestrians[i].z -= nz * push;
                    }

                    let b = self.pedestrians[j];
                    if b.state == PedState::Crossing
                        || match b.side {
                            PedSide::North => b.z + nz * push <= NORTH_CURB_WAIT_Z,
                            PedSide::South => b.z + nz * push >= SOUTH_CURB_WAIT_Z,
                        }
                    {
                        self.pedestrians[j].z += nz * push;
                    }
                }
            }

            let mut avoid_x = 0.0f32;
            let mut avoid_z = 0.0f32;
            let a = self.pedestrians[i];
            for &(ox, oz, orad) in &STATIC_OBSTACLES {
                let dx = a.x - ox;
                let dz = a.z - oz;
                let min_dist = orad + 0.36;
                let dist_sq = dx * dx + dz * dz;
                if dist_sq < min_dist * min_dist && dist_sq > 1e-5 {
                    let dist = dist_sq.sqrt();
                    let strength = (min_dist - dist) / min_dist;
                    avoid_x += (dx / dist) * strength;
                    avoid_z += (dz / dist) * strength;
                }
            }
            if avoid_x * avoid_x + avoid_z * avoid_z > 0.0001 {
                self.pedestrians[i].x += avoid_x * 0.25;
                if self.pedestrians[i].state != PedState::Crossing {
                    self.pedestrians[i].z = match self.pedestrians[i].side {
                        PedSide::North => (self.pedestrians[i].z + avoid_z * 0.25).clamp(5.55, NORTH_CURB_WAIT_Z),
                        PedSide::South => (self.pedestrians[i].z + avoid_z * 0.25).clamp(SOUTH_CURB_WAIT_Z, 15.45),
                    };
                }
            }
        }

        // 4. Collision-proof 2D AABB LHT Vehicles (APILL Stop-Line + Parked Obstacles + Smooth Lane-Yield + Pedestrian Shield)
        let must_stop_for_light = self.phase != TrafficPhase::VehiclesGreen || crosswalk_has_ped;
        let mut stopped_count = 0u32;
        let mut min_veh_gap = 99.0f32;

        let n_veh = self.vehicles.len();
        for i in 0..n_veh {
            let v = self.vehicles[i];
            let mut target_speed = v.max_speed;
            let mut emergency_brake = false;
            let mut desired_z = v.lane_z;

            // 5a. Check parked roadside obstacles (Ojol Drop-Off / Grosir Loading Truck)
            for obs in &self.parked_obstacles {
                if !obs.active {
                    continue;
                }
                let along = (obs.x - v.x) * v.dir;
                let lat_clear = v.half_width + obs.half_width + 0.30;
                if along > -(v.half_length + obs.half_length + 1.8)
                    && along < v.half_length + obs.half_length + 9.5
                    && (obs.z - v.lane_z).abs() < lat_clear
                {
                    let yield_z = if v.dir > 0.0 {
                        (obs.z + obs.half_width + v.half_width + 0.34).min(EASTBOUND_CAR_Z)
                    } else {
                        (obs.z - obs.half_width - v.half_width - 0.34).max(WESTBOUND_CAR_Z)
                    };
                    let mut yield_blocked = false;
                    for j in 0..n_veh {
                        if i == j {
                            continue;
                        }
                        let other = self.vehicles[j];
                        let dx_abs = (other.x - v.x).abs();
                        if dx_abs < v.half_length + other.half_length + 3.2
                            && (other.current_z - yield_z).abs() < v.half_width + other.half_width + 0.28
                        {
                            yield_blocked = true;
                            break;
                        }
                    }
                    if !yield_blocked {
                        desired_z = yield_z;
                    } else if along > 0.0 {
                        let gap_obs = along - v.half_length - obs.half_length;
                        if gap_obs <= 1.75 {
                            target_speed = 0.0;
                            emergency_brake = true;
                        } else if gap_obs < 9.5 {
                            let safe_obs = (2.0 * 5.4 * (gap_obs - 1.5).max(0.0)).sqrt();
                            target_speed = target_speed.min(safe_obs);
                        }
                    }
                }
            }

            let next_z = v.current_z + (desired_z - v.current_z) * (clamped_dt * 5.2).min(1.0);

            if must_stop_for_light {
                let stop_x = if v.dir > 0.0 {
                    EASTBOUND_STOP_X
                } else {
                    WESTBOUND_STOP_X
                };
                let dist_to_stop = (stop_x - v.x) * v.dir - v.half_length;
                if dist_to_stop > -0.3 && dist_to_stop < 16.5 {
                    if dist_to_stop <= 0.42 {
                        target_speed = 0.0;
                        emergency_brake = true;
                    } else {
                        let safe_stop = (2.0 * 4.8 * (dist_to_stop - 0.32).max(0.0)).sqrt();
                        target_speed = target_speed.min(safe_stop);
                    }
                }
            }

            // 5b. True 2D AABB Same-Direction Vehicle Spacing (zero car-vs-motor overlap!)
            let mut hard_stop_ahead = false;
            for j in 0..n_veh {
                if i == j {
                    continue;
                }
                let other = self.vehicles[j];
                if (other.dir - v.dir).abs() > 0.1 {
                    continue;
                }
                let lateral_conflict = (other.current_z - next_z).abs() < (v.half_width + other.half_width + 0.24)
                    || (other.lane_z - v.lane_z).abs() < (v.half_width + other.half_width + 0.16);
                if !lateral_conflict {
                    continue;
                }
                let mut center_dist = (other.x - v.x) * v.dir;
                if center_dist < 0.0 {
                    center_dist += ROAD_TOTAL_LEN;
                }
                let gap = center_dist - v.half_length - other.half_length;
                if gap < min_veh_gap {
                    min_veh_gap = gap;
                }
                if gap < 11.5 {
                    if gap <= 1.85 {
                        target_speed = 0.0;
                        emergency_brake = true;
                        if gap <= 1.25 {
                            hard_stop_ahead = true;
                        }
                    } else {
                        let follow_speed = (other.current_speed + (gap - 1.85) * 0.75)
                            .min((2.0 * 5.2 * (gap - 1.65).max(0.0)).sqrt());
                        target_speed = target_speed.min(follow_speed.max(0.0));
                    }
                }
            }

            // 5c. Hard longitudinal safety check against parked obstacles if still overlapping laterally
            for obs in &self.parked_obstacles {
                if !obs.active {
                    continue;
                }
                if (obs.z - next_z).abs() < v.half_width + obs.half_width + 0.16 {
                    let along = (obs.x - v.x) * v.dir;
                    let gap_obs = along - v.half_length - obs.half_length;
                    if along > 0.0 && gap_obs < 9.0 {
                        if gap_obs <= 1.55 {
                            target_speed = 0.0;
                            emergency_brake = true;
                            if gap_obs <= 1.1 {
                                hard_stop_ahead = true;
                            }
                        } else {
                            let safe_obs = (2.0 * 5.4 * (gap_obs - 1.4).max(0.0)).sqrt();
                            target_speed = target_speed.min(safe_obs);
                        }
                    }
                }
            }

            let mut cur_speed = if hard_stop_ahead { 0.0 } else { v.current_speed };
            for p in &self.pedestrians {
                if p.z <= 6.75 || p.z >= 14.45 || (p.z - next_z).abs() > v.half_width + 0.65 {
                    continue;
                }
                let along = (p.x - v.x) * v.dir - v.half_length;
                if along > -0.6 && along < 5.2 {
                    target_speed = 0.0;
                    emergency_brake = true;
                    if along < 1.35 {
                        cur_speed = 0.0;
                    }
                    break;
                }
            }

            let is_braking_input =
                target_speed < cur_speed - 0.35 || (target_speed == 0.0 && cur_speed < 0.25);
            if cur_speed < target_speed {
                cur_speed = target_speed.min(cur_speed + 3.6 * clamped_dt);
            } else {
                let decel = if emergency_brake { 16.0 } else { 7.2 };
                cur_speed = target_speed.max(cur_speed - decel * clamped_dt);
            }
            if cur_speed < 0.04 {
                cur_speed = 0.0;
                stopped_count += 1;
            }

            let dx = cur_speed * clamped_dt;
            let mut next_x = v.x + v.dir * dx;
            if v.dir > 0.0 && next_x > ROAD_HALF_LEN {
                next_x -= ROAD_TOTAL_LEN;
            }
            if v.dir < 0.0 && next_x < -ROAD_HALF_LEN {
                next_x += ROAD_TOTAL_LEN;
            }

            let mut next_wheel_rot = v.wheel_rot;
            if dx > 0.0 {
                next_wheel_rot -= dx / v.wheel_radius;
                if next_wheel_rot < -1000.0 * TAU {
                    next_wheel_rot += 1000.0 * TAU;
                }
            }

            let next_y = if v.is_motor {
                let vib_amp = if cur_speed > 0.2 { 0.011 } else { 0.004 };
                ROAD_SURFACE_Y + (elapsed * 18.0 + v.bob_phase).sin() * vib_amp
            } else {
                ROAD_SURFACE_Y
            };

            let veh = &mut self.vehicles[i];
            veh.x = next_x;
            veh.y = next_y;
            veh.current_z = next_z;
            veh.current_speed = cur_speed;
            veh.wheel_rot = next_wheel_rot;
            veh.is_braking = is_braking_input || cur_speed == 0.0;
        }
        self.stopped_vehicles = stopped_count;
        self.min_veh_gap = min_veh_gap;
        self.sync_vehicles_buf();
        self.sync_traffic_buf(elapsed);

        // 5. Solid Pedestrian-Vehicle & Parked-Obstacle AABB Separation + Matrix Sync
        self.resolve_pedestrian_vehicle_aabb();
        self.sync_pedestrian_matrices(elapsed);

        // 6. Pooled Golden Coin Particles
        let mut any_coins_updated = false;
        let hidden = mat4_rot_y_translation_scale(0.0, 0.0, -100.0, 0.0, 0.0);
        for (i, c) in self.coins.iter_mut().enumerate() {
            if !c.active {
                continue;
            }
            any_coins_updated = true;
            c.age += clamped_dt;
            if c.age >= c.life {
                c.active = false;
                write_mat4(&mut self.coins_mats, i, &hidden);
                continue;
            }
            c.vy -= 13.5 * clamped_dt;
            c.px += c.vx * clamped_dt;
            c.py += c.vy * clamped_dt;
            c.pz += c.vz * clamped_dt;
            if c.py < 0.2 {
                c.py = 0.2;
                c.vy *= -0.42;
            }
            c.rot_y += clamped_dt * 9.0;
            let sc = (1.0 - ((c.age / c.life - 0.65) / 0.35).max(0.0)).max(0.0);
            let m = mat4_rot_y_translation_scale(c.rot_y, c.px, c.py, c.pz, sc);
            write_mat4(&mut self.coins_mats, i, &m);
        }
        if any_coins_updated {
            self.coins_dirty = true;
        }
    }

    fn sync_pedestrian_matrices(&mut self, elapsed: f32) {
        let t_pelvis = mat4_translation(0.0, 0.85, 0.0);
        let t_shoe = mat4_translation(0.0, -0.37, 0.0);

        for i in 0..self.pedestrians.len() {
            let p = self.pedestrians[i];
            let pose = compute_walk_pose(p.walk_phase, p.walk_blend);
            let ground_y = get_surface_height(p.x, p.z);
            let breath = (elapsed * 2.1 + p.seed).sin() * 0.007;

            let m_root = mat4_rot_y_translation_scale(p.rot_y, p.x, ground_y + pose.pelvis_y, p.z, 1.0);
            let m_pelvis = mat4_mul(&m_root, &t_pelvis);
            write_mat4(&mut self.ped_pelvis, i, &m_pelvis);

            let t_torso = mat4_euler_xyz_translation(
                pose.torso_pitch_x,
                pose.torso_twist_y,
                pose.torso_tilt_z,
                0.0,
                0.87 + breath,
                0.0,
            );
            let m_torso = mat4_mul(&m_root, &t_torso);
            write_mat4(&mut self.ped_torso, i, &m_torso);

            let t_head = mat4_euler_xyz_translation(0.0, -pose.torso_twist_y * 0.65, 0.0, 0.0, 0.55, 0.0);
            let m_head = mat4_mul(&m_torso, &t_head);
            write_mat4(&mut self.ped_head, i, &m_head);
            if i % 2 == 0 {
                write_mat4(&mut self.ped_hair_short, i >> 1, &m_head);
            } else {
                write_mat4(&mut self.ped_hair_hijab, i >> 1, &m_head);
            }

            for side_idx in 0..2 {
                let side = if side_idx == 0 { -1.0f32 } else { 1.0f32 };
                let limb_slot = i * 2 + side_idx;
                let (hip_x, knee_x, shoulder_x, elbow_x) = if side_idx == 0 {
                    (pose.l_hip_x, pose.l_knee_x, pose.l_shoulder_x, pose.l_elbow_x)
                } else {
                    (pose.r_hip_x, pose.r_knee_x, pose.r_shoulder_x, pose.r_elbow_x)
                };

                let t_hip = mat4_euler_xyz_translation(hip_x, 0.0, 0.0, side * 0.095, 0.85, 0.0);
                let m_thigh = mat4_mul(&m_root, &t_hip);
                write_mat4(&mut self.ped_thigh, limb_slot, &m_thigh);

                let t_knee = mat4_euler_xyz_translation(knee_x, 0.0, 0.0, 0.0, -0.4, 0.0);
                let m_shin = mat4_mul(&m_thigh, &t_knee);
                write_mat4(&mut self.ped_shin, limb_slot, &m_shin);

                let m_shoe = mat4_mul(&m_shin, &t_shoe);
                write_mat4(&mut self.ped_shoe, limb_slot, &m_shoe);

                let t_shoulder =
                    mat4_euler_xyz_translation(shoulder_x, 0.0, 0.0, side * 0.204, 0.495, 0.0);
                let m_upper_arm = mat4_mul(&m_torso, &t_shoulder);
                write_mat4(&mut self.ped_upper_arm, limb_slot, &m_upper_arm);

                let t_elbow = mat4_euler_xyz_translation(elbow_x, 0.0, 0.0, 0.0, -0.27, 0.0);
                let m_forearm = mat4_mul(&m_upper_arm, &t_elbow);
                write_mat4(&mut self.ped_forearm, limb_slot, &m_forearm);
            }
        }
    }

    fn resolve_pedestrian_vehicle_aabb(&mut self) {
        const PED_HALF: f32 = 0.28;
        const EPS: f32 = 0.02;

        for i in 0..self.pedestrians.len() {
            let mut ped = self.pedestrians[i];
            let mut hit_vehicle = false;

            for iter in 0..2 {
                let mut iter_hit = false;

                for v in &self.vehicles {
                    let hx = v.half_length + PED_HALF;
                    let hz = v.half_width + PED_HALF;
                    let dx = ped.x - v.x;
                    let dz = ped.z - v.current_z;
                    let overlap_x = hx - dx.abs();
                    let overlap_z = hz - dz.abs();
                    if overlap_x > 0.0 && overlap_z > 0.0 {
                        hit_vehicle = true;
                        iter_hit = true;
                        if iter > 0 && ped.state == PedState::Crossing {
                            // Second-pass fallback: if pinned laterally between opposing middle lanes, push out along X.
                            let sign_x = if dx >= 0.0 { 1.0 } else { -1.0 };
                            ped.x = v.x + sign_x * (hx + EPS);
                        } else if overlap_z <= overlap_x {
                            let sign_z = if dz >= 0.0 { 1.0 } else { -1.0 };
                            ped.z += (overlap_z + EPS) * sign_z;
                        } else {
                            let sign_x = if dx >= 0.0 { 1.0 } else { -1.0 };
                            ped.x += (overlap_x + EPS) * sign_x;
                        }
                        if ped.state != PedState::Crossing {
                            ped.z = match ped.side {
                                PedSide::North => ped.z.clamp(5.55, NORTH_CURB_WAIT_Z),
                                PedSide::South => ped.z.clamp(SOUTH_CURB_WAIT_Z, 15.45),
                            };
                            let rem_x = hx - (ped.x - v.x).abs();
                            let rem_z = hz - (ped.z - v.current_z).abs();
                            if rem_x > 0.0 && rem_z > 0.0 {
                                let sign_x = if ped.x >= v.x { 1.0 } else { -1.0 };
                                ped.x = v.x + sign_x * (hx + EPS);
                            }
                        }
                    }
                }

                for obs in &self.parked_obstacles {
                    if !obs.active {
                        continue;
                    }
                    let hx = obs.half_length + PED_HALF;
                    let hz = obs.half_width + PED_HALF;
                    let dx = ped.x - obs.x;
                    let dz = ped.z - obs.z;
                    let overlap_x = hx - dx.abs();
                    let overlap_z = hz - dz.abs();
                    if overlap_x > 0.0 && overlap_z > 0.0 {
                        hit_vehicle = true;
                        iter_hit = true;
                        if iter > 0 && ped.state == PedState::Crossing {
                            let sign_x = if dx >= 0.0 { 1.0 } else { -1.0 };
                            ped.x = obs.x + sign_x * (hx + EPS);
                        } else if overlap_z <= overlap_x {
                            let sign_z = if dz >= 0.0 { 1.0 } else { -1.0 };
                            ped.z += (overlap_z + EPS) * sign_z;
                        } else {
                            let sign_x = if dx >= 0.0 { 1.0 } else { -1.0 };
                            ped.x += (overlap_x + EPS) * sign_x;
                        }
                        if ped.state != PedState::Crossing {
                            ped.z = match ped.side {
                                PedSide::North => ped.z.clamp(5.55, NORTH_CURB_WAIT_Z),
                                PedSide::South => ped.z.clamp(SOUTH_CURB_WAIT_Z, 15.45),
                            };
                            let rem_x = hx - (ped.x - obs.x).abs();
                            let rem_z = hz - (ped.z - obs.z).abs();
                            if rem_x > 0.0 && rem_z > 0.0 {
                                let sign_x = if ped.x >= obs.x { 1.0 } else { -1.0 };
                                ped.x = obs.x + sign_x * (hx + EPS);
                            }
                        }
                    }
                }

                if !iter_hit {
                    break;
                }
            }

            if hit_vehicle {
                ped.pause_timer = ped.pause_timer.max(0.25);
                self.pedestrians[i] = ped;
            }
        }
    }

    fn sync_vehicles_buf(&mut self) {
        for (i, v) in self.vehicles.iter().enumerate() {
            let base = i * VEHICLE_STRIDE;
            self.vehicles_buf[base] = v.x;
            self.vehicles_buf[base + 1] = v.y;
            self.vehicles_buf[base + 2] = v.current_speed;
            self.vehicles_buf[base + 3] = v.wheel_rot;
            self.vehicles_buf[base + 4] = if v.is_braking { 1.0 } else { 0.0 };
            self.vehicles_buf[base + 5] = v.dir;
            self.vehicles_buf[base + 6] = v.half_length;
            self.vehicles_buf[base + 7] = v.wheel_radius;
            self.vehicles_buf[base + 8] = v.current_z;

            let b = i * VEHICLE_BOX_STRIDE;
            self.vehicle_boxes_buf[b] = v.x;
            self.vehicle_boxes_buf[b + 1] = v.current_z;
            self.vehicle_boxes_buf[b + 2] = v.half_length;
            self.vehicle_boxes_buf[b + 3] = v.half_width;
            self.vehicle_boxes_buf[b + 4] = v.dir;
            self.vehicle_boxes_buf[b + 5] = v.current_speed;
        }
    }

    fn sync_traffic_buf(&mut self, elapsed: f32) {
        let veh_green_on = self.phase == TrafficPhase::VehiclesGreen;
        let veh_yellow_on = self.phase == TrafficPhase::VehiclesYellow;
        let veh_red_on = !veh_green_on && !veh_yellow_on;

        let ped_blink_on = ((elapsed * 5.0).floor() as i32) % 2 == 0;
        let ped_green_on =
            self.phase == TrafficPhase::PedGreen || (self.phase == TrafficPhase::PedFlash && ped_blink_on);
        let ped_red_on = !ped_green_on && self.phase != TrafficPhase::PedFlash;

        self.traffic_buf[0] = (self.phase as u8) as f32;
        self.traffic_buf[1] = self.phase_timer;
        self.traffic_buf[2] = self.ped_waiting_count as f32;
        self.traffic_buf[3] = self.crossing_count as f32;
        self.traffic_buf[4] = if self.crosswalk_has_ped { 1.0 } else { 0.0 };
        self.traffic_buf[5] = if self.crosswalk_has_vehicle { 1.0 } else { 0.0 };
        self.traffic_buf[6] = if veh_red_on { 1.0 } else { 0.0 };
        self.traffic_buf[7] = if veh_yellow_on { 1.0 } else { 0.0 };
        self.traffic_buf[8] = if veh_green_on { 1.0 } else { 0.0 };
        self.traffic_buf[9] = if ped_green_on { 1.0 } else { 0.0 };
        self.traffic_buf[10] = if ped_red_on { 1.0 } else { 0.0 };
        self.traffic_buf[11] = self.stopped_vehicles as f32;
        self.traffic_buf[12] = self.min_veh_gap;
        self.traffic_buf[13] = if self.phase != TrafficPhase::VehiclesGreen || self.crosswalk_has_ped {
            1.0
        } else {
            0.0
        };
    }
}

trait ArrayLenExt {
    fn length_const(&self) -> usize;
}
impl<T, const N: usize> ArrayLenExt for [T; N] {
    fn length_const(&self) -> usize {
        N
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pedestrians_never_step_onto_road_during_vehicle_green() {
        let mut sim = WorldSim::new();
        sim.setup_qa_scenario(1); // VehiclesGreen
        for tick in 0..120 {
            sim.step(1.0 / 60.0, (tick as f32) / 60.0);
        }
        for p in &sim.pedestrians {
            if p.state != PedState::Crossing {
                match p.side {
                    PedSide::North => assert!(
                        p.z <= NORTH_CURB_WAIT_Z + 0.001,
                        "North ped stepped onto road: z={}",
                        p.z
                    ),
                    PedSide::South => assert!(
                        p.z >= SOUTH_CURB_WAIT_Z - 0.001,
                        "South ped stepped onto road: z={}",
                        p.z
                    ),
                }
            }
        }
    }

    #[test]
    fn vehicles_stop_behind_stop_lines_on_ped_green_and_keep_safe_gap() {
        let mut sim = WorldSim::new();
        sim.setup_qa_scenario(0); // PedGreen
        assert_eq!(sim.stopped_vehicles, VEHICLE_COUNT as u32);
        for tick in 0..240 {
            sim.step(1.0 / 60.0, (tick as f32) / 60.0);
        }
        assert!(sim.crossing_count >= 1 || sim.crosswalk_has_ped);
        assert!(
            sim.stopped_vehicles >= 5,
            "Expected queued vehicles stopped at red light, got {}",
            sim.stopped_vehicles
        );
        assert!(sim.min_veh_gap > 1.2, "Vehicle gap too small: {}", sim.min_veh_gap);
        for v in &sim.vehicles {
            assert!(
                !((v.x + v.half_length > -2.5) && (v.x - v.half_length < 2.5)),
                "Vehicle entered crosswalk during PED_GREEN: x={}, half={}",
                v.x,
                v.half_length
            );
        }
    }

    #[test]
    fn pedestrian_matrices_compose_valid_world_heights_and_coins_deactivate() {
        let mut sim = WorldSim::new();
        sim.step(0.016, 0.5);
        for i in 0..PED_COUNT {
            let pelvis_y = sim.ped_pelvis[i * 16 + 13];
            let head_y = sim.ped_head[i * 16 + 13];
            assert!(pelvis_y > 0.8 && pelvis_y < 1.2, "Unexpected pelvis_y: {}", pelvis_y);
            assert!(head_y > pelvis_y + 0.4, "Head below pelvis: {} vs {}", head_y, pelvis_y);
        }

        sim.spawn_coin_burst(-2.0, 0.5, 4.0, 12);
        assert!(sim.coins_dirty);
        sim.coins_dirty = false;
        for step_idx in 0..120 {
            sim.step(1.0 / 60.0, (step_idx as f32) / 60.0);
        }
        assert!(sim.coins_dirty);
        assert!(sim.coins.iter().all(|c| !c.active));
        // Inactive coin scales are zeroed out and parked at y=-100
        assert_eq!(sim.coins_mats[13], -100.0);
        assert_eq!(sim.coins_mats[0], 0.0);
    }

    #[test]
    fn parked_ojol_and_grosir_never_overlap_moving_traffic() {
        let mut sim = WorldSim::new();
        sim.setup_qa_scenario(1); // VehiclesGreen
        // Park Ojol in North drop-off bay (x=-7.6, z=7.42) and Grosir truck (x=7.8, z=7.72)
        sim.set_parked_obstacle(0, true, -7.6, 7.42, 1.05, 0.42);
        sim.set_parked_obstacle(1, true, 7.8, 7.72, 1.92, 0.78);

        for tick in 0..900 {
            sim.step(1.0 / 60.0, (tick as f32) / 60.0);
            for v in &sim.vehicles {
                for obs in &sim.parked_obstacles {
                    if !obs.active {
                        continue;
                    }
                    let overlap_x = (v.x - obs.x).abs() < (v.half_length + obs.half_length - 0.02);
                    let overlap_z = (v.current_z - obs.z).abs() < (v.half_width + obs.half_width - 0.02);
                    assert!(
                        !(overlap_x && overlap_z),
                        "Moving vehicle (x={}, z={}) overlapped parked obstacle (x={}, z={}) at tick {}",
                        v.x,
                        v.current_z,
                        obs.x,
                        obs.z,
                        tick
                    );
                }
            }
        }
    }

    #[test]
    fn same_direction_cars_and_motors_maintain_2d_clearance() {
        let mut sim = WorldSim::new();
        sim.setup_qa_scenario(1);
        for tick in 0..1200 {
            sim.step(1.0 / 60.0, (tick as f32) / 60.0);
            for i in 0..sim.vehicles.len() {
                for j in (i + 1)..sim.vehicles.len() {
                    let a = sim.vehicles[i];
                    let b = sim.vehicles[j];
                    let overlap_x = (a.x - b.x).abs() < (a.half_length + b.half_length - 0.05);
                    let overlap_z = (a.current_z - b.current_z).abs() < (a.half_width + b.half_width - 0.05);
                    assert!(
                        !(overlap_x && overlap_z),
                        "2D AABB overlap between vehicle {} (x={}, z={}) and {} (x={}, z={}) at tick {}",
                        i,
                        a.x,
                        a.current_z,
                        j,
                        b.x,
                        b.current_z,
                        tick
                    );
                }
            }
        }
    }

    #[test]
    fn pedestrians_never_overlap_moving_vehicles_aabb() {
        let mut sim = WorldSim::new();
        sim.setup_qa_scenario(1); // VehiclesGreen
        let v0 = sim.vehicles[0];
        sim.pedestrians[0].state = PedState::Crossing;
        sim.pedestrians[0].x = v0.x;
        sim.pedestrians[0].z = v0.current_z;

        sim.step(1.0 / 60.0, 0.1);

        let p0 = sim.pedestrians[0];
        let v0_after = sim.vehicles[0];
        let separated = (p0.x - v0_after.x).abs() >= v0_after.half_length + 0.25
            || (p0.z - v0_after.current_z).abs() >= v0_after.half_width + 0.25;
        assert!(
            separated,
            "Pedestrian still overlapped moving vehicle: ped=({}, {}), veh=({}, {}), hx={}, hz={}",
            p0.x,
            p0.z,
            v0_after.x,
            v0_after.current_z,
            v0_after.half_length,
            v0_after.half_width
        );
    }

    #[test]
    fn pedestrians_never_overlap_parked_obstacles_and_vehicle_boxes_export_half_width() {
        let mut sim = WorldSim::new();
        sim.set_parked_obstacle(0, true, -7.6, 7.42, 1.05, 0.42);
        sim.pedestrians[1].state = PedState::Crossing;
        sim.pedestrians[1].x = -7.6;
        sim.pedestrians[1].z = 7.42;

        sim.step(1.0 / 60.0, 0.2);

        let p1 = sim.pedestrians[1];
        let separated = (p1.x - (-7.6)).abs() >= 1.05 + 0.25
            || (p1.z - 7.42).abs() >= 0.42 + 0.25;
        assert!(separated, "Pedestrian overlapped parked obstacle: ({}, {})", p1.x, p1.z);

        assert_eq!(sim.vehicles_buf.len(), VEHICLE_COUNT * VEHICLE_STRIDE);
        assert_eq!(sim.vehicle_boxes_buf.len(), VEHICLE_COUNT * VEHICLE_BOX_STRIDE);
        // Vehicle 0 is car (half_width 0.82), Vehicle 2 is ojol_motor (half_width 0.38)
        assert!((sim.vehicle_boxes_buf[3] - 0.82).abs() < 0.001);
        assert!((sim.vehicle_boxes_buf[2 * VEHICLE_BOX_STRIDE + 3] - 0.38).abs() < 0.001);
    }

    #[test]
    fn crossing_pedestrian_pinned_between_opposing_middle_lanes_escapes_cleanly() {
        let mut sim = WorldSim::new();
        sim.setup_qa_scenario(1); // VehiclesGreen
        // Place eastbound car (idx 0) and westbound car (idx 3) side-by-side at x=0.0
        sim.vehicles[0].x = 0.0;
        sim.vehicles[0].current_z = EASTBOUND_CAR_Z;
        sim.vehicles[3].x = 0.0;
        sim.vehicles[3].current_z = WESTBOUND_CAR_Z;

        // Pin crossing pedestrian right in the narrow 0.24m gap between them
        sim.pedestrians[0].state = PedState::Crossing;
        sim.pedestrians[0].x = 0.1;
        sim.pedestrians[0].z = (EASTBOUND_CAR_Z + WESTBOUND_CAR_Z) * 0.5;

        sim.resolve_pedestrian_vehicle_aabb();
        let p = sim.pedestrians[0];
        for v in [&sim.vehicles[0], &sim.vehicles[3]] {
            let overlap_x = (p.x - v.x).abs() < (v.half_length + 0.28 - 0.001);
            let overlap_z = (p.z - v.current_z).abs() < (v.half_width + 0.28 - 0.001);
            assert!(
                !(overlap_x && overlap_z),
                "Pedestrian remained pinned inside vehicle at ({}, {}) vs v=({}, {})",
                p.x,
                p.z,
                v.x,
                v.current_z
            );
        }
    }
}
