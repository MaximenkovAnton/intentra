export const SESSION_EXPIRED_STATE = { sessionExpired: true } as const

export const isSessionExpiredState = (state: unknown): boolean =>
  typeof state === "object" && state !== null && "sessionExpired" in state && state.sessionExpired === true
