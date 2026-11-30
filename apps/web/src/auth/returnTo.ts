export const DEFAULT_RETURN_TO = "/overview"

export const RETURN_TO_MAX_LENGTH = 500

export const sanitizeReturnTo = (candidate: string | undefined | null): string => {
  if (typeof candidate !== "string") return DEFAULT_RETURN_TO
  if (candidate.length === 0 || candidate.length > RETURN_TO_MAX_LENGTH) return DEFAULT_RETURN_TO
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return DEFAULT_RETURN_TO
  if (candidate.includes("\\")) return DEFAULT_RETURN_TO
  return candidate
}
