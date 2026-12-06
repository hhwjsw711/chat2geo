function parseDateSafe(input?: string | null): Date | null {
  if (!input) return null;
  // Treat plain YYYY-MM-DD as UTC midnight so SSR and client match identically
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(input);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Deterministic UTC "YYYY年M月D日" (hydration-safe across server & browser) */
export function formatShortDateUtc(iso?: string | null): string {
  const dt = parseDateSafe(iso);
  if (!dt) return "—";
  return `${dt.getUTCFullYear()}年${dt.getUTCMonth() + 1}月${dt.getUTCDate()}日`;
}

/** Deterministic UTC "YYYY年M月D日" (hydration-safe across server & browser) */
export function formatFullDateUtc(iso?: string | null): string {
  const dt = parseDateSafe(iso);
  if (!dt) return "—";
  return `${dt.getUTCFullYear()}年${dt.getUTCMonth() + 1}月${dt.getUTCDate()}日`;
}

/** Deterministic UTC "M月D日" (hydration-safe) */
export function formatShortMonthDayUtc(iso?: string | null): string {
  const dt = parseDateSafe(iso);
  if (!dt) return "—";
  return `${dt.getUTCMonth() + 1}月${dt.getUTCDate()}日`;
}

/** Deterministic UTC "YYYY年M月D日 HH:mm" (hydration-safe) */
export function formatDateTimeUtc(iso?: string | null): string {
  const dt = parseDateSafe(iso);
  if (!dt) return "—";
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mm = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${dt.getUTCFullYear()}年${dt.getUTCMonth() + 1}月${dt.getUTCDate()}日 ${hh}:${mm}`;
}

/** Client-only relative time ("刚刚" / "5 分钟前" / "2 小时前" / "3 天前"); returns UTC short date on SSR */
export function formatRelativeTime(
  iso?: string | null,
  mounted = true,
  style: "short" | "long" = "short"
): string {
  const dt = parseDateSafe(iso);
  if (!dt) return "—";
  if (!mounted) return formatShortDateUtc(iso);
  const diffMs = Date.now() - dt.getTime();
  if (diffMs < 45_000) return style === "long" ? "不足 1 分钟前" : "刚刚";
  const mins = Math.max(1, Math.floor(diffMs / 60_000));
  if (mins < 60) {
    return `${mins} 分钟前`;
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return `${hrs} 小时前`;
  }
  const days = Math.floor(hrs / 24);
  if (days < 30) {
    return `${days} 天前`;
  }
  return formatShortDateUtc(iso);
}

export interface LicensePeriodStats {
  daysRemaining: number;
  totalDays: number;
  elapsedPercent: number;
  isExpired: boolean;
  startIso: string;
  endIso: string;
}

/** Computes real remaining days & progress bar percent from license start/end ISO strings */
export function computeLicensePeriodStats(
  startRaw?: string | null,
  endRaw?: string | null,
  nowMs?: number
): LicensePeriodStats {
  const now = nowMs ?? Date.now();
  const fallbackStart = new Date(now);
  const fallbackEnd = new Date(now + 14 * 86_400_000);

  const startDt = parseDateSafe(startRaw) ?? fallbackStart;
  const endDt = parseDateSafe(endRaw) ?? fallbackEnd;

  const totalMs = Math.max(86_400_000, endDt.getTime() - startDt.getTime());
  const elapsedMs = Math.max(0, Math.min(totalMs, now - startDt.getTime()));
  const remainingMs = Math.max(0, endDt.getTime() - now);

  const totalDays = Math.max(1, Math.round(totalMs / 86_400_000));
  const daysRemaining = Math.ceil(remainingMs / 86_400_000);
  const elapsedPercent = Math.max(
    0,
    Math.min(100, Math.round((elapsedMs / totalMs) * 1000) / 10)
  );

  return {
    daysRemaining,
    totalDays,
    elapsedPercent,
    isExpired: remainingMs <= 0,
    startIso: startDt.toISOString().slice(0, 10),
    endIso: endDt.toISOString().slice(0, 10),
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Formats current timestamp as YYYY-MM-DD HH:mm (used on analysis layers) */
export function formatNowShort(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
}

/** Formats current clock time as HH:mm (used on chat messages) */
export function formatClockNow(date = new Date()): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
}

