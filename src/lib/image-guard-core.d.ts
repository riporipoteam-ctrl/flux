export const IMAGE_GUARD_THRESHOLDS: Readonly<{
  porn: number; hentai: number; sexy: number;
  pornPlusHentai: number; explicitTotal: number; explicitTotalMinPornHentai: number;
}>;
export const IMAGE_GUARD_REJECT_MESSAGE: string;
export const IMAGE_GUARD_UNAVAILABLE_MESSAGE: string;
export function evaluateImagePredictions(
  predictions: Array<{ className: string; probability: number }>,
): { allowed: boolean; scores: Record<string, number>; reason: string | null };
