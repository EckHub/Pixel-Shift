import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { creditSession, type Game } from "@/lib/library"
import type { DisplayMode } from "@/lib/monitors"

type Target = { monitor: string; mode: DisplayMode }
type Status = {
  id: string; token: string; monitor: string; message: string; seconds: number; remaining: number
  phase: "" | "preparing" | "confirmGame" | "confirmDesktop" | "waiting" | "playing" | "restoring" | "finished" | "failed"
}
type Log = (title: string, detail: string, error?: boolean) => void

export function useSession(ready: boolean, setGames: Dispatch<SetStateAction<Game[]>>,
    log: Log, notice: (message: string) => void, refresh: () => Promise<void>) {
  const [session, setSession] = useState<Status | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const last = useRef<Status | null>(null)
  const title = useRef("")
  const fail = useCallback((e: unknown) => {
    const message = typeof e === "string" ? e : "Windows oturumu ile iletişim kurulamadı."
    setError(message)
    log("Oturum hatası", message, true)
  }, [log])

  useEffect(() => {
    if (!ready || !isTauri()) return
    let alive = true, timer = 0
    const poll = async () => {
      try {
        const current = await invoke<Status>("session_status")
        if (!alive) return
        setPending(false)
        if (!current.phase) return
        const previous = last.current
        const changed = current.phase !== previous?.phase || current.token !== previous.token
        last.current = current
        const done = current.phase === "finished" || current.phase === "failed"
        // Checkpoint the native clock, including the final partial interval on exit.
        if (current.seconds && (changed || Math.floor(current.seconds / 5) !== Math.floor((previous?.seconds ?? 0) / 5))) {
          setGames(games => games.map(g => g.id === current.id ? creditSession(g,current.token,current.seconds) : g))
        }
        setSession(done ? null : current)
        if (changed) {
          if (current.phase === "playing") log("Oyun süreci doğrulandı", title.current || current.message)
          if (done) {
            if (current.phase === "failed") fail(current.message)
            else {
              notice(current.message)
              log(current.id ? "Oturum tamamlandı" : "Ekran kurtarıldı",
                current.id ? (title.current || current.message) + " · " + current.seconds + " sn" : current.message)
            }
          }
          void refresh()
        }
        if (done) return
      } catch (e) {
        if (!alive) return
        notice(String(e))
      }
      timer = window.setTimeout(poll, 400)
    }
    void poll()
    return () => { alive = false; clearTimeout(timer) }
  }, [ready, revision, setGames, log, notice, refresh])

  const start = async (game: Game, target: Target, desktop: Target) => {
    if (pending || session) return
    title.current = game.title
    setPending(true)
    setError("")
    try {
      await invoke("start_session", { request: { id: game.id, source: game.source, exe: game.exe, game: target, desktop } })
      log("Başlatma isteği", game.title + " · " + game.launch.resolution + " · " + game.launch.refresh)
      setRevision(r => r + 1)
    } catch (e) { setPending(false); fail(e) }
  }
  const respond = (accept: boolean) => {
    if (session) void invoke("session_response", { token:session.token, phase:session.phase, accept }).catch(e => notice(String(e)))
  }
  const retry = async () => {
    try {
      const restored = await invoke<boolean>("retry_recovery")
      setError("")
      notice(restored ? "Önceki ekran modu geri yüklendi." : "Bekleyen ekran değişikliği yok.")
      void refresh()
    } catch (e) { fail(e) }
  }
  return { session, pending, start, respond, error, retry, dismiss: () => setError("") }
}
