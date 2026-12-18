type Rate = { numerator: number; denominator: number }
export type DisplayMode = Rate & { width: number; height: number }
export type MonitorItem = { id: string; name: string; model: string; resolution: string; refresh: string; primary?: boolean; modes?: DisplayMode[] }
export type Profile = { monitor: string; ratio: string; resolution: string; refresh: string; rate?: Rate }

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
  // A previous catalog must never make an offline device selectable.
  const known = new Map<string, MonitorItem>()
  for (const { modes, ...screen } of [...saved, ...screens]) known.set(screen.id, screen)
  return Array.from(known.values())
}

export function aspectRatio(resolution: string) {
  const [width, height] = resolution.split("×").map(Number)
  if (!width || !height) return ""
  if (width * 10 === height * 16) return "16:10"
  let a = width, b = height
  while (b) [a, b] = [b, a % b]
  return `${width / a}:${height / a}`
}

export function profileForMonitor(screen: MonitorItem): Profile {
  const profile = { monitor: "", ratio: aspectRatio(screen.resolution), resolution: screen.resolution, refresh: screen.refresh }
  const current = matchingMode(profile, screen)
  return current ? fromMode("", current) : profile
}

export const sizeOf = (mode: DisplayMode) => `${mode.width} × ${mode.height}`
export const rateKey = (rate: Rate) => `${rate.numerator}/${rate.denominator}`
const frequency = (rate: Rate) => rate.numerator / rate.denominator
const refreshText = (rate: Rate) => `${Number(frequency(rate).toFixed(3))} Hz`

export function fromMode(monitor: string, mode: DisplayMode): Profile {
  const resolution = sizeOf(mode)
  const { numerator, denominator } = mode
  return { monitor, ratio: aspectRatio(resolution), resolution, refresh: refreshText(mode), rate: { numerator, denominator } }
}

export function matchingMode(profile: Profile, screen?: MonitorItem) {
  if (aspectRatio(profile.resolution) !== profile.ratio) return
  return screen?.modes?.find(mode => sizeOf(mode) === profile.resolution &&
    (profile.rate ? rateKey(mode) === rateKey(profile.rate) : refreshText(mode) === profile.refresh))
}

export function profileIssue(profile: Profile, screen?: MonitorItem) {
  if (!screen) return "Hedef monitör bağlı değil."
  if (!screen.modes?.length) return "Ekran modları okunamadı."
  if (!matchingMode(profile, screen)) return "Kayıtlı mod bu monitörde desteklenmiyor."
  return ""
}

export function modeOptions(profile: Profile, screen?: MonitorItem) {
  const modes = [...(screen?.modes ?? [])].sort((a, b) =>
    b.width - a.width || b.height - a.height || frequency(b) - frequency(a))
  const ratios = [...new Set(modes.map(mode => aspectRatio(sizeOf(mode))))]
  const byRatio = modes.filter(mode => aspectRatio(sizeOf(mode)) === profile.ratio)
  const resolutions = [...new Set(byRatio.map(sizeOf))]
  const rates = byRatio.filter(mode => sizeOf(mode) === profile.resolution)
  const selected = matchingMode(profile, screen)
  return { ratios, resolutions, rates, selected }
}

// Only user edits cascade. A hardware refresh must never replace a saved choice.
export function selectMode(profile: Profile, screen: MonitorItem, field: "monitor" | "ratio" | "resolution" | "refresh", value: string) {
  const candidates = screen.modes?.filter(mode => {
    if (field === "monitor") return true
    if (field === "ratio") return aspectRatio(sizeOf(mode)) === value
    if (aspectRatio(sizeOf(mode)) !== profile.ratio) return false
    if (field === "resolution") return sizeOf(mode) === value
    return sizeOf(mode) === profile.resolution && rateKey(mode) === value
  }) ?? []
  if (!candidates.length) return profile
  const current = matchingMode(profileForMonitor(screen), screen)
  const size = candidates.find(mode => sizeOf(mode) === profile.resolution)
    ?? (current && candidates.includes(current) ? current : candidates[0])
  if (field !== "monitor" && field !== "refresh" && sizeOf(size) === profile.resolution && matchingMode(profile, screen)) return profile
  const chosen = candidates.reduce((best, mode) => sizeOf(mode) === sizeOf(size) && frequency(mode) > frequency(best) ? mode : best, size)
  return fromMode(field === "monitor" ? value : profile.monitor, chosen)
}

export function defaultProfile(screen: MonitorItem) {
  return selectMode(profileForMonitor(screen), screen, "monitor", "")
}

export function followDefault(profile: Profile, screen: MonitorItem) {
  if (profile.monitor || !screen.modes?.some(m => sizeOf(m) === profile.resolution)) return profile
  return selectMode(profile,screen,"monitor","")
}

export function roundedHz(value: string) {
  return /^\d+(\.\d+)? Hz$/.test(value) ? Math.round(parseFloat(value)) + " Hz" : value
}

export function rateLabel(mode: DisplayMode, rates: DisplayMode[], locale = "tr") {
  const rounded = Math.round(frequency(mode))
  if (!rates.some(other => rateKey(other) !== rateKey(mode) && Math.round(frequency(other)) === rounded)) return rounded + " Hz"
  const label = (m: DisplayMode) => frequency(m).toLocaleString(locale, { maximumFractionDigits: 3 })
  const hz = label(mode)
  return rates.some(other => other !== mode && label(other) === hz) ? `${hz} Hz (${rateKey(mode)})` : `${hz} Hz`
}
