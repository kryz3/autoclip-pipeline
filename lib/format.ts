// Formatage compact des nombres (1.2k, 3.4M) pour le dashboard.
export function compact(n: number): string {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function full(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(n);
}
