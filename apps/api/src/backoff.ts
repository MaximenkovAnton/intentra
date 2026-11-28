export const backoffMs = (attempts: number): number => Math.min(1_000 * 2 ** attempts, 300_000);
