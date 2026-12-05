export type PlayerWorkState =
  | 'BEDROOM_WAKEUP'
  | 'HOUSE_ROAM'
  | 'OUTSIDE_FREE'
  | 'PUSHING_CART'
  | 'SERVING_CUSTOMER'
  | 'DAY_END_SUMMARY';

export type DailyTrafficState = 'SLOW' | 'MODERATE' | 'BUSY';

export type KalibaruZoneId =
  | 'zona_0_rumah'
  | 'zona_1_gang_utama'
  | 'zona_2_kompleks_a'
  | 'zona_2_kompleks_b'
  | 'zona_3_pos_ronda_taman'
  | 'zona_4_ruko_sekolah';

export type GroundSurfaceType = 'interior' | 'dirt' | 'asphalt' | 'paving';

export type SmartObjectType =
  | 'FRONT_DOOR'
  | 'LIVING_ROOM_SOFA_TV'
  | 'BEDROOM_BED'
  | 'PORCH_CHAIR'
  | 'DINING_TABLE'
  | 'REST_SPOT';

export type NPCLifeState =
  | 'SLEEPING'
  | 'WAKE_UP'
  | 'HOME_IDLE'
  | 'EATING'
  | 'OUTSIDE_ROAM'
  | 'WATCHING_TV'
  | 'RESTING_HOME'
  | 'LOUNGING_PORCH'
  | 'NAP'
  | 'EXITING_HOUSE'
  | 'APPROACHING_CART'
  | 'BUYING'
  | 'RETURNING_HOME';

export type StoryPhaseId =
  | 'wake_up'
  | 'morning_prep'
  | 'cart_dispatch'
  | 'first_route'
  | 'slow_burn_shift'
  | 'closing_rest';

export type ResidentRole = 'ibu_rumah_tangga' | 'pekerja' | 'bapak_ronda' | 'pelajar';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface ZoneBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface KalibaruZoneDef {
  id: KalibaruZoneId;
  name: string;
  shortLabel: string;
  surface: Exclude<GroundSurfaceType, 'interior'>;
  trafficMultiplier: number;
  peakHours: [number, number][];
  bounds: ZoneBounds;
}

export interface DailyTrafficProfile {
  spawn_multiplier: number;
  street_interest_chance: number;
  house_exit_chance: number;
  morning_hint_text: string;
}

export interface ProgressionRuleDef {
  day_range: [number, number];
  forced_profile?: DailyTrafficState;
  weights?: Record<DailyTrafficState, number>;
  max_daily_customers: number;
  max_concurrent_queue: number;
  max_consecutive_slow_days?: number;
  regular_customers_enabled: boolean;
  story_flags?: string[];
}

export interface KalibaruMapConfig {
  map_id: string;
  map_name: string;
  starting_spawn: {
    scene: 'house_interior';
    spawn_point: string;
    initial_state: PlayerWorkState;
    start_time: string;
    end_time: string;
    start_hour: number;
    closing_hour: number;
    end_hour: number;
  };
  cart_config: {
    home_parking_point: string;
    home_parking_coords: Vec3Like;
    push_speed_multiplier: number;
    exhausted_speed_multiplier: number;
    bell_sound_radius: number;
    bell_cooldown_sec: number;
    customer_cancel_distance: number;
    stamina_drain_per_sec: number;
    stamina_recover_per_sec: number;
    grab_max_distance: number;
    home_park_radius: number;
  };
  npc_home_routine_config: {
    smart_objects: SmartObjectType[];
    bell_response_modifiers: Partial<Record<NPCLifeState, number>>;
    post_purchase_behavior: {
      return_home_chance: number;
      preferred_next_states: ('EATING' | 'WATCHING_TV')[];
    };
    interior_culling: {
      cutaway_enter_distance: number;
      cutaway_exit_distance: number;
      render_enter_distance: number;
      render_exit_distance: number;
    };
  };
  daily_traffic_profiles: Record<DailyTrafficState, DailyTrafficProfile>;
  progression_rules: ProgressionRuleDef[];
  zones: KalibaruZoneDef[];
}

export interface ResidentNpcNeeds {
  energy: number;
  hunger: number;
  leisure: number;
}

export interface ResidentNpcAgent {
  id: string;
  name: string;
  homeId: string;
  zoneId: KalibaruZoneId;
  role: ResidentRole;
  state: NPCLifeState;
  previousActivity: NPCLifeState;
  activeSmartObject: SmartObjectType | null;
  needs: ResidentNpcNeeds;
  position: Vec3Like;
  doorPosition: Vec3Like;
  homeYaw: number;
  isInsideHouse: boolean;
  isRendered: boolean;
  isRegular: boolean;
  timesServed: number;
  stateTimerSec: number;
  bellCooldownSec: number;
  activeOrderId: string | null;
  statusBubble: string | null;
  statusBubbleTimer: number;
}

export interface CustomerEventRef {
  id: string;
  name: string;
  source: 'street' | 'house' | 'porch';
  homeId?: string;
  orderId?: string;
  isRegular: boolean;
  activityBeforeCall?: NPCLifeState;
}

export interface DailySummaryData {
  day: number;
  month: number;
  trafficState: DailyTrafficState;
  customersServed: number;
  customersMissed: number;
  grossRevenue: number;
  materialCost: number;
  upkeepCost: number;
  netProfit: number;
  endingCash: number;
}

export interface ObjectiveSnapshot {
  phase: StoryPhaseId;
  badge: string;
  title: string;
  description: string;
  ctaLabel: string;
  visibleByDefault: boolean;
  canHide: boolean;
}

export interface StoryMonologueEvent {
  id: string;
  speaker: string;
  role: string;
  emoji: string;
  badge: string;
  text: string;
  persona: 'player' | 'customer' | 'npc' | 'narrator';
}
