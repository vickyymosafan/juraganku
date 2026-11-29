//! JS bindings for `src/ui/`: generated from the signatures in `port.rs` by rust-anything.
//! Regenerate with `rust-anything refresh` after changing them.

pub mod port;

#[cfg(feature = "napi")]
use napi_derive::napi;

#[cfg(feature = "napi")]
pub mod wire;

#[cfg(feature = "napi")]
#[allow(unused_imports)]
use serde_json::Value;
#[cfg(feature = "napi")]
pub mod utf16;

#[cfg(feature = "napi")]
fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    payload
        .downcast_ref::<&str>()
        .map(|s| (*s).to_string())
        .or_else(|| payload.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "unknown panic".into())
}

#[cfg(feature = "napi")]
#[allow(dead_code)]
fn run<T>(f: impl FnOnce() -> Result<T, String>) -> napi::Result<T> {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(result) => result.map_err(napi::Error::from_reason),
        Err(payload) => Err(napi::Error::from_reason(format!(
            "Rust panic: {}",
            panic_message(&*payload)
        ))),
    }
}

/// `formatRp`.
#[cfg(feature = "napi")]
#[napi(js_name = "formatRp")]
pub fn format_rp(amount: f64, compact: Option<bool>) -> napi::Result<String> {
    run(move || {
        let out = port::format_rp(amount, compact)?;
        Ok(out)
    })
}

/// `formatHour`.
#[cfg(feature = "napi")]
#[napi(js_name = "formatHour")]
pub fn format_hour(hour_float: f64) -> napi::Result<String> {
    run(move || {
        let out = port::format_hour(hour_float)?;
        Ok(out)
    })
}

/// `formatSignedRp`.
#[cfg(feature = "napi")]
#[napi(js_name = "formatSignedRp")]
pub fn format_signed_rp(amount: f64, compact: Option<bool>) -> napi::Result<String> {
    run(move || {
        let out = port::format_signed_rp(amount, compact)?;
        Ok(out)
    })
}

/// `formatPct`.
#[cfg(feature = "napi")]
#[napi(js_name = "formatPct")]
pub fn format_pct(val: f64) -> napi::Result<String> {
    run(move || {
        let out = port::format_pct(val)?;
        Ok(out)
    })
}

/// `escapeHtml`.
#[cfg(feature = "napi")]
#[napi(js_name = "escapeHtml")]
pub fn escape_html(text: String) -> napi::Result<String> {
    run(move || {
        let out = port::escape_html(text)?;
        Ok(out)
    })
}

// ---- the binary wire ------------------------------------------------------------------------

#[cfg(feature = "napi")]
type WireBuffers = (
    napi::bindgen_prelude::Uint8Array,
    napi::bindgen_prelude::Uint8Array,
    napi::bindgen_prelude::Uint32Array,
);

#[cfg(feature = "napi")]
thread_local! {
    static WIRE: std::cell::RefCell<Option<WireBuffers>> = const { std::cell::RefCell::new(None) };
    static PENDING: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) };
    static SCRATCH: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// Registers the argument, result and argument-length buffers `index.cjs` uses.
#[cfg(feature = "napi")]
#[napi(js_name = "rustAnythingWireInit")]
pub fn rust_anything_wire_init(
    input: napi::bindgen_prelude::Uint8Array,
    output: napi::bindgen_prelude::Uint8Array,
    len: napi::bindgen_prelude::Uint32Array,
) {
    WIRE.with(|w| *w.borrow_mut() = Some((input, output, len)));
}

/// Copies a result that did not fit into the (now larger) result buffer.
#[cfg(feature = "napi")]
#[napi(js_name = "rustAnythingWireFlush")]
pub fn rust_anything_wire_flush() -> f64 {
    let bytes = PENDING.with(|p| std::mem::take(&mut *p.borrow_mut()));
    WIRE.with(|w| {
        let mut w = w.borrow_mut();
        let Some((_, output, _)) = w.as_mut() else {
            return -1.0;
        };
        // SAFETY: the call is synchronous; JS does not touch `output` until it returns.
        let out = unsafe { output.as_mut() };
        let n = bytes.len().min(out.len());
        out[..n].copy_from_slice(&bytes[..n]);
        n as f64
    })
}

