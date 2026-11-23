// Small helpers shared by the Leisure and District overview panels.
const PERCENT = 100;

export type Translate = (id: string, fallback?: string | null) => string | null;

/** Translated string, or the English fallback when the key is missing. */
export const text = (translate: Translate, id: string, fallback: string): string => translate(id, fallback) ?? fallback;

export const formatNumber = (value: number): string => new Intl.NumberFormat().format(Math.round(value));

export const asPercent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * PERCENT) : 0);
