import type { Density, Me, MeContext } from "@intentra/contracts"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { QueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { api, unwrapResponse } from "../../api/client"
import { queryKeys } from "../../api/queries"
import { readModelKeys } from "../../api/readModels"
import {
  isDensity,
  readLocalDensity,
  reconcileDensity,
  setDensity,
  useDensity,
} from "../../store/density"

const updateAccountDensity = (density: Density): Promise<Me> =>
  unwrapResponse(api.PATCH("/api/auth/me", { body: { density } }))

const applyMeCaches = (queryClient: QueryClient, me: Me): void => {
  queryClient.setQueryData<Me>(queryKeys.me, me)
  queryClient.setQueryData<MeContext>(readModelKeys.meContext, (previous) =>
    previous === undefined
      ? previous
      : { ...previous, user: { ...previous.user, density: me.density } },
  )
}

/**
 * Load the account density into the existing density store on context load and
 * migrate a non-default localStorage value to the default account. When the
 * account is unavailable or the PATCH fails, the localStorage value stays in
 * place as the offline fallback.
 */
export const useDensityAccountSync = (accountDensity: Density | undefined): void => {
  const queryClient = useQueryClient()
  const migration = useMutation({
    mutationFn: updateAccountDensity,
    onSuccess: (me) => {
      applyMeCaches(queryClient, me)
    },
  })
  const migrate = migration.mutate

  useEffect(() => {
    if (!isDensity(accountDensity)) return
    const local = readLocalDensity()
    const resolution = reconcileDensity(accountDensity, local)
    if (resolution.density !== local) setDensity(resolution.density)
    if (resolution.migrate) migrate(resolution.density)
  }, [accountDensity, migrate])
}

/**
 * Density control for the settings surface: apply the value locally at once
 * (and keep it in localStorage), then persist it to the account. A failed
 * PATCH leaves the chosen value on this device as the offline fallback.
 */
export const useDensityPreference = (): {
  density: Density
  changeDensity: (density: Density) => void
  saving: boolean
} => {
  const density = useDensity()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: updateAccountDensity,
    onSuccess: (me) => {
      applyMeCaches(queryClient, me)
    },
  })

  return {
    density,
    changeDensity: (next) => {
      if (!isDensity(next)) return
      setDensity(next)
      mutation.mutate(next)
    },
    saving: mutation.isPending,
  }
}
