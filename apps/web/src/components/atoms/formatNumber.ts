/** A value as a number field shows it: rounded to `precision`, trailing zeros dropped; '' when not a number. */
export const formatNumber = (v: unknown, precision: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? String(Number(n.toFixed(precision))) : '';
};
