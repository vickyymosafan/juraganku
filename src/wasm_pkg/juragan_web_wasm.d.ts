/* tslint:disable */
/* eslint-disable */

export class WasmGameStore {
    free(): void;
    [Symbol.dispose](): void;
    add_xp(amount: number): void;
    approve_kasbon(order_id: string): boolean;
    assign_partner(partner_id: string, stall_id?: string | null): void;
    assign_plot_staff(plot_id: string): boolean;
    buy_decor_feature(feature: string): boolean;
    buy_facility(facility_id: string): boolean;
    buy_land_plot(plot_id: string): boolean;
    buy_or_apply_theme(theme_id: string): boolean;
    buyout_cart(): boolean;
    can_take_consignment(): boolean;
    cancel_order_lost(order_id: string): boolean;
    claim_mission(mission_id: string): boolean;
    collect_kasbon(entry_id: string): boolean;
    complete_morning_prep(): number;
    dev_set_cash(amount: number): void;
    dev_set_unlimited_cash(enabled: boolean): void;
    export_state_json(): string;
    finish_day(): void;
    finish_day_with_traffic_json(next_traffic_state: string, next_consecutive_slow: number): string;
    get_claimable_missions_count(): number;
    get_combo_multiplier(): number;
    get_daily_bills_breakdown_json(): string;
    get_daily_dividend_income(): number;
    get_daily_loan_due(): number;
    get_daily_upkeep(): number;
    get_effective_wholesale_cost(product_id: string): number;
    get_estimated_daily_net(): number;
    get_investment_portfolio_value(): number;
    get_leaderboard_json(): string;
    get_low_stock_product_ids_json(): string;
    get_max_stock(product_id: string): number;
    get_mission_progress(metric: string): number;
    get_price_demand_factor_json(product_id: string, sell_price: number): string;
    get_stall_upgrade_cost(stall_id: string): number;
    get_total_assets(): number;
    get_traffic_multiplier(): number;
    get_unresolved_events_count(): number;
    hire_partner(partner_id: string): boolean;
    mark_beat_seen(beat_id: string): void;
    mark_chapter_seen(chapter: number): void;
    constructor(saved_json?: string | null);
    order_progress_len(): number;
    order_progress_ptr(): number;
    pay_supplier_tempo(amount?: number | null): boolean;
    refresh_telemetry_now(): void;
    rename_business(name: string): void;
    repay_loan(loan_id: string): boolean;
    reset_game(): void;
    resolve_drama_event(uid: string, choice_index: number): boolean;
    resolve_plot_story(plot_id: string, choice_id: string): boolean;
    respond_to_bargain(order_id: string, action: string): boolean;
    respond_to_pengamen(action: string): boolean;
    restock_all_low(): number;
    restock_on_tempo(product_id: string, qty: number): boolean;
    restock_plot(plot_id: string, qty: number): boolean;
    restock_product(product_id: string, amount: number, silent: boolean): boolean;
    serve_order(order_id: string): boolean;
    serve_plot_customer(plot_id: string): boolean;
    serve_quick_order_json(kind: string): string;
    set_graphics_quality(quality: string): void;
    set_plot_price(plot_id: string, mult: number): boolean;
    set_product_price(product_id: string, price: number): void;
    set_session_paused(paused: boolean): void;
    set_stamina(val: number): void;
    set_work_state(next_state: string): void;
    spawn_cart_customer_json(customer_name: string, customer_type: string, max_concurrent: number, is_regular: boolean): string;
    spawn_pengamen(): void;
    /**
     * Zero-copy 60Hz tick. Returns dirty bitmask:
     * `1` = continuous HUD/telemetry tick, `2` = orders list changed,
     * `4` = full state sync needed, `8` = outbox events waiting.
     */
    step_fast(dt: number): number;
    take_consignment_pack(): boolean;
    take_events_json(): string;
    take_loan(offer_id: string): boolean;
    take_orders_json(): string;
    take_state_json(): string;
    take_sync_json(force_state: boolean): string;
    telemetry_len(): number;
    telemetry_ptr(): number;
    toggle_auto_restock(product_id: string): void;
    toggle_sound(): void;
    trade_market(asset_id: string, qty: number): boolean;
    trigger_flash_sale(): boolean;
    unlock_stall(stall_id: string): boolean;
    update_and_sync(dt: number): string;
    upgrade_property_stage(): boolean;
    upgrade_stall(stall_id: string): boolean;
}

/**
 * High-frequency 60 FPS 3D crowd, LHT vehicle traffic, APILL light & coin physics engine.
 */
