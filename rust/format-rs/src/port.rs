//! The Rust port of `src/ui/` (`src/ui/format.ts`).

#![forbid(unsafe_code)]

fn js_round(x: f64) -> f64 {
    if x.is_nan() || x.is_infinite() || x == 0.0 {
        return x;
    }
    if x.abs() >= 4_503_599_627_370_496.0 {
        return x;
    }
    let t = x.trunc();
    let frac = x - t;
    if x >= 0.0 {
        if frac >= 0.5 { t + 1.0 } else { t }
    } else if x >= -0.5 {
        -0.0
    } else if frac < -0.5 {
        t - 1.0
    } else {
        t
    }
}

fn format_digits_with_dots(digits: &str) -> String {
    let bytes = digits.as_bytes();
    let len = bytes.len();
    let mut out = String::with_capacity(len + len / 3);
    for (i, &b) in bytes.iter().enumerate() {
        if i > 0 && (len - i).is_multiple_of(3) {
            out.push('.');
        }
        out.push(b as char);
    }
    out
}

fn format_id_integer(abs: f64) -> String {
    if abs.is_nan() {
        return "NaN".to_string();
    }
    if abs.is_infinite() {
        return "∞".to_string();
    }
    if abs < 3.4e38 {
        #[expect(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "abs is finite, non-negative, and guarded < 3.4e38 so u128 fits without wrap"
        )]
        let int_val = abs as u128;
        return format_digits_with_dots(&int_val.to_string());
    }
    // Large finite IEEE-754 integers (>= 3.4e38): format shortest decimal via Rust scientific notation
    // matching V8/ICU decimal digit count padded with trailing zeros.
    let sci = format!("{abs:e}");
    if let Some((mantissa, exp_str)) = sci.split_once('e') {
        let clean = mantissa.replace('.', "");
        let exp: usize = exp_str.parse().unwrap_or(0);
        let mut digits = clean;
        if digits.len() <= exp + 1 {
            digits.push_str(&"0".repeat(exp + 1 - digits.len()));
        } else {
            digits.truncate(exp + 1);
        }
        return format_digits_with_dots(&digits);
    }
    sci
}

fn js_to_fixed_plain(val: f64, digits: usize) -> String {
    if val.is_nan() {
        return "NaN".to_string();
    }
    if val.is_infinite() {
        return if val.is_sign_negative() {
            "-Infinity".to_string()
        } else {
            "Infinity".to_string()
        };
    }
    if val.abs() >= 1e21 {
        return js_number_to_string(val);
    }
    let clean = if val == 0.0 { 0.0 } else { val };
    format!("{clean:.digits$}")
}

fn js_number_to_string(val: f64) -> String {
    if val.is_nan() {
        return "NaN".to_string();
    }
    if val.is_infinite() {
        return if val.is_sign_negative() {
            "-Infinity".to_string()
        } else {
            "Infinity".to_string()
        };
    }
    if val == 0.0 {
        return "0".to_string();
    }
    let abs = val.abs();
    if abs >= 1e21 {
        let sci = format!("{abs:e}");
        let formatted = if let Some((m, e)) = sci.split_once('e') {
            let exp: i32 = e.parse().unwrap_or(0);
            format!("{m}e{:+}", exp)
        } else {
            sci
        };
        return if val < 0.0 {
            format!("-{formatted}")
        } else {
            formatted
        };
    }
    format!("{val}")
}

/// Port of `formatRp` (`src/ui/format.ts:1`).
pub fn format_rp(amount: f64, compact: Option<bool>) -> Result<String, String> {
    let is_compact = compact.unwrap_or(false);
    let neg = amount < 0.0;
    let abs = js_round(amount).abs();
    let prefix = if neg { "-Rp " } else { "Rp " };

    if is_compact {
        if abs >= 1_000_000_000.0 {
            let formatted = js_to_fixed_plain(abs / 1_000_000_000.0, 2).replace('.', ",");
            return Ok(format!("{prefix}{formatted}M"));
        }
        if abs >= 1_000_000.0 {
            let v = abs / 1_000_000.0;
            let digits = if v >= 100.0 {
                0
            } else if v >= 10.0 {
                1
            } else {
                2
            };
            let formatted = js_to_fixed_plain(v, digits).replace('.', ",");
            return Ok(format!("{prefix}{formatted}jt"));
        }
        if abs >= 1_000.0 {
            let v = abs / 1_000.0;
            let digits = if v >= 100.0 { 0 } else { 1 };
            let formatted = js_to_fixed_plain(v, digits).replace('.', ",");
            return Ok(format!("{prefix}{formatted}rb"));
        }
    }

    Ok(format!("{prefix}{}", format_id_integer(abs)))
}

