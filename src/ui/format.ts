export function formatRp(amount: number, compact = false): string {
  const neg = amount < 0;
  const abs = Math.abs(Math.round(amount));
  const prefix = neg ? '-Rp ' : 'Rp ';

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${prefix}${(abs / 1_000_000_000).toFixed(2).replace('.', ',')}M`;
    }
    if (abs >= 1_000_000) {
      const v = abs / 1_000_000;
      const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
      return `${prefix}${v.toFixed(digits).replace('.', ',')}jt`;
    }
    if (abs >= 1_000) {
      const v = abs / 1_000;
      const digits = v >= 100 ? 0 : 1;
      return `${prefix}${v.toFixed(digits).replace('.', ',')}rb`;
    }
  }

  return `${prefix}${abs.toLocaleString('id-ID')}`;
}

export function formatHour(hourFloat: number): string {
  const h = Math.floor(hourFloat) % 24;
  const m = Math.floor((hourFloat - Math.floor(hourFloat)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatSignedRp(amount: number, compact = true): string {
  if (amount > 0) return `+${formatRp(amount, compact)}`;
  return formatRp(amount, compact);
}

export function formatPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
