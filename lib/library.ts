import type { Profile } from "./monitors"

export type Entry = { source: string; title: string; launcher: string; exe: string; build: string; icon?: string }
export type Game = {
  id: string; title: string; publisher: string; image: string; color: string; launch: Profile
  exe: string; installed: boolean; favorite: boolean; playedSeconds: number; source?: string; build?: string
  lastSession?: { token: string; seconds: number }
}
// Native samples are cumulative. A repeated poll or a WebView reload must not add time twice.
export function creditSession(game: Game, token: string, seconds: number): Game {
  if (!token || !Number.isSafeInteger(seconds) || seconds <= 0) return game
  const previous = game.lastSession?.token === token ? game.lastSession.seconds : 0
  if (!Number.isSafeInteger(previous) || previous < 0 || seconds <= previous) return game
  return { ...game, playedSeconds: game.playedSeconds + (seconds - previous), lastSession: { token, seconds } }
}
export const emptyProfile: Profile = { monitor: "", ratio: "", resolution: "", refresh: "" }
const legacyIds: Record<string,string> = { "steam:730":"cs2", "steam:578080":"pubg", "steam:1172470":"apex", "riot:valorant":"valorant" }
export const pathKey = (path: string) => path.replace(/\//g, "\\").toLowerCase()
export function restoreGame(game: Game): Game {
  // Earlier playTimeMinutes mixed sample values and simulated sessions. Never count them.
  return { ...game, favorite: Boolean(game.favorite), launch: game.launch ?? emptyProfile,
    image: game.image || "/covers/game-default.png",
    installed: !!game.exe && !game.exe.startsWith("...") && game.installed,
    playedSeconds: Number.isSafeInteger(game.playedSeconds) && game.playedSeconds > 0 ? game.playedSeconds : 0 }
}
export function leader(games: Game[]) {
  return games.reduce<Game | null>((best, game) => game.playedSeconds > (best?.playedSeconds ?? 0) ? game : best, null)?.id
}

export function mergeEntries(games: Game[], entries: Entry[], launch: Profile) {
  const result = [...games]
  for (const item of entries) {
    const existing = result.findIndex(g => pathKey(g.exe) === pathKey(item.exe) ||
      (item.source && (g.source === item.source || (g.id === legacyIds[item.source] && g.exe.startsWith("...")))))
    const before = existing < 0 ? undefined : result[existing]
    const next: Game = {
      id: item.source || crypto.randomUUID(), title: item.title, publisher: item.launcher,
      color: "#293641", launch, favorite: false, playedSeconds: 0,
      ...before, image: before?.image?.startsWith("data:image/jpeg") ? before.image : item.icon || before?.image || "/covers/game-default.png",
      installed: true, source: item.source || before?.source, build: item.build || before?.build,
      exe: item.exe,
    }
    if (existing < 0) result.push(next)
    else result[existing] = next
  }
  return result
}

export const themes = {
  Dark: { background:"#141b21", panel:"#182128", accent:"#d18c68" },
  Mor: { background:"#191623", panel:"#241f34", accent:"#c49afd" },
  Mavi: { background:"#101c2b", panel:"#182b40", accent:"#79befd" },
}
export type Palette = typeof themes.Dark
export type Appearance = { theme: keyof typeof themes; colors: Palette }
export function appearance(value?: Appearance): Appearance {
  const theme = value && Object.prototype.hasOwnProperty.call(themes, value.theme) ? value.theme : "Dark"
  const colors = { ...themes[theme] }
  for (const key of Object.keys(colors) as (keyof Palette)[]) {
    const color = value?.colors?.[key]
    if (color && /^#[0-9a-f]{6}$/i.test(color)) colors[key] = color
  }
  return { theme, colors }
}
