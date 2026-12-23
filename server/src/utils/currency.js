// Always format and normalize Tunisian Dinars (TND) with 3 decimals (millimes)
export function toTndString(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.000';
  return num.toFixed(3);
}

export function formatTndFr(value) {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `${new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(safe)} TND`;
}
