export type MonitorItem = { id: string; name: string; model: string; resolution: string; refresh: string; primary?: boolean }
export type Profile = { monitor: string; ratio: string; resolution: string; refresh: string }

// The prototype used two positional IDs. Only translate those IDs, never an absent Windows device.
export function resolveLegacyId(id: string, screens: MonitorItem[]) {
  if (id === "m1") return screens[0]?.id ?? id
  if (id === "m2") return screens[1]?.id ?? id
  return id
}

export function migrateTarget(profile: Profile, previousDefault: string, screens: MonitorItem[]) {
  const id = profile.monitor
  if (id !== "m1" && id !== "m2") return profile
  return { ...profile, monitor: id === previousDefault ? "" : resolveLegacyId(id, screens) }
}

export function rememberScreens(saved: MonitorItem[], screens: MonitorItem[]) {
  const known = new Map(saved.map(screen => [screen.id, screen]))
  for (const screen of screens) known.set(screen.id, screen)
  return Array.from(known.values())
}

export function aspectRatio(resolution: string) {
  const [width, height] = resolution.split("×").map(Number)
  if (!width || !height) return "16:9"
  if (width * 10 === height * 16) return "16:10"
  let a = width, b = height
  while (b) [a, b] = [b, a % b]
  return `${width / a}:${height / a}`
}

export function profileForMonitor(screen: MonitorItem): Profile {
  return { monitor: "", ratio: aspectRatio(screen.resolution), resolution: screen.resolution, refresh: screen.refresh }
}