/// Port of `formatHour` (`src/ui/format.ts:25`).
pub fn format_hour(hour_float: f64) -> Result<String, String> {
    if hour_float.is_nan() || hour_float.is_infinite() {
        return Ok("NaN:NaN".to_string());
    }
    let floored = hour_float.floor();
    let h_f64 = floored % 24.0;
    let h_str = if h_f64 == 0.0 {
        "0".to_string()
    } else {
        format!("{h_f64:.0}")
    };
    let h_padded = if h_str.len() < 2 {
        format!("{:0>2}", h_str)
    } else {
        h_str
    };

    let m_f64 = ((hour_float - floored) * 60.0).floor();
    let m_str = if m_f64 == 0.0 {
        "0".to_string()
    } else {
        format!("{m_f64:.0}")
    };
    let m_padded = if m_str.len() < 2 {
        format!("{:0>2}", m_str)
    } else {
        m_str
    };

    Ok(format!("{h_padded}:{m_padded}"))
}

/// Port of `formatSignedRp` (`src/ui/format.ts:31`).
pub fn format_signed_rp(amount: f64, compact: Option<bool>) -> Result<String, String> {
    let is_compact = compact.unwrap_or(true);
    let inner = format_rp(amount, Some(is_compact))?;
    if amount > 0.0 {
        Ok(format!("+{inner}"))
    } else {
        Ok(inner)
    }
}

/// Port of `formatPct` (`src/ui/format.ts:36`).
pub fn format_pct(val: f64) -> Result<String, String> {
    let sign = if val > 0.0 { "+" } else { "" };
    let formatted = js_to_fixed_plain(val, 1);
    Ok(format!("{sign}{formatted}%"))
}

/// Port of `escapeHtml` (`src/ui/format.ts:41`).
pub fn escape_html(text: String) -> Result<String, String> {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_rupiah_compact_and_full() {
        assert_eq!(format_rp(0.0, Some(false)).unwrap(), "Rp 0");
        assert_eq!(format_rp(18_500_000.0, Some(true)).unwrap(), "Rp 18,5jt");
        assert_eq!(
            format_rp(18_500_000.0, Some(false)).unwrap(),
            "Rp 18.500.000"
        );
        assert_eq!(format_rp(12_500.0, Some(true)).unwrap(), "Rp 12,5rb");
        assert_eq!(format_rp(1_850_000_000.0, Some(true)).unwrap(), "Rp 1,85M");
        assert_eq!(format_rp(-2.5, Some(false)).unwrap(), "-Rp 2");
        assert_eq!(format_rp(f64::NAN, Some(false)).unwrap(), "Rp NaN");
    }

    #[test]
    fn formats_hours_and_percentages() {
        assert_eq!(format_hour(6.5).unwrap(), "06:30");
        assert_eq!(format_hour(23.99).unwrap(), "23:59");
        assert_eq!(format_hour(-2.5).unwrap(), "-3:30");
        assert_eq!(format_hour(f64::INFINITY).unwrap(), "NaN:NaN");
        assert_eq!(format_pct(12.34).unwrap(), "+12.3%");
        assert_eq!(format_pct(-0.0).unwrap(), "0.0%");
    }

    #[test]
    fn escapes_html_and_signed_rupiah() {
        assert_eq!(format_signed_rp(1_650_000.0, None).unwrap(), "+Rp 1,65jt");
        assert_eq!(format_signed_rp(-500_000.0, None).unwrap(), "-Rp 500rb");
        assert_eq!(
            escape_html("A & B <C> \"D\" 'E'".to_string()).unwrap(),
            "A &amp; B &lt;C&gt; &quot;D&quot; &#39;E&#39;"
        );
    }
}
