/* @ts-self-types="./juragan_web_wasm.d.ts" */

export class WasmGameStore {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmGameStoreFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmgamestore_free(ptr, 0);
    }
    /**
     * @param {number} amount
     */
    add_xp(amount) {
        wasm.wasmgamestore_add_xp(this.__wbg_ptr, amount);
    }
    /**
     * @param {string} order_id
     * @returns {boolean}
     */
    approve_kasbon(order_id) {
        const ptr0 = passStringToWasm0(order_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_approve_kasbon(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} partner_id
     * @param {string | null} [stall_id]
     */
    assign_partner(partner_id, stall_id) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(partner_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = isLikeNone(stall_id) ? 0 : passStringToWasm0(stall_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmgamestore_assign_partner(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {string} plot_id
     * @returns {boolean}
     */
    assign_plot_staff(plot_id) {
        const ptr0 = passStringToWasm0(plot_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_assign_plot_staff(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} feature
     * @returns {boolean}
     */
    buy_decor_feature(feature) {
        const ptr0 = passStringToWasm0(feature, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_buy_decor_feature(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} facility_id
     * @returns {boolean}
     */
    buy_facility(facility_id) {
        const ptr0 = passStringToWasm0(facility_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_buy_facility(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} plot_id
     * @returns {boolean}
     */
    buy_land_plot(plot_id) {
        const ptr0 = passStringToWasm0(plot_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_buy_land_plot(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} theme_id
     * @returns {boolean}
     */
    buy_or_apply_theme(theme_id) {
        const ptr0 = passStringToWasm0(theme_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_buy_or_apply_theme(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @returns {boolean}
     */
    buyout_cart() {
        const ret = wasm.wasmgamestore_buyout_cart(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {boolean}
     */
    can_take_consignment() {
        const ret = wasm.wasmgamestore_can_take_consignment(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @param {string} order_id
     * @returns {boolean}
     */
    cancel_order_lost(order_id) {
        const ptr0 = passStringToWasm0(order_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_cancel_order_lost(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} mission_id
     * @returns {boolean}
     */
    claim_mission(mission_id) {
        const ptr0 = passStringToWasm0(mission_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_claim_mission(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} entry_id
     * @returns {boolean}
     */
    collect_kasbon(entry_id) {
        const ptr0 = passStringToWasm0(entry_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_collect_kasbon(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    complete_morning_prep() {
        const ret = wasm.wasmgamestore_complete_morning_prep(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} amount
     */
    dev_set_cash(amount) {
        wasm.wasmgamestore_dev_set_cash(this.__wbg_ptr, amount);
    }
    /**
     * @param {boolean} enabled
     */
    dev_set_unlimited_cash(enabled) {
        wasm.wasmgamestore_dev_set_unlimited_cash(this.__wbg_ptr, enabled);
    }
    /**
     * @returns {string}
     */
    export_state_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_export_state_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    finish_day() {
        wasm.wasmgamestore_finish_day(this.__wbg_ptr);
    }
    /**
     * @param {string} next_traffic_state
     * @param {number} next_consecutive_slow
     * @returns {string}
     */
    finish_day_with_traffic_json(next_traffic_state, next_consecutive_slow) {
        let deferred3_0;
        let deferred3_1;
        try {
            const val2 = +next_consecutive_slow;
            const ptr0 = passStringToWasm0(next_traffic_state, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len0 = WASM_VECTOR_LEN;
            const ret = wasm.wasmgamestore_finish_day_with_traffic_json(this.__wbg_ptr, ptr0, len0, val2);
            deferred3_0 = ret[0];
            deferred3_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    get_claimable_missions_count() {
        const ret = wasm.wasmgamestore_get_claimable_missions_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    get_combo_multiplier() {
        const ret = wasm.wasmgamestore_get_combo_multiplier(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    get_daily_bills_breakdown_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_get_daily_bills_breakdown_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    get_daily_dividend_income() {
        const ret = wasm.wasmgamestore_get_daily_dividend_income(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_daily_loan_due() {
        const ret = wasm.wasmgamestore_get_daily_loan_due(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_daily_upkeep() {
        const ret = wasm.wasmgamestore_get_daily_upkeep(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} product_id
     * @returns {number}
     */
    get_effective_wholesale_cost(product_id) {
        const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_get_effective_wholesale_cost(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_estimated_daily_net() {
        const ret = wasm.wasmgamestore_get_estimated_daily_net(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_investment_portfolio_value() {
        const ret = wasm.wasmgamestore_get_investment_portfolio_value(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    get_leaderboard_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_get_leaderboard_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {string}
     */
    get_low_stock_product_ids_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_get_low_stock_product_ids_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} product_id
     * @returns {number}
     */
    get_max_stock(product_id) {
        const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_get_max_stock(this.__wbg_ptr, ptr0, len0);
        return ret >>> 0;
    }
    /**
     * @param {string} metric
     * @returns {number}
     */
    get_mission_progress(metric) {
        const ptr0 = passStringToWasm0(metric, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_get_mission_progress(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @param {string} product_id
     * @param {number} sell_price
     * @returns {string}
     */
    get_price_demand_factor_json(product_id, sell_price) {
        let deferred3_0;
        let deferred3_1;
        try {
            const val2 = +sell_price;
            const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len0 = WASM_VECTOR_LEN;
            const ret = wasm.wasmgamestore_get_price_demand_factor_json(this.__wbg_ptr, ptr0, len0, val2);
            deferred3_0 = ret[0];
            deferred3_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
        }
    }
    /**
     * @param {string} stall_id
     * @returns {number}
     */
    get_stall_upgrade_cost(stall_id) {
        const ptr0 = passStringToWasm0(stall_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_get_stall_upgrade_cost(this.__wbg_ptr, ptr0, len0);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_total_assets() {
        const ret = wasm.wasmgamestore_get_total_assets(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_traffic_multiplier() {
        const ret = wasm.wasmgamestore_get_traffic_multiplier(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    get_unresolved_events_count() {
        const ret = wasm.wasmgamestore_get_unresolved_events_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {string} partner_id
     * @returns {boolean}
     */
    hire_partner(partner_id) {
        const ptr0 = passStringToWasm0(partner_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_hire_partner(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} beat_id
     */
    mark_beat_seen(beat_id) {
        const ptr0 = passStringToWasm0(beat_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgamestore_mark_beat_seen(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} chapter
     */
    mark_chapter_seen(chapter) {
        wasm.wasmgamestore_mark_chapter_seen(this.__wbg_ptr, chapter);
    }
    /**
     * @param {string | null} [saved_json]
     */
    constructor(saved_json) {
        var ptr0 = isLikeNone(saved_json) ? 0 : passStringToWasm0(saved_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_new(ptr0, len0);
        this.__wbg_ptr = ret;
        WasmGameStoreFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    order_progress_len() {
        const ret = wasm.wasmgamestore_order_progress_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    order_progress_ptr() {
        const ret = wasm.wasmgamestore_order_progress_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number | null} [amount]
     * @returns {boolean}
     */
    pay_supplier_tempo(amount) {
        const ret = wasm.wasmgamestore_pay_supplier_tempo(this.__wbg_ptr, !isLikeNone(amount), isLikeNone(amount) ? 0 : amount);
        return ret !== 0;
    }
    refresh_telemetry_now() {
        wasm.wasmgamestore_refresh_telemetry_now(this.__wbg_ptr);
    }
    /**
     * @param {string} name
     */
    rename_business(name) {
        const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgamestore_rename_business(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {string} loan_id
     * @returns {boolean}
     */
    repay_loan(loan_id) {
        const ptr0 = passStringToWasm0(loan_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_repay_loan(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    reset_game() {
        wasm.wasmgamestore_reset_game(this.__wbg_ptr);
    }
    /**
     * @param {string} uid
     * @param {number} choice_index
     * @returns {boolean}
     */
    resolve_drama_event(uid, choice_index) {
        const val2 = +choice_index;
        const ptr0 = passStringToWasm0(uid, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_resolve_drama_event(this.__wbg_ptr, ptr0, len0, val2);
        return ret !== 0;
    }
    /**
     * @param {string} plot_id
     * @param {string} choice_id
     * @returns {boolean}
     */
    resolve_plot_story(plot_id, choice_id) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(plot_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(choice_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmgamestore_resolve_plot_story(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret !== 0;
    }
    /**
     * @param {string} order_id
     * @param {string} action
     * @returns {boolean}
     */
    respond_to_bargain(order_id, action) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(order_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(action, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmgamestore_respond_to_bargain(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret !== 0;
    }
    /**
     * @param {string} action
     * @returns {boolean}
     */
    respond_to_pengamen(action) {
        const ptr0 = passStringToWasm0(action, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_respond_to_pengamen(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    restock_all_low() {
        const ret = wasm.wasmgamestore_restock_all_low(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {string} product_id
     * @param {number} qty
     * @returns {boolean}
     */
    restock_on_tempo(product_id, qty) {
        const val2 = +qty;
        const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_restock_on_tempo(this.__wbg_ptr, ptr0, len0, val2);
        return ret !== 0;
    }
    /**
     * @param {string} plot_id
     * @param {number} qty
     * @returns {boolean}
     */
    restock_plot(plot_id, qty) {
        const val2 = +qty;
        const ptr0 = passStringToWasm0(plot_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_restock_plot(this.__wbg_ptr, ptr0, len0, val2);
        return ret !== 0;
    }
    /**
     * @param {string} product_id
     * @param {number} amount
     * @param {boolean} silent
     * @returns {boolean}
     */
    restock_product(product_id, amount, silent) {
        const val2 = +amount;
        const val3 = +silent;
        const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_restock_product(this.__wbg_ptr, ptr0, len0, val2, val3);
        return ret !== 0;
    }
    /**
     * @param {string} order_id
     * @returns {boolean}
     */
    serve_order(order_id) {
        const ptr0 = passStringToWasm0(order_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_serve_order(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} plot_id
     * @returns {boolean}
     */
    serve_plot_customer(plot_id) {
        const ptr0 = passStringToWasm0(plot_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_serve_plot_customer(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {string} kind
     * @returns {string}
     */
    serve_quick_order_json(kind) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            const len0 = WASM_VECTOR_LEN;
            const ret = wasm.wasmgamestore_serve_quick_order_json(this.__wbg_ptr, ptr0, len0);
            deferred2_0 = ret[0];
            deferred2_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * @param {string} quality
     */
    set_graphics_quality(quality) {
        const ptr0 = passStringToWasm0(quality, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgamestore_set_graphics_quality(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {string} plot_id
     * @param {number} mult
     * @returns {boolean}
     */
    set_plot_price(plot_id, mult) {
        const val2 = +mult;
        const ptr0 = passStringToWasm0(plot_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_set_plot_price(this.__wbg_ptr, ptr0, len0, val2);
        return ret !== 0;
    }
    /**
     * @param {string} product_id
     * @param {number} price
     */
    set_product_price(product_id, price) {
        const val2 = +price;
        const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgamestore_set_product_price(this.__wbg_ptr, ptr0, len0, val2);
    }
    /**
     * @param {boolean} paused
     */
    set_session_paused(paused) {
        wasm.wasmgamestore_set_session_paused(this.__wbg_ptr, paused);
    }
    /**
     * @param {number} val
     */
    set_stamina(val) {
        wasm.wasmgamestore_set_stamina(this.__wbg_ptr, val);
    }
    /**
     * @param {string} next_state
     */
    set_work_state(next_state) {
        const ptr0 = passStringToWasm0(next_state, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgamestore_set_work_state(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {string} customer_name
     * @param {string} customer_type
     * @param {number} max_concurrent
     * @param {boolean} is_regular
     * @returns {string}
     */
    spawn_cart_customer_json(customer_name, customer_type, max_concurrent, is_regular) {
        let deferred5_0;
        let deferred5_1;
        try {
            const val3 = +max_concurrent;
            const val4 = +is_regular;
            let ptr0, len0, ptr1, len1;
            try {
                ptr0 = passStringToWasm0(customer_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
                len0 = WASM_VECTOR_LEN;
                ptr1 = passStringToWasm0(customer_type, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
                len1 = WASM_VECTOR_LEN;
            } catch (e) {
                if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
                if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
                throw e;
            }
            const ret = wasm.wasmgamestore_spawn_cart_customer_json(this.__wbg_ptr, ptr0, len0, ptr1, len1, val3, val4);
            deferred5_0 = ret[0];
            deferred5_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
        }
    }
    spawn_pengamen() {
        wasm.wasmgamestore_spawn_pengamen(this.__wbg_ptr);
    }
    /**
     * Zero-copy 60Hz tick. Returns dirty bitmask:
     * `1` = continuous HUD/telemetry tick, `2` = orders list changed,
     * `4` = full state sync needed, `8` = outbox events waiting.
     * @param {number} dt
     * @returns {number}
     */
    step_fast(dt) {
        const ret = wasm.wasmgamestore_step_fast(this.__wbg_ptr, dt);
        return ret >>> 0;
    }
    /**
     * @returns {boolean}
     */
    take_consignment_pack() {
        const ret = wasm.wasmgamestore_take_consignment_pack(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {string}
     */
    take_events_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_take_events_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} offer_id
     * @returns {boolean}
     */
    take_loan(offer_id) {
        const ptr0 = passStringToWasm0(offer_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_take_loan(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @returns {string}
     */
    take_orders_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_take_orders_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {string}
     */
    take_state_json() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_take_state_json(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {boolean} force_state
     * @returns {string}
     */
    take_sync_json(force_state) {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_take_sync_json(this.__wbg_ptr, force_state);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    telemetry_len() {
        const ret = wasm.wasmgamestore_telemetry_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    telemetry_ptr() {
        const ret = wasm.wasmgamestore_telemetry_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {string} product_id
     */
    toggle_auto_restock(product_id) {
        const ptr0 = passStringToWasm0(product_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgamestore_toggle_auto_restock(this.__wbg_ptr, ptr0, len0);
    }
    toggle_sound() {
        wasm.wasmgamestore_toggle_sound(this.__wbg_ptr);
    }
    /**
     * @param {string} asset_id
     * @param {number} qty
     * @returns {boolean}
     */
    trade_market(asset_id, qty) {
        const val2 = +qty;
        const ptr0 = passStringToWasm0(asset_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_trade_market(this.__wbg_ptr, ptr0, len0, val2);
        return ret !== 0;
    }
    /**
     * @returns {boolean}
     */
    trigger_flash_sale() {
        const ret = wasm.wasmgamestore_trigger_flash_sale(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @param {string} stall_id
     * @returns {boolean}
     */
    unlock_stall(stall_id) {
        const ptr0 = passStringToWasm0(stall_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_unlock_stall(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {number} dt
     * @returns {string}
     */
    update_and_sync(dt) {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgamestore_update_and_sync(this.__wbg_ptr, dt);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {boolean}
     */
    upgrade_property_stage() {
        const ret = wasm.wasmgamestore_upgrade_property_stage(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @param {string} stall_id
     * @returns {boolean}
     */
    upgrade_stall(stall_id) {
        const ptr0 = passStringToWasm0(stall_id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgamestore_upgrade_stall(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
}
if (Symbol.dispose) WasmGameStore.prototype[Symbol.dispose] = WasmGameStore.prototype.free;

/**
 * High-frequency 60 FPS 3D crowd, LHT vehicle traffic, APILL light & coin physics engine.
 */
export class WasmWorldSim {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmWorldSimFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmworldsim_free(ptr, 0);
    }
    /**
     * @returns {number}
     */
    coins_len() {
        const ret = wasm.wasmworldsim_coins_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    coins_ptr() {
        const ret = wasm.wasmworldsim_coins_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} phase_code
     */
    force_apill_phase(phase_code) {
        wasm.wasmworldsim_force_apill_phase(this.__wbg_ptr, phase_code);
    }
    constructor() {
        const ret = wasm.wasmworldsim_new();
        this.__wbg_ptr = ret;
        WasmWorldSimFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    ped_forearm_len() {
        const ret = wasm.wasmworldsim_ped_forearm_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_forearm_ptr() {
        const ret = wasm.wasmworldsim_ped_forearm_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_hair_hijab_len() {
        const ret = wasm.wasmworldsim_ped_hair_hijab_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_hair_hijab_ptr() {
        const ret = wasm.wasmworldsim_ped_hair_hijab_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_hair_short_len() {
        const ret = wasm.wasmworldsim_ped_hair_short_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_hair_short_ptr() {
        const ret = wasm.wasmworldsim_ped_hair_short_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_head_len() {
        const ret = wasm.wasmworldsim_ped_head_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_head_ptr() {
        const ret = wasm.wasmworldsim_ped_head_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_pelvis_len() {
        const ret = wasm.wasmworldsim_ped_pelvis_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_pelvis_ptr() {
        const ret = wasm.wasmworldsim_ped_pelvis_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_shin_len() {
        const ret = wasm.wasmworldsim_ped_shin_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_shin_ptr() {
        const ret = wasm.wasmworldsim_ped_shin_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_shoe_len() {
        const ret = wasm.wasmworldsim_ped_shoe_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_shoe_ptr() {
        const ret = wasm.wasmworldsim_ped_shoe_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_thigh_len() {
        const ret = wasm.wasmworldsim_ped_thigh_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_thigh_ptr() {
        const ret = wasm.wasmworldsim_ped_thigh_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_torso_len() {
        const ret = wasm.wasmworldsim_ped_torso_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_torso_ptr() {
        const ret = wasm.wasmworldsim_ped_torso_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_upper_arm_len() {
        const ret = wasm.wasmworldsim_ped_upper_arm_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    ped_upper_arm_ptr() {
        const ret = wasm.wasmworldsim_ped_upper_arm_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} slot
     * @param {boolean} active
     * @param {number} x
     * @param {number} z
     * @param {number} half_length
     * @param {number} half_width
     */
    set_parked_obstacle(slot, active, x, z, half_length, half_width) {
        wasm.wasmworldsim_set_parked_obstacle(this.__wbg_ptr, slot, active, x, z, half_length, half_width);
    }
    /**
     * @param {number} mode
     */
    setup_qa_scenario(mode) {
        wasm.wasmworldsim_setup_qa_scenario(this.__wbg_ptr, mode);
    }
    /**
     * @param {number} wx
     * @param {number} wy
     * @param {number} wz
     * @param {number} count
     */
    spawn_coin_burst(wx, wy, wz, count) {
        wasm.wasmworldsim_spawn_coin_burst(this.__wbg_ptr, wx, wy, wz, count);
    }
    /**
     * @param {number} dt
     * @param {number} elapsed
     */
    step(dt, elapsed) {
        wasm.wasmworldsim_step(this.__wbg_ptr, dt, elapsed);
    }
    /**
     * @returns {boolean}
     */
    take_coins_dirty() {
        const ret = wasm.wasmworldsim_take_coins_dirty(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    traffic_len() {
        const ret = wasm.wasmworldsim_traffic_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    traffic_ptr() {
        const ret = wasm.wasmworldsim_traffic_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    vehicle_boxes_len() {
        const ret = wasm.wasmworldsim_vehicle_boxes_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    vehicle_boxes_ptr() {
        const ret = wasm.wasmworldsim_vehicle_boxes_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    vehicles_len() {
        const ret = wasm.wasmworldsim_vehicles_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    vehicles_ptr() {
        const ret = wasm.wasmworldsim_vehicles_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
}
if (Symbol.dispose) WasmWorldSim.prototype[Symbol.dispose] = WasmWorldSim.prototype.free;

/**
 * @param {string} text
 * @returns {string}
 */
export function wasm_escape_html(text) {
    let deferred2_0;
    let deferred2_1;
    try {
        const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasm_escape_html(ptr0, len0);
        deferred2_0 = ret[0];
        deferred2_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
    }
}

/**
 * @param {number} hour_float
 * @returns {string}
 */
export function wasm_format_hour(hour_float) {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.wasm_format_hour(hour_float);
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

/**
 * @param {number} val
 * @returns {string}
 */
export function wasm_format_pct(val) {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.wasm_format_pct(val);
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

/**
 * @param {number} amount
 * @param {boolean} compact
 * @returns {string}
 */
export function wasm_format_rp(amount, compact) {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.wasm_format_rp(amount, compact);
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

/**
 * @param {number} amount
 * @param {boolean} compact
 * @returns {string}
 */
export function wasm_format_signed_rp(amount, compact) {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.wasm_format_signed_rp(amount, compact);
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_now_463ac581d2fc7ea3: function() {
            const ret = Date.now();
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./juragan_web_wasm_bg.js": import0,
    };
}

const WasmGameStoreFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmgamestore_free(ptr, 1));
const WasmWorldSimFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmworldsim_free(ptr, 1));

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('juragan_web_wasm_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
