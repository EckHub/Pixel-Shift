import data from "./pixel-shift-oyun-rehberi-v3-30-oyun.json" with { type: "json" }

export type Hardware = { cpu: string | null; threads: number | null; gpus: [string,number][]; ram_mb: number | null }
export const goals = ["competitive","balanced","quality"] as const
export type Goal = typeof goals[number]
export const guideData = data
export const guides = data.games
type Condition = {
  gpu_vendor?: string
  cpu_threads_min?: number
  vram_gb_min_for_quality?: number
  profiles?: string[]
  rendering_mode?: string
}
export type Setting = {
  id: string; label: string; category: string; description_tr: string
  recommendations: Record<Goal,string | null>
  condition?: Condition
}
export type Environment = { gpu?: [string, number]; threads?: number | null; rendering?: string }

// Missing facts never imply support. Renderer is explicitly selected by the user.
export function settingValue(setting: Setting, goal: Goal, env: Environment) {
  const value = setting.recommendations[goal]
  if (!value?.trim()) return null
  const condition = setting.condition
  if (condition && Object.keys(condition).some(key => !["gpu_vendor","cpu_threads_min","vram_gb_min_for_quality","profiles","rendering_mode"].includes(key))) return null
  if (condition?.profiles && !condition.profiles.includes(goal)) return null
  if (condition?.rendering_mode && env.rendering !== condition.rendering_mode) return null
  if (condition?.cpu_threads_min && (env.threads ?? 0) < condition.cpu_threads_min) return null
  if (goal === "quality" && condition?.vram_gb_min_for_quality && (env.gpu?.[1] ?? 0) < condition.vram_gb_min_for_quality * 1024) return null
  if (condition?.gpu_vendor && condition.gpu_vendor !== "nvidia") return null
  if (condition?.gpu_vendor === "nvidia" || /NVIDIA|DLSS|Reflex|\bRTX\b/i.test(setting.label)) {
    const name = env.gpu?.[0] ?? ""
    if (!/NVIDIA/i.test(name) || !/\bRTX\b/i.test(name)) return null
  }
  return value
}
