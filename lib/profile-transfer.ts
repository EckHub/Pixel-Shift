export const storageKey = "elar-prototype-v1"

export function downloadProfiles() {
  const saved = localStorage.getItem(storageKey)
  if (!saved) throw new Error("Kayıt bulunamadı")
  const url = URL.createObjectURL(new Blob([saved], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  link.download = "Pixel-Shift-profiller.json"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function hasStrings(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && keys.every(key =>
    typeof (value as Record<string, unknown>)[key] === "string")
}

// Keep images local: bundled artwork, uploaded JPEGs or extracted PNG icons.
export async function importProfiles(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error("Dosya çok büyük")
  const data = JSON.parse(await file.text())
  const isProfile = (p: unknown) => {
    if (!hasStrings(p, ["monitor", "ratio", "resolution", "refresh"])) return false
    if (p.rate !== undefined) {
      const rate = p.rate as { numerator?: number; denominator?: number }
      if (![rate?.numerator, rate?.denominator].every(n => n && Number.isSafeInteger(n) && n > 0)) return false
    }
    return /^\d+:\d+$/.test(String(p.ratio)) || (!p.ratio && !p.resolution && !p.refresh)
  }
  const isGame = (g: unknown) => hasStrings(g, ["id", "title", "publisher", "image", "color", "exe"])
    && /^(?:\/covers\/[\w-]+\.png|data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+=*)$/.test(String(g.image))
    && isProfile(g.launch) && typeof g.installed === "boolean"

  if (!Array.isArray(data?.games) || !data.games.every(isGame)
    || !Array.isArray(data.monitors) || !data.monitors.every((m: unknown) =>
      hasStrings(m, ["id", "name", "model", "resolution", "refresh"]))
    || !Array.isArray(data.activity) || !data.activity.every((a: unknown) =>
      hasStrings(a, ["title", "detail", "time"]))
    || (data.desktopProfile !== null && !isProfile(data.desktopProfile))
    || typeof data.selectedMonitor !== "string"
    || !["setupDone", "autoStart", "tray"].every(key => typeof data[key] === "boolean")) {
    throw new Error("Geçersiz profil dosyası")
  }

  // Recheck after the asynchronous read, before the single atomic write.
  if (localStorage.getItem(storageKey) !== null) throw new Error("Mevcut kayıt korunuyor")
  localStorage.setItem(storageKey, JSON.stringify(data))
}