/// Reads the argument bytes (`wLen[0]` of them), runs `f`, and writes its result; a negative
/// return is the size of a result that did not fit, kept for `rustAnythingWireFlush`.
#[cfg(feature = "napi")]
fn wire_io(
    f: impl FnOnce(&mut wire::Reader, &mut wire::Writer) -> Result<(), String>,
) -> napi::Result<f64> {
    WIRE.with(|cell| {
        let mut guard = cell.borrow_mut();
        let Some((input, output, len)) = guard.as_mut() else {
            return Err(napi::Error::from_reason(
                "rust-anything: the wire buffers are not registered",
            ));
        };
        let len = (len.first().copied().unwrap_or(0) as usize).min(input.len());
        let mut w = wire::Writer(SCRATCH.with(|s| std::mem::take(&mut *s.borrow_mut())));
        w.0.clear();
        let result = run(|| f(&mut wire::Reader::new(&input[..len]), &mut w));
        let keep = |w: wire::Writer| SCRATCH.with(|s| *s.borrow_mut() = w.0);
        match result {
            // A result of another shape than the TS type: JS runs the call through JSON.
            Err(e) if e.reason.starts_with(wire::MISMATCH) => {
                keep(w);
                return Ok(f64::NAN);
            }
            Err(e) => {
                keep(w);
                let mut m = wire::Writer::default();
                m.string16(&e.reason);
                // SAFETY: the call is synchronous; JS does not touch `output` until it returns.
                let out = unsafe { output.as_mut() };
                if m.0.len() > out.len() {
                    return Err(e);
                }
                out[..m.0.len()].copy_from_slice(&m.0);
                return Ok(f64::INFINITY);
            }
            Ok(()) => {}
        }
        // SAFETY: the call is synchronous; JS does not touch `output` until it returns.
        let out = unsafe { output.as_mut() };
        let n = w.0.len();
        if n > out.len() {
            PENDING.with(|p| *p.borrow_mut() = w.0);
            return Ok(-(n as f64));
        }
        out[..n].copy_from_slice(&w.0);
        keep(w);
        Ok(n as f64)
    })
}

/// `formatRp` over the binary wire.
#[cfg(feature = "napi")]
#[napi(js_name = "formatRpWire")]
pub fn format_rp_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let amount: f64 = r.f64()?;
        let compact: Option<bool> = r.opt_js(|r| r.bool())?;
        let out = &port::format_rp(amount, compact)?;
        w.string16(out);
        Ok(())
    })
}

/// `formatHour` over the binary wire.
#[cfg(feature = "napi")]
#[napi(js_name = "formatHourWire")]
pub fn format_hour_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let hour_float: f64 = r.f64()?;
        let out = &port::format_hour(hour_float)?;
        w.string16(out);
        Ok(())
    })
}

/// `formatSignedRp` over the binary wire.
#[cfg(feature = "napi")]
#[napi(js_name = "formatSignedRpWire")]
pub fn format_signed_rp_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let amount: f64 = r.f64()?;
        let compact: Option<bool> = r.opt_js(|r| r.bool())?;
        let out = &port::format_signed_rp(amount, compact)?;
        w.string16(out);
        Ok(())
    })
}

/// `formatPct` over the binary wire.
#[cfg(feature = "napi")]
#[napi(js_name = "formatPctWire")]
pub fn format_pct_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let val: f64 = r.f64()?;
        let out = &port::format_pct(val)?;
        w.string16(out);
        Ok(())
    })
}

/// `escapeHtml` over the binary wire.
#[cfg(feature = "napi")]
#[napi(js_name = "escapeHtmlWire")]
pub fn escape_html_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let text: String = r.string16()?;
        let out = &port::escape_html(text)?;
        w.string16(out);
        Ok(())
    })
}
