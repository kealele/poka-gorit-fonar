/** Деньги как в макете: «$2 157» — знак $, пробел между тысячами. */
export function formatMoney(n: number): string {
  const s = Math.trunc(Math.abs(n))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${n < 0 ? '−' : ''}$${s}`;
}

/** Расстояние до причала: «250м». */
export const formatMeters = (m: number): string => `${Math.round(m)}м`;
