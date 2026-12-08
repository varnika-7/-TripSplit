import type { CurrencyCode } from '../types/trip';

interface CurrencyConfig {
  symbol: string;
  minorUnits: number;
  locale: string;
}

const CURRENCY_MAP: Record<CurrencyCode, CurrencyConfig> = {
  INR: { symbol: '₹', minorUnits: 100, locale: 'en-IN' },
  USD: { symbol: '$', minorUnits: 100, locale: 'en-US' },
  EUR: { symbol: '€', minorUnits: 100, locale: 'de-DE' },
  GBP: { symbol: '£', minorUnits: 100, locale: 'en-GB' },
};
export const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP'];

const formatters = new Map<string, { whole: Intl.NumberFormat; separator: string }>();

function getFormatters(locale: string) {
  const cached = formatters.get(locale);
  if (cached) return cached;
  const value = {
    whole: new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    separator: new Intl.NumberFormat(locale).formatToParts(1.1).find(({ type }) => type === 'decimal')?.value ?? '.',
  };
  formatters.set(locale, value);
  return value;
}

/**
 * Formats an integer minor-unit amount (e.g., 900000 paise -> ₹9,000 or ₹9,000.50).
 * Keeps whole numbers clean when `.00` unless `alwaysShowDecimals` is true.
 */
export function formatMinorCurrency(
  amountMinor: number,
  currency: CurrencyCode,
  options: { alwaysShowDecimals?: boolean; showSign?: boolean } = {}
): string {
  const cfg = CURRENCY_MAP[currency] ?? CURRENCY_MAP.INR;
  const isNegative = amountMinor < 0;
  const absMinor = Math.abs(Math.round(amountMinor));
  const remainder = absMinor % cfg.minorUnits;
  const whole = (absMinor - remainder) / cfg.minorUnits;
  const { whole: integerFormatter, separator } = getFormatters(cfg.locale);
  const formattedWhole = integerFormatter.format(whole);
  const formattedNumber = options.alwaysShowDecimals || remainder
    ? formattedWhole + separator + String(remainder).padStart(2, '0')
    : formattedWhole;

  const prefix = isNegative ? '-' : options.showSign && absMinor > 0 ? '+' : '';
  return `${prefix}${cfg.symbol}${formattedNumber}`;
}

export function getCurrencySymbol(currency: CurrencyCode): string {
  return (CURRENCY_MAP[currency] ?? CURRENCY_MAP.INR).symbol;
}

export function parseMinorCurrency(value: string): number | null {
  const match = /^(\d*)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const minor = Number((match[1] || '0') + (match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToDecimal(minor: number): string {
  const remainder = minor % 100;
  return String((minor - remainder) / 100) + '.' + String(remainder).padStart(2, '0');
}
