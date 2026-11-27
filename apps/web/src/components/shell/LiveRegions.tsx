export type LiveChannel = "progress" | "escalations" | "connectivity"

const regionIds: Record<LiveChannel, string> = {
  progress: "live-progress",
  escalations: "live-escalations",
  connectivity: "live-connectivity",
}

export const announce = (channel: LiveChannel, message: string): void => {
  const region = document.getElementById(regionIds[channel])
  if (region !== null) region.textContent = message
}

export const LiveRegions = () => (
  <>
    <div aria-live="polite" id="live-progress" className="p-live-region" />
    <div aria-live="polite" id="live-escalations" className="p-live-region" />
    <div aria-live="polite" id="live-connectivity" className="p-live-region" />
  </>
)