export class WasmWorldSim {
    free(): void;
    [Symbol.dispose](): void;
    coins_len(): number;
    coins_ptr(): number;
    force_apill_phase(phase_code: number): void;
    constructor();
    ped_forearm_len(): number;
    ped_forearm_ptr(): number;
    ped_hair_hijab_len(): number;
    ped_hair_hijab_ptr(): number;
    ped_hair_short_len(): number;
    ped_hair_short_ptr(): number;
    ped_head_len(): number;
    ped_head_ptr(): number;
    ped_pelvis_len(): number;
    ped_pelvis_ptr(): number;
    ped_shin_len(): number;
    ped_shin_ptr(): number;
    ped_shoe_len(): number;
    ped_shoe_ptr(): number;
    ped_thigh_len(): number;
    ped_thigh_ptr(): number;
    ped_torso_len(): number;
    ped_torso_ptr(): number;
    ped_upper_arm_len(): number;
    ped_upper_arm_ptr(): number;
    set_parked_obstacle(slot: number, active: boolean, x: number, z: number, half_length: number, half_width: number): void;
    setup_qa_scenario(mode: number): void;
    spawn_coin_burst(wx: number, wy: number, wz: number, count: number): void;
    step(dt: number, elapsed: number): void;
    take_coins_dirty(): boolean;
    traffic_len(): number;
    traffic_ptr(): number;
    vehicle_boxes_len(): number;
    vehicle_boxes_ptr(): number;
    vehicles_len(): number;
    vehicles_ptr(): number;
}

export function wasm_escape_html(text: string): string;

export function wasm_format_hour(hour_float: number): string;

export function wasm_format_pct(val: number): string;

export function wasm_format_rp(amount: number, compact: boolean): string;

