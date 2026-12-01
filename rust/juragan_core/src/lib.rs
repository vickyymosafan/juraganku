//! Pure Rust simulation, catalog, and economic engine for *Juragan Kawasan 3D*.

#![forbid(unsafe_code)]

pub mod catalog;
pub mod store;
pub mod types;
pub mod world_sim;

pub use format_rs::port::{escape_html, format_hour, format_pct, format_rp, format_signed_rp};
pub use store::GameStore;
pub use types::*;
