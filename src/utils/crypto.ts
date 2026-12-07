import { SUPER_ADMIN_EMAIL, SUPER_ADMIN_MOBILE } from '../types/abms';

export function normalizePakistanMobile(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('920') && digits.length >= 13) {
    return `+92${digits.slice(3, 13)}`;
  }
  if (digits.startsWith('0092') && digits.length >= 14) {
    return `+${digits.slice(2, 14)}`;
  }
  if (digits.startsWith('92') && digits.length >= 12) {
    return `+${digits.slice(0, 12)}`;
  }
  if (digits.startsWith('0') && digits.length >= 11) {
    return `+92${digits.slice(1, 11)}`;
  }
  if (digits.startsWith('3') && digits.length >= 10) {
    return `+92${digits.slice(0, 10)}`;
  }
  return trimmed.startsWith('+') ? `+${digits}` : `+92${digits}`;
}

export function isSuperAdminIdentity(email?: string | null, mobile?: string | null): boolean {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanMobile = normalizePakistanMobile(mobile || '');
  return cleanEmail === SUPER_ADMIN_EMAIL || cleanMobile === SUPER_ADMIN_MOBILE;
}

export function isStrictProOwnerIdentity(email?: string | null, mobile?: string | null): boolean {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanMobile = normalizePakistanMobile(mobile || '');
  return cleanEmail === SUPER_ADMIN_EMAIL && cleanMobile === SUPER_ADMIN_MOBILE;
}

export function generateId(prefix = 'abms'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function sha256Hash(value: string, salt = 'abms_na_gems_2026'): Promise<string> {
  const text = `${salt}:${value}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for restricted non-secure contexts
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 33) ^ text.charCodeAt(i);
  }
  return `fb_${(hash >>> 0).toString(16)}`;
}

export function generateFourDigitOtp(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return String(1000 + (buf[0] % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIsoDate(baseIso: string, days: number): string {
  const dt = new Date(baseIso);
  if (Number.isNaN(dt.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + days);
    return fallback.toISOString().slice(0, 10);
  }
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function daysRemainingUntil(endDateIso: string): number {
  const today = new Date(todayIsoDate()).getTime();
  const end = new Date(endDateIso.slice(0, 10)).getTime();
  if (Number.isNaN(end)) return 0;
  return Math.ceil((end - today) / (1000 * 60 * 60 * 24));
}

export function formatMoneyPkr(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  return num.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatQty(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  return Number.isInteger(num) ? num.toString() : num.toFixed(2);
}

export function formatDateTimeWithDay(date = new Date()): string {
  const datePart = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
  return `${datePart} ${timePart} (${dayName})`;
}

export interface RmbCostingInput {
  itemAmountRmb: number;
  itemWeightKg: number;
  batchFridgeRmb: number;
  batchTotalWeightKg: number;
  purchaseRatePkr: number;
  profitPercent: number;
  gPercent?: number;
  currentRatePkr?: number;
}

export interface RmbCostingOutput {
  fridgePerKgRmb: number;
  fridgeForItemRmb: number;
  totalCostRmb: number;
  purchaseCostPkr: number;
  purchaseTotalPkr: number;
  auditValuePkr: number;
  salePricePkr: number;
}

export function computeRmbCosting(input: RmbCostingInput): RmbCostingOutput {
  const itemAmountRmb = Math.max(0, Number(input.itemAmountRmb) || 0);
  const itemWeightKg = Math.max(0, Number(input.itemWeightKg) || 0);
  const batchFridgeRmb = Math.max(0, Number(input.batchFridgeRmb) || 0);
  const batchTotalWeightKg = Math.max(0, Number(input.batchTotalWeightKg) || 0);
  const purchaseRatePkr = Math.max(0, Number(input.purchaseRatePkr) || 0);
  const profitPercent = Math.max(0, Number(input.profitPercent) || 0);
  const gPercent = Math.max(0, Number(input.gPercent) || 0);
  const currentRatePkr = Math.max(0, Number(input.currentRatePkr ?? 48) || 0);

  const fridgePerKgRmb = batchTotalWeightKg > 0 ? batchFridgeRmb / batchTotalWeightKg : 0;
  const fridgeForItemRmb = fridgePerKgRmb * itemWeightKg;
  const totalCostRmb = itemAmountRmb + fridgeForItemRmb;
  const purchaseCostPkr = totalCostRmb * purchaseRatePkr;
  const markupFactor = (1 + profitPercent / 100) * (1 + gPercent / 100);
  const purchaseTotalPkr = purchaseCostPkr * markupFactor;
  const auditValuePkr = totalCostRmb * currentRatePkr;
  const salePricePkr = auditValuePkr * markupFactor;

  return {
    fridgePerKgRmb: Number(fridgePerKgRmb.toFixed(6)),
    fridgeForItemRmb: Number(fridgeForItemRmb.toFixed(4)),
    totalCostRmb: Number(totalCostRmb.toFixed(4)),
    purchaseCostPkr: Number(purchaseCostPkr.toFixed(2)),
    purchaseTotalPkr: Number(purchaseTotalPkr.toFixed(2)),
    auditValuePkr: Number(auditValuePkr.toFixed(2)),
    salePricePkr: Number(salePricePkr.toFixed(2)),
  };
}