export function wasm_format_signed_rp(amount: number, compact: boolean): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasmgamestore_free: (a: number, b: number) => void;
    readonly __wbg_wasmworldsim_free: (a: number, b: number) => void;
    readonly wasm_escape_html: (a: number, b: number) => [number, number];
    readonly wasm_format_hour: (a: number) => [number, number];
    readonly wasm_format_pct: (a: number) => [number, number];
    readonly wasm_format_rp: (a: number, b: number) => [number, number];
    readonly wasm_format_signed_rp: (a: number, b: number) => [number, number];
    readonly wasmgamestore_add_xp: (a: number, b: number) => void;
    readonly wasmgamestore_approve_kasbon: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_assign_partner: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmgamestore_assign_plot_staff: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_buy_decor_feature: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_buy_facility: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_buy_land_plot: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_buy_or_apply_theme: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_buyout_cart: (a: number) => number;
    readonly wasmgamestore_can_take_consignment: (a: number) => number;
    readonly wasmgamestore_cancel_order_lost: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_claim_mission: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_collect_kasbon: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_complete_morning_prep: (a: number) => number;
    readonly wasmgamestore_dev_set_cash: (a: number, b: number) => void;
    readonly wasmgamestore_dev_set_unlimited_cash: (a: number, b: number) => void;
    readonly wasmgamestore_export_state_json: (a: number) => [number, number];
    readonly wasmgamestore_finish_day: (a: number) => void;
    readonly wasmgamestore_finish_day_with_traffic_json: (a: number, b: number, c: number, d: number) => [number, number];
    readonly wasmgamestore_get_claimable_missions_count: (a: number) => number;
    readonly wasmgamestore_get_combo_multiplier: (a: number) => number;
    readonly wasmgamestore_get_daily_bills_breakdown_json: (a: number) => [number, number];
    readonly wasmgamestore_get_daily_dividend_income: (a: number) => number;
    readonly wasmgamestore_get_daily_loan_due: (a: number) => number;
    readonly wasmgamestore_get_daily_upkeep: (a: number) => number;
    readonly wasmgamestore_get_effective_wholesale_cost: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_get_estimated_daily_net: (a: number) => number;
    readonly wasmgamestore_get_investment_portfolio_value: (a: number) => number;
    readonly wasmgamestore_get_leaderboard_json: (a: number) => [number, number];
    readonly wasmgamestore_get_low_stock_product_ids_json: (a: number) => [number, number];
    readonly wasmgamestore_get_max_stock: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_get_mission_progress: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_get_price_demand_factor_json: (a: number, b: number, c: number, d: number) => [number, number];
    readonly wasmgamestore_get_stall_upgrade_cost: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_get_total_assets: (a: number) => number;
    readonly wasmgamestore_get_traffic_multiplier: (a: number) => number;
    readonly wasmgamestore_get_unresolved_events_count: (a: number) => number;
    readonly wasmgamestore_hire_partner: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_mark_beat_seen: (a: number, b: number, c: number) => void;
    readonly wasmgamestore_mark_chapter_seen: (a: number, b: number) => void;
    readonly wasmgamestore_new: (a: number, b: number) => number;
    readonly wasmgamestore_order_progress_len: (a: number) => number;
    readonly wasmgamestore_order_progress_ptr: (a: number) => number;
    readonly wasmgamestore_pay_supplier_tempo: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_refresh_telemetry_now: (a: number) => void;
    readonly wasmgamestore_rename_business: (a: number, b: number, c: number) => void;
    readonly wasmgamestore_repay_loan: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_reset_game: (a: number) => void;
    readonly wasmgamestore_resolve_drama_event: (a: number, b: number, c: number, d: number) => number;
    readonly wasmgamestore_resolve_plot_story: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmgamestore_respond_to_bargain: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmgamestore_respond_to_pengamen: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_restock_all_low: (a: number) => number;
    readonly wasmgamestore_restock_on_tempo: (a: number, b: number, c: number, d: number) => number;
    readonly wasmgamestore_restock_plot: (a: number, b: number, c: number, d: number) => number;
    readonly wasmgamestore_restock_product: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmgamestore_serve_order: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_serve_plot_customer: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_serve_quick_order_json: (a: number, b: number, c: number) => [number, number];
    readonly wasmgamestore_set_graphics_quality: (a: number, b: number, c: number) => void;
    readonly wasmgamestore_set_plot_price: (a: number, b: number, c: number, d: number) => number;
    readonly wasmgamestore_set_product_price: (a: number, b: number, c: number, d: number) => void;
    readonly wasmgamestore_set_session_paused: (a: number, b: number) => void;
    readonly wasmgamestore_set_stamina: (a: number, b: number) => void;
    readonly wasmgamestore_set_work_state: (a: number, b: number, c: number) => void;
    readonly wasmgamestore_spawn_cart_customer_json: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly wasmgamestore_spawn_pengamen: (a: number) => void;
    readonly wasmgamestore_step_fast: (a: number, b: number) => number;
    readonly wasmgamestore_take_consignment_pack: (a: number) => number;
    readonly wasmgamestore_take_events_json: (a: number) => [number, number];
    readonly wasmgamestore_take_loan: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_take_orders_json: (a: number) => [number, number];
    readonly wasmgamestore_take_state_json: (a: number) => [number, number];
    readonly wasmgamestore_take_sync_json: (a: number, b: number) => [number, number];
    readonly wasmgamestore_telemetry_len: (a: number) => number;
    readonly wasmgamestore_telemetry_ptr: (a: number) => number;
    readonly wasmgamestore_toggle_auto_restock: (a: number, b: number, c: number) => void;
    readonly wasmgamestore_toggle_sound: (a: number) => void;
    readonly wasmgamestore_trade_market: (a: number, b: number, c: number, d: number) => number;
    readonly wasmgamestore_trigger_flash_sale: (a: number) => number;
    readonly wasmgamestore_unlock_stall: (a: number, b: number, c: number) => number;
    readonly wasmgamestore_update_and_sync: (a: number, b: number) => [number, number];
    readonly wasmgamestore_upgrade_property_stage: (a: number) => number;
    readonly wasmgamestore_upgrade_stall: (a: number, b: number, c: number) => number;
    readonly wasmworldsim_coins_len: (a: number) => number;
    readonly wasmworldsim_coins_ptr: (a: number) => number;
    readonly wasmworldsim_force_apill_phase: (a: number, b: number) => void;
    readonly wasmworldsim_new: () => number;
    readonly wasmworldsim_ped_forearm_len: (a: number) => number;
    readonly wasmworldsim_ped_forearm_ptr: (a: number) => number;
    readonly wasmworldsim_ped_hair_hijab_len: (a: number) => number;
    readonly wasmworldsim_ped_hair_hijab_ptr: (a: number) => number;
    readonly wasmworldsim_ped_hair_short_len: (a: number) => number;
    readonly wasmworldsim_ped_hair_short_ptr: (a: number) => number;
    readonly wasmworldsim_ped_head_len: (a: number) => number;
    readonly wasmworldsim_ped_head_ptr: (a: number) => number;
    readonly wasmworldsim_ped_pelvis_len: (a: number) => number;
    readonly wasmworldsim_ped_pelvis_ptr: (a: number) => number;
    readonly wasmworldsim_ped_shin_len: (a: number) => number;
    readonly wasmworldsim_ped_shin_ptr: (a: number) => number;
    readonly wasmworldsim_ped_shoe_len: (a: number) => number;
    readonly wasmworldsim_ped_shoe_ptr: (a: number) => number;
    readonly wasmworldsim_ped_thigh_len: (a: number) => number;
    readonly wasmworldsim_ped_thigh_ptr: (a: number) => number;
    readonly wasmworldsim_ped_torso_len: (a: number) => number;
    readonly wasmworldsim_ped_torso_ptr: (a: number) => number;
    readonly wasmworldsim_ped_upper_arm_len: (a: number) => number;
    readonly wasmworldsim_ped_upper_arm_ptr: (a: number) => number;
    readonly wasmworldsim_set_parked_obstacle: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmworldsim_setup_qa_scenario: (a: number, b: number) => void;
    readonly wasmworldsim_spawn_coin_burst: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmworldsim_step: (a: number, b: number, c: number) => void;
    readonly wasmworldsim_take_coins_dirty: (a: number) => number;
    readonly wasmworldsim_traffic_len: (a: number) => number;
    readonly wasmworldsim_traffic_ptr: (a: number) => number;
    readonly wasmworldsim_vehicle_boxes_len: (a: number) => number;
    readonly wasmworldsim_vehicle_boxes_ptr: (a: number) => number;
    readonly wasmworldsim_vehicles_len: (a: number) => number;
    readonly wasmworldsim_vehicles_ptr: (a: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
