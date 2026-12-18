"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { GameGuide } from "./game-guide"
import { useSession } from "./use-session"
import { LibraryPicker } from "./library-picker"
import { FlameFrame } from "./flame-frame"
import { getVersion } from "@tauri-apps/api/app"
import { appearance, emptyProfile, leader, mergeEntries, pathKey, restoreGame, themes, type Entry, type Game, type Palette } from "@/lib/library"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { downloadProfiles, importProfiles, storageKey } from "@/lib/profile-transfer"
import {
  Activity, ArrowDownUp, BookOpen, Info, TriangleAlert, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown,
  CircleHelp, Clock3, FolderPlus, Gamepad2, HardDrive, Headphones, History,
  ImagePlus, ListFilter, Monitor, MoreHorizontal, Play, Plus, Power, RefreshCw,
  Search, Settings2, ShieldCheck, Sparkles, Square, Star, Trash2, X
} from "lucide-react"

import {
  aspectRatio, fromMode, matchingMode, migrateTarget, modeOptions, profileForMonitor, profileIssue,
  rateKey, rateLabel, rememberScreens, resolveLegacyId, selectMode, type MonitorItem, type Profile
} from "@/lib/monitors"

type ActivityItem = { title: string; detail: string; time: string; error?: boolean }
const starterActivity: ActivityItem[] = []
const labels: Record<string,string> = { library:"Oyun kütüphanesi", monitors:"Monitör yönetimi", activity:"Etkinlik geçmişi", guide:"Oyun Rehberi", settings:"Uygulama ayarları", about:"Hakkında" }
const formatPlayTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  if (seconds > 0 && !minutes) return `${seconds} sn`
  if (minutes === 0) return "Henüz oynanmadı"
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours ? `${hours} sa${remainder ? ` ${remainder} dk` : ""}` : `${remainder} dk`
}

export default function ElarManager() {
  const [games, setGames] = useState<Game[]>([])
  const [monitors, setMonitors] = useState<MonitorItem[]>([])
  const [known, setKnown] = useState<MonitorItem[]>([])
  const [monitorError, setMonitorError] = useState("")
  const [reading, setReading] = useState(false)
  const pendingRead = useRef(false)
  const lastSnapshot = useRef("")
  const [activity, setActivity] = useState<ActivityItem[]>(starterActivity)
  const [activeView, setActiveView] = useState("library")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState("Adı: A–Z")
  const [selectedMonitor, setSelectedMonitor] = useState("")
  const [desktopProfile, setDesktopProfile] = useState<Profile | null>(null)
  const [setupDone, setSetupDone] = useState(false)
  const [setupStep, setSetupStep] = useState(0)
  const [editing, setEditing] = useState<Game | null>(null)
  const [draft, setDraft] = useState<Game | null>(null)
  const [approval, setApproval] = useState<Game | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [version, setVersion] = useState("")
  const [icons, setIcons] = useState<Record<string, string>>({})
  const [style, setStyle] = useState(appearance())
  const [notifications, setNotifications] = useState(false)
  const [afterLaunch, setAfterLaunch] = useState(false)
  const [startupBusy, setStartupBusy] = useState(true)
  const [fileRevision, setFileRevision] = useState(0)
  const [autoStart, setAutoStart] = useState(false)
  const [tray, setTray] = useState(false)
  const [notice, setNotice] = useState("")
  const [storage, setStorage] = useState<"loading" | "empty" | "ready" | "unreadable">("loading")
  const hydrated = storage !== "loading"

  const appendActivity = useCallback((title: string, detail: string, error = false) => {
    const time = new Date().toLocaleString("tr-TR", { dateStyle:"short", timeStyle:"short" })
    setActivity(prev => [{ title, detail, time, error }, ...prev].slice(0, 150))
  }, [])
  const failure = useCallback((message: string) => {
    setNotice(message); appendActivity("İşlem tamamlanamadı", message, true)
  }, [appendActivity])
  const inform = (message: string) => {
    setNotice(message)
    if (isTauri() && notifications) void invoke("notify", { message }).catch(e => failure(String(e)))
  }
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(""), 4600)
    return () => clearTimeout(timer)
  }, [notice])

  const controlWindow = async (action: "minimize" | "toggleMaximize" | "close") => {
    if (!isTauri()) return
    try {
      if (action === "minimize") await invoke("minimize")
      else await getCurrentWindow()[action]()
    } catch {
      failure("Pencere işlemi gerçekleştirilemedi.")
    }
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        const restoredGames = parsed.games ?? []
        const restoredMonitors: MonitorItem[] = parsed.monitors ?? []
        const savedMonitorId = parsed.selectedMonitor ?? restoredMonitors.find(monitor => monitor.primary)?.id ?? ""
        setGames(restoredGames.map(restoreGame))
        setKnown(restoredMonitors)
        setSelectedMonitor(savedMonitorId)
        setDesktopProfile(parsed.desktopProfile ?? null)
        setActivity(parsed.activity ?? starterActivity); setSetupDone(parsed.setupDone ?? false)
        setTray(parsed.tray ?? false)
        setStyle(appearance(parsed.appearance))
        setNotifications(parsed.notifications === true)
        setAfterLaunch(parsed.afterLaunch === true)
      }
      setStorage(saved === null ? "empty" : "ready")
    } catch {
      setStorage("unreadable")
      setNotice("Kayıt okunamadı. Mevcut verilerin üzerine yazılmayacak.")
    }
  }, [])
  useEffect(() => {
    if (storage === "loading" || storage === "unreadable") return
    // Keep a fresh installation empty until the user makes a choice.
    if (storage === "empty" && !setupDone && activity === starterActivity) return
    try {
      localStorage.setItem(storageKey, JSON.stringify({ games, monitors: known, selectedMonitor, desktopProfile, currentDisplay: desktopProfile, activity, setupDone, autoStart, tray, notifications, afterLaunch, appearance: style }))
      if (storage === "empty") setStorage("ready")
    } catch {
      setNotice("Değişiklikler kaydedilemedi. Depolama alanını kontrol edin.")
    }
  }, [games, known, selectedMonitor, desktopProfile, activity, setupDone, autoStart, tray, notifications, afterLaunch, style, storage])

  useEffect(() => {
    if (!hydrated || !isTauri()) return
    invoke("preferences", { tray, notifications, afterLaunch }).catch(() => failure("Windows tercihleri uygulanamadı."))
  }, [hydrated, tray, notifications, afterLaunch, failure])
  useEffect(() => {
    if (!isTauri()) return
    getVersion().then(setVersion).catch(() => failure("Sürüm bilgisi okunamadı."))
    invoke<boolean>("startup").then(setAutoStart).catch(e => failure(String(e))).finally(() => setStartupBusy(false))
  }, [failure])
  const toggleStartup = async () => {
    setStartupBusy(true)
    try {
      const next = await invoke<boolean>("startup", { enabled: !autoStart })
      setAutoStart(next)
      appendActivity("Windows başlangıcı", next ? "Açıldı" : "Kapatıldı")
    } catch (e) { failure(String(e)) } finally { setStartupBusy(false) }
  }

  const paths = JSON.stringify(games.map(g => g.exe))
  useEffect(() => {
    if (!isTauri() || paths === "[]") return
    let alive = true
    const files: string[] = JSON.parse(paths)
    invoke<[boolean,string | null][]>("inspect_files", { paths: files }).then(values => {
      if (!alive) return
      const images: Record<string,string> = {}
      const found = new Set<string>()
      values.forEach(([exists,icon],i) => {
        if (exists) found.add(files[i])
        if (icon) images[files[i]] = icon
      })
      setIcons(images)
      setGames(prev => prev.map(g => ({ ...g, installed: found.has(g.exe) })))
    }).catch(() => { if (alive) failure("Oyun dosyaları kontrol edilemedi.") })
    return () => { alive = false }
  }, [paths, fileRevision, failure])
  const artwork = (game: Game) => game.image.startsWith("data:") ? game.image : icons[game.exe] || game.image
  const iconOnly = (game: Game) => artwork(game).startsWith("data:image/png")
  const visibleGames = useMemo(() => {
    const filtered = games.filter(g => g.title.toLocaleLowerCase("tr").includes(query.toLocaleLowerCase("tr")))
    return [...filtered].sort((a, b) => {
      if (sort === "Favoriler önce") return Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title)
      if (sort === "En çok oynanan") return b.playedSeconds - a.playedSeconds || a.title.localeCompare(b.title)
      return sort === "Adı: Z–A" ? b.title.localeCompare(a.title) : a.title.localeCompare(b.title)
    })
  }, [games, query, sort])
  const mostPlayedGameId = leader(games)
  const refreshMonitors = useCallback(async (manual = false, poll = false) => {
    if (!isTauri()) {
      setMonitorError("Ekran modları yalnızca Windows uygulamasında okunabilir.")
      return
    }
    if (pendingRead.current) return
    pendingRead.current = true
    if (manual) setReading(true)
    try {
      // Keep the five-second connection check lightweight. Rebuild on change, focus or manual refresh.
      if (poll && lastSnapshot.current) {
        const snapshot = await invoke<MonitorItem[]>("read_monitors", { catalog: false })
        if (JSON.stringify(snapshot) === lastSnapshot.current) return
      }
      const screens = await invoke<MonitorItem[]>("read_monitors", { catalog: true })
      lastSnapshot.current = screens.every(screen => screen.modes?.length)
        ? JSON.stringify(screens.map(({ modes, ...info }) => info)) : ""
      setMonitors(previous => JSON.stringify(previous) === JSON.stringify(screens) ? previous : screens)
      setMonitorError("")
      if (manual) setNotice(`Ekranlar yenilendi. ${screens.length} etkin monitör bulundu.`)
    } catch (error) {
      lastSnapshot.current = ""
      setMonitors(previous => previous.map(({ modes, ...screen }) => screen))
      const message = typeof error === "string" ? error : "Windows ekranları okunamadı."
      setMonitorError(message)
      if (manual) failure(message)
    } finally {
      pendingRead.current = false
      setReading(false)
    }
  }, [failure])

  useEffect(() => {
    if (!hydrated) return
    const read = () => { if (!document.hidden) void refreshMonitors() }
    void refreshMonitors()
    if (!isTauri()) return
    const timer = window.setInterval(() => { if (!document.hidden) void refreshMonitors(false, true) }, 5000)
    window.addEventListener("focus", read)
    return () => { window.clearInterval(timer); window.removeEventListener("focus", read) }
  }, [hydrated, refreshMonitors])

  useEffect(() => {
    if (!monitors.length) return
    const preferred = resolveLegacyId(selectedMonitor, monitors) || monitors[0].id
    // Seed new profiles only after the user has chosen a screen in first-run setup.
    const screen = setupDone ? monitors.find(item => item.id === preferred) : undefined
    setSelectedMonitor(preferred)
    setKnown(previous => rememberScreens(previous, monitors))
    setDesktopProfile(previous => previous
      ? migrateTarget(previous, selectedMonitor, monitors)
      : screen ? profileForMonitor(screen) : null)
    setGames(previous => previous.map(game => {
      const launch = !game.launch.resolution && !game.launch.monitor && screen?.modes?.length
        ? profileForMonitor(screen)
        : migrateTarget(game.launch, selectedMonitor, monitors)
      return launch === game.launch ? game : { ...game, launch }
    }))
  }, [monitors, selectedMonitor, setupDone])

  const lookup = (id: string) => monitors.find(m => m.id === (id || selectedMonitor))
  const missing = (id: string) => {
    const model = known.find(m => m.id === (id || selectedMonitor))?.model
    return model ? `${model} · Bağlı değil` : "Monitör bağlı değil"
  }
  const engine = useSession(hydrated, setGames, appendActivity, setNotice, refreshMonitors)
  const { session } = engine
  const running = session?.id
  const activeGame = games.find(game => game.id === running)
  const currentId = session?.monitor || selectedMonitor
  const currentMonitor = lookup(currentId)
  const desktopMonitor = desktopProfile ? lookup(desktopProfile.monitor) : undefined
  const desktopIssue = desktopProfile && profileIssue(desktopProfile, desktopMonitor)
  const draftIssue = draft && profileIssue(draft.launch, lookup(draft.launch.monitor))
  const desktopSummary = desktopProfile
    ? `${desktopMonitor ? desktopMonitor.name + " · " + desktopMonitor.model : missing(desktopProfile.monitor)} · ${desktopProfile.resolution} · ${desktopProfile.refresh}${desktopIssue && desktopMonitor ? " · " + desktopIssue : ""}`
    : "Ayarlar’da bir masaüstü profili seçin."
  const chooseDefaultMonitor = (monitor: MonitorItem) => {
    setSelectedMonitor(monitor.id)
    appendActivity("Varsayılan oyun ekranı değiştirildi", `${monitor.model} · ${monitor.resolution}, ${monitor.refresh}`)
    setNotice(`${monitor.name} varsayılan oyun ekranı olarak ayarlandı.`)
  }
  const monitorPicker = (profile: Profile, update: (next: Profile) => void) => (
    <div className="editor-target">
      <Monitor/><span>HEDEF MONİTÖR</span>
      <select aria-label="Hedef monitör" value={profile.monitor} onChange={event => {
        const id = event.target.value
        const screen = lookup(id)
        if (screen?.modes?.length) update(selectMode(profile, screen, "monitor", id))
      }}>
        <option value="" disabled={!lookup("")?.modes?.length}>Varsayılan · {lookup("")?.model ?? missing("")}</option>
        {profile.monitor && !lookup(profile.monitor) && <option value={profile.monitor} disabled>{missing(profile.monitor)}</option>}
        {monitors.map(m => <option value={m.id} key={m.id} disabled={!m.modes?.length}>{m.name} · {m.model}</option>)}
      </select><ChevronDown/>
    </div>
  )
  const openEditor = (game: Game) => { setEditing(game); setDraft(JSON.parse(JSON.stringify(game))) }
  const toggleFavorite = (game: Game) => {
    setGames(prev => prev.map(g => g.id === game.id ? { ...g, favorite: !g.favorite } : g))
    appendActivity(game.favorite ? "Favorilerden çıkarıldı" : "Favorilere eklendi", game.title)
  }
  const updateCover = async (file: File) => {
    if (!file.type.startsWith("image/") || file.size > 12 * 1024 * 1024) { failure("12 MB boyutuna kadar bir görsel dosyası seçin."); return }
    const imageUrl = URL.createObjectURL(file)
    try {
      const image = new window.Image()
      image.crossOrigin = "anonymous"
      image.src = imageUrl
      await image.decode()
      const scale = Math.min(900 / image.naturalWidth, 1350 / image.naturalHeight, 1)
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(image.naturalWidth * scale)
      canvas.height = Math.round(image.naturalHeight * scale)
      const context = canvas.getContext("2d")
      if (!context) throw new Error("Canvas kullanılamıyor")
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const imageData = canvas.toDataURL("image/jpeg", 0.84)
      setDraft(current => current ? { ...current, image: imageData } : current)
      setNotice("Oyun kapağı güncellendi. Kaydetmek için profili kaydedin.")
    } catch {
      failure("Kapak görseli yüklenemedi. Başka bir görsel deneyin.")
    } finally {
      URL.revokeObjectURL(imageUrl)
    }
  }
  const launchGame = (game: Game, approved = false) => {
    if (!isTauri()) return failure("Oyunu Windows uygulamasından başlatın.")
    if (storage === "unreadable") return failure("Kayıtlar okunamadığı için oyun başlatılamıyor.")
    if (!game.installed) return failure("Oyun dosyası bulunamadı. Profildeki dosya konumunu güncelleyin.")
    const screen = lookup(game.launch.monitor)
    const mode = matchingMode(game.launch,screen)
    const desktop = desktopProfile && matchingMode(desktopProfile,desktopMonitor)
    if (!screen || !mode) return failure(profileIssue(game.launch,screen) || "Oyun modunu kontrol edin.")
    if (!desktopMonitor || !desktop) return failure("Genel masaüstü profili geçersiz. Ayarlar’dan güncelleyin.")
    if (!approved && (!game.source || game.source.startsWith("gog:"))) { setApproval(game); return }
    void engine.start(game, {monitor:screen.id,mode}, {monitor:desktopMonitor.id,mode:desktop})
  }
  const saveDraft = () => {
    if (!draft) return
    const mode = matchingMode(draft.launch, lookup(draft.launch.monitor))
    if (!mode) { failure(draftIssue || "Geçerli bir ekran modu seçin."); return }
    const launch = fromMode(draft.launch.monitor, mode)
    setGames(prev => prev.map(g => g.id === draft.id ? { ...g, image:draft.image, launch } : g))
    appendActivity("Profil kaydedildi", `${draft.title} · ${draft.launch.resolution}, ${draft.launch.refresh}`)
    setEditing(null); setDraft(null); inform("Profil değişiklikleri kaydedildi.")
  }
  const removeGame = () => {
    if (!editing) return
    setGames(prev => prev.filter(g => g.id !== editing.id)); appendActivity("Oyun kaldırıldı", editing.title)
    setEditing(null); setDraft(null); setShowDelete(false); setNotice("Oyun kütüphaneden kaldırıldı.")
  }
  const completeSetup = () => {
    setSetupDone(true); appendActivity("İlk kurulum tamamlandı", lookup(selectedMonitor)?.model ?? missing(selectedMonitor))
  }
  const addGames = (entries: Entry[]) => {
    const screen = lookup("")
    const launch = screen && setupDone ? profileForMonitor(screen) : emptyProfile
    setGames(previous => mergeEntries(previous, entries, launch))
    setFileRevision(v => v+1)
    setShowAdd(false); setQuery("")
    const detail = entries.length === 1 ? entries[0].title : `${entries.length} kayıt işlendi`
    appendActivity("Oyun kütüphanesi güncellendi", detail)
    inform("Kütüphane güncellendi · " + detail)
  }
  const relocate = async () => {
    if (!draft || !isTauri()) return
    try {
      const item = await invoke<Entry | null>("pick_game")
      if (!item) return
      if (games.some(g => g.id !== draft.id && (pathKey(g.exe) === pathKey(item.exe) || (item.source && item.source === g.source)))) {
        failure("Bu dosya başka bir oyuna bağlı."); return
      }
      const file = { exe:item.exe, installed:true, source:item.source || draft.source, build:item.build, image:item.icon || "/covers/game-default.png" }
      setDraft(prev => prev && prev.id === draft.id ? { ...prev, ...file, image:prev.image.startsWith("data:image/jpeg") ? prev.image : file.image } : prev)
      setGames(prev => prev.map(g => g.id === draft.id ? { ...g, ...file, image:g.image.startsWith("data:image/jpeg") ? g.image : file.image } : g))
      appendActivity("Dosya konumu güncellendi", draft.title)
      setNotice("Yeni dosya konumu kaydedildi.")
    } catch (e) { failure(String(e)) }
  }
  const toggle = (label: string, hint: string, on: boolean, change: () => void, disabled = false) =>
    <div className="setting-row"><div><strong>{label}</strong><span>{hint}</span></div>
      <button role="switch" aria-checked={on} className={`switch ${on ? "on" : ""}`} onClick={change} disabled={disabled || !isTauri()} aria-label={label}><span/></button></div>

  return (
    <main className="app-shell" style={{ "--background": style.colors.background, "--panel": style.colors.panel, "--amber": style.colors.accent } as React.CSSProperties}>
      <header className="titlebar" data-tauri-drag-region="deep">
        <div className="brand"><div className="brand-mark"><span /><span /><span /></div><span className="brand-name">pixel shift</span><span className="brand-divider" /><span className="brand-product">OYUN PROFİL YÖNETİCİSİ</span></div>
        <div className="window-caption">ELAR <span>·</span> {version && `v${version}`}</div>
        <div className="window-controls" aria-label="Pencere denetimleri" data-tauri-drag-region="false">
          <button aria-label="Küçült" onClick={() => controlWindow("minimize")}>−</button>
          <button aria-label="Büyüt veya geri yükle" onClick={() => controlWindow("toggleMaximize")}>□</button>
          <button aria-label="Kapat" onClick={() => controlWindow("close")}>×</button>
        </div>
      </header>

      <div className="app-body">
        <nav className="rail" aria-label="Ana gezinme">
          <div className="rail-top">
            <button className={`rail-button ${activeView === "library" ? "active" : ""}`} onClick={() => setActiveView("library")} title="Oyunlar"><Gamepad2 /><span>Oyunlar</span></button>
            <button className={`rail-button ${activeView === "monitors" ? "active" : ""}`} onClick={() => setActiveView("monitors")} title="Monitörler"><Monitor /><span>Monitörler</span></button>
            <button className={`rail-button ${activeView === "activity" ? "active" : ""}`} onClick={() => setActiveView("activity")} title="Etkinlik"><History /><span>Etkinlik</span></button>
            <button className={`rail-button ${activeView === "guide" ? "active" : ""}`} onClick={() => setActiveView("guide")} title="Oyun Rehberi"><BookOpen/><span>Rehber</span></button>
          </div>
          <div className="rail-bottom">
            <button className={`rail-button ${activeView === "about" ? "active" : ""}`} onClick={() => setActiveView("about")} title="Hakkında"><Info/><span>Hakkında</span></button>
            <button className={`rail-button ${activeView === "settings" ? "active" : ""}`} onClick={() => setActiveView("settings")} title="Ayarlar"><Settings2 /><span>Ayarlar</span></button><div className="rail-version">PIXEL SHIFT <span>01</span></div></div>
        </nav>

        <section className="workspace">
          <div className="topline"><div className="breadcrumbs"><span>PIXEL SHIFT</span><span className="crumb-slash">/</span><strong>{labels[activeView].toLocaleUpperCase("tr")}</strong></div><div className="top-actions"><span className="status-dot" />{running ? "Oturum etkin" : "Sistem hazır"}<button className="help-button" title="Yardım" onClick={() => setNotice("Mod değişirse görüntüyü 15 saniye içinde onaylayın. Oyun kapanınca genel masaüstü profili uygulanır.")}><CircleHelp /></button></div></div>

          {activeView === "library" && <>
            <section className="hero-row"><div><div className="eyebrow"><span className="eyebrow-line" />OYUN ALANI <span className="eyebrow-index">01 — 04</span></div><h1>Oyun kütüphanesi</h1><p className="intro">Oyunlarını ekle ve ekran profillerini düzenle.</p></div><button className="primary-button add-game-top" onClick={() => setShowAdd(true)}><Plus />Oyun ekle</button></section>
            <div className="library-toolbar"><div className="library-count"><span className="count-number">{String(games.length).padStart(2, "0")}</span><span>OYUN KAYITLI</span></div><div className="toolbar-controls"><label className="search-box"><Search /><input aria-label="Oyun ara" placeholder="Kütüphanede ara" value={query} onChange={e => setQuery(e.target.value)} /><kbd>⌘ K</kbd></label><label className="sort-select"><ArrowDownUp /><select aria-label="Sıralama" value={sort} onChange={e => setSort(e.target.value)}><option>Adı: A–Z</option><option>Adı: Z–A</option><option>Favoriler önce</option><option>En çok oynanan</option></select><ChevronDown /></label></div></div>
            {(session || engine.pending) && <div className="running-banner" role="status"><span className="live-pip"/>
              <div><strong>{activeGame?.title || "Oturum hazırlanıyor"}</strong>
                <span>{session?.message} {session?.phase === "playing" && " · " + formatPlayTime(session.seconds)}</span></div>
              {session?.phase === "waiting" && <button onClick={() => engine.respond(false)}>Beklemeyi iptal et</button>}
            </div>}
            {visibleGames.length > 0 ? <div className="game-grid">{visibleGames.map((game, index) => <article className={`game-card ${running === game.id ? "is-running" : ""}`} key={game.id} style={{ "--game-accent": game.color } as React.CSSProperties} tabIndex={0} aria-label={`${game.title} profil ayarları. Açmak için Enter tuşuna basın.`} onClick={() => openEditor(game)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openEditor(game) } }}>
              {game.id === mostPlayedGameId && <FlameFrame/>}
              <div className="cover-wrap"><Image src={artwork(game)} alt={`${game.title} oyun posteri`} fill sizes="(max-width: 850px) 34vw, (max-width: 1199px) 18vw, 170px" className={`cover-image ${iconOnly(game) ? "game-icon" : ""}`} priority={index < 2} unoptimized onError={event => { if (!event.currentTarget.src.includes("game-default.png")) event.currentTarget.src = "/covers/game-default.png" }} /><div className="cover-shade"/><div className="cover-topline"><span className="cover-tag" title={game.installed ? game.publisher : "Profil düzenleyicisinden dosya seçin"}>{game.installed ? game.publisher : "Dosya yok"}</span><div className="cover-controls"><button className={`favorite-toggle ${game.favorite ? "is-favorite" : ""}`} aria-label={game.favorite ? `${game.title} favorilerden çıkar` : `${game.title} favorilere ekle`} aria-pressed={game.favorite} onClick={event => { event.stopPropagation(); toggleFavorite(game) }}><Star fill={game.favorite ? "currentColor" : "none"}/></button><button className="card-more" aria-label={`${game.title} profil ayarları`} onClick={event => { event.stopPropagation(); openEditor(game) }}><MoreHorizontal /></button></div></div><div className="cover-title-wrap"><span className="game-index" title={profileIssue(game.launch, lookup(game.launch.monitor))}>
                {profileIssue(game.launch, lookup(game.launch.monitor)) && <b className="mode-alert">⚠ </b>}
                {game.launch.resolution || "Profil seçin"} {game.launch.refresh && <i>·</i>} {game.launch.refresh}
              </span><h2>{game.title}</h2><div className="poster-meta"><span><Clock3/>{formatPlayTime(game.playedSeconds)}</span><span>{game.launch.ratio}</span></div><button className="play-button" onClick={event => { event.stopPropagation(); launchGame(game) }} disabled={Boolean(running) || engine.pending}><Play fill="currentColor" />Başlat</button></div>{running === game.id && <span className="game-live-label"><span className="live-pip"/>{session?.phase === "playing" ? "OYUNDA" : "OTURUM"}</span>}</div>
            </article>)}</div> : !games.length ? <div className="empty-state"><Gamepad2/><h3>İlk oyununu ekle</h3>
              <p>Kurulu oyunları tara veya bilgisayarından bir oyun dosyası seç.</p>
              <button className="secondary-button" onClick={() => setShowAdd(true)}>Kütüphaneyi oluştur</button>
            </div> : <div className="empty-state"><Search /><h3>Aramanızla eşleşen oyun yok</h3><p>Farklı bir oyun adı deneyin veya arama metnini temizleyin.</p><button className="secondary-button" onClick={() => setQuery("")}>Aramayı temizle</button></div>}
            <div className="library-footer"><span><ShieldCheck />Ekran profilleri bu cihazda saklanır</span><span>YEREL KÜTÜPHANE</span></div>
          </>}

          {activeView === "monitors" && <MonitorManagement monitors={monitors} selectedMonitor={selectedMonitor} onSelect={chooseDefaultMonitor} onRefresh={() => refreshMonitors(true)} reading={reading}
            status={monitorError || (selectedMonitor && !lookup("") ? missing("") : "")}/>}

          {activeView === "activity" && <section className="subview"><div className="eyebrow"><span className="eyebrow-line"/>SİSTEM KAYDI <span className="eyebrow-index">03</span></div><div className="subview-heading"><div><h1>Etkinlik geçmişi</h1><p className="intro">Profil değişiklikleri ve oyun oturumları.</p></div><span className="history-count">{activity.length} KAYIT</span></div><div className="timeline">{activity.length ? activity.map((item, index) => <article className="timeline-item" key={`${item.time}-${index}`}><div className="timeline-marker">{item.error ? <TriangleAlert className="mode-alert"/> : index === 0 ? <Activity/> : <Check/>}</div><div className="timeline-copy"><strong>{item.title}</strong><span>{item.detail}</span></div><time>{item.time}</time></article>) : <div className="empty-state"><History/><h3>Henüz etkinlik yok</h3><p>Oyun başlatma ve profil değişiklikleriniz burada görünür.</p></div>}</div></section>}

          {activeView === "guide" && <GameGuide games={games}/>}
          {activeView === "about" && <section className="subview">
            <div className="eyebrow"><span className="eyebrow-line"/>HAKKINDA</div>
            <h1>Pixel Shift</h1><p className="intro">Windows için oyun profili yöneticisi</p>
            <div className="guide-card about">
              <div className="brand"><div className="brand-mark"><span/><span/><span/></div><span className="brand-name">pixel shift</span></div>
              <p>Geliştirici <strong>ELAR</strong></p><p>Uygulama sürümü <strong>{version || "Okunamadı"}</strong></p>
              <p>Platform <strong>Windows · Tauri 2 · WebView2</strong></p>
              <p>Oyunlar, profiller ve etkinlikler yerel olarak saklanır. Süre yalnızca Pixel Shift ile başlatılan ve doğrulanan oyun sürecinde ölçülür.</p>
            </div>
          </section>}

          {activeView === "settings" && <section className="subview"><div className="eyebrow"><span className="eyebrow-line"/>TERCİHLER <span className="eyebrow-index">04</span></div><div className="subview-heading"><div><h1>Uygulama ayarları</h1><p className="intro">PIXEL SHIFT&apos;ın bu cihazdaki davranışını özelleştirin.</p></div></div><div className="settings-panel">
            <div className="desktop-settings">
              <div className="settings-section-title"><span>GENEL MASAÜSTÜ PROFİLİ</span><p>Oyun kapandığında bu profil uygulanır. Oturum sırasında yapılan düzenlemeler bir sonraki oyunda geçerli olur.</p></div>
              {desktopProfile ? <>
                {monitorPicker(desktopProfile, setDesktopProfile)}
                <ProfileEditorSection profile={desktopProfile} screen={desktopMonitor} update={setDesktopProfile}/>
              </> : <p className="field-warning">Profil oluşturmak için bir monitör bağlayın.</p>}
            </div>
            <div className="settings-section-title"><span>WINDOWS</span><p>Başlangıç ve bildirim alanı tercihleri</p></div>
            {toggle("Windows ile başlat", "Bu uygulamayı oturum açıldığında çalıştır.", autoStart, toggleStartup, startupBusy)}
            {toggle("Sistem tepsisine küçült", "Küçült ve kapat düğmeleri pencereyi gizler. Çıkmak için tepsi menüsünü kullan.", tray, () => setTray(!tray))}
            {toggle("Windows bildirimleri", "Oyun ekleme ve profil kaydetme bildirimleri.", notifications, () => setNotifications(!notifications))}
            {toggle("Oyun açılınca tepsiye küçült", "Gerçek oyun süreci doğrulandığında pencereyi gizle.", afterLaunch, () => setAfterLaunch(!afterLaunch))}
            <div className="settings-section-title"><span>GÖRÜNÜM</span><p>Bir temaya dokunarak renklerini geri yükleyebilirsin.</p></div>
            <div className="personalize">
              <div className="choices">{(Object.keys(themes) as (keyof typeof themes)[]).map(theme =>
                <button key={theme} className="secondary-button" aria-pressed={style.theme === theme} onClick={() => setStyle({theme, colors:themes[theme]})}>{theme}</button>)}</div>
              <div className="swatches">{(Object.keys(style.colors) as (keyof Palette)[]).map(key => <label key={key}>
                <input type="color" value={style.colors[key]} onChange={event => setStyle({ ...style, colors:{ ...style.colors, [key]:event.target.value } })}/>
                {{background:"Arka plan", panel:"Paneller", accent:"Vurgu"}[key]}</label>)}</div>
            </div>
            <div className="settings-bottom"><span>PIXEL SHIFT · ELAR <strong>{version}</strong></span>
            {!isTauri() && <button onClick={() => {
              try { downloadProfiles() } catch { setNotice("Profiller dışa aktarılamadı.") }
            }}>Profilleri dışa aktar</button>}
            <button onClick={() => { setSetupDone(false); setSetupStep(0); setNotice("İlk kurulum sıfırlandı.") }}><RefreshCw/>İlk kurulumu sıfırla</button></div></div></section>}
        </section>

        <aside className="inspector">
          <div className="inspector-heading"><span>EKRAN DURUMU</span><button aria-label="Ekran bilgilerini yenile" disabled={reading} onClick={() => refreshMonitors(true)}><RefreshCw/></button></div>
          <div className="active-monitor-visual"><div className="mini-monitor"><div className="mini-screen"><div/><span>{running ? "OYUN" : "MASAÜSTÜ"}</span></div><div className="mini-stand"/></div>{currentMonitor && !monitorError && <span className="monitor-ready-dot"/>}</div>
          <div className="active-monitor-name"><span>{running ? "AKTİF OYUN EKRANI" : "VARSAYILAN OYUN EKRANI"}</span><strong>{currentMonitor?.name ?? "Ekran bulunamadı"}</strong><small>{currentMonitor?.model ?? missing(currentId)}</small></div>
          <div className="inspector-rule"/>
          <div className="resolution-block">
            <div className="resolution-label"><span>EKRAN BİLGİLERİ</span><span>{monitorError ? "SON OKUMA" : currentMonitor ? "GÜNCEL" : "BAĞLI DEĞİL"}</span></div>
            <strong className="resolution-value">{currentMonitor?.resolution ?? "—"}</strong>
            {currentMonitor && <div className="resolution-meta"><span>{aspectRatio(currentMonitor.resolution)}</span><span>{currentMonitor.refresh}</span></div>}
            {monitorError && <p className="field-warning">{monitorError}</p>}
          </div>
          {session && <div className="inspector-running"><div className="running-title"><span className="live-pip"/>OYUN OTURUMU</div>
            <strong>{activeGame?.title}</strong><p>{session.message}</p>
            {session.phase === "waiting" && <button onClick={() => engine.respond(false)}>Beklemeyi iptal et</button>}
            {session.phase === "playing" && <p>Bu oturum · {session.seconds} sn</p>}
          </div>}
          <div className="inspector-rule"/>
          <div className="quick-settings"><div className="quick-title"><span>BAŞLATMA DAVRANIŞI</span></div><div className="quick-row"><span><Monitor/>Hedef monitör</span><strong>{currentMonitor?.name ?? "—"}</strong></div><div className="quick-row"><span><Power/>Oyun kapanınca</span><strong>{desktopProfile ? desktopProfile.resolution : "—"}</strong></div></div>
          <section className="recent-activity" aria-label="Son etkinlikler"><div className="recent-activity-heading"><span>SON ETKİNLİKLER</span><button onClick={() => setActiveView("activity")}>Tümünü gör<ArrowRight/></button></div>{activity.length ? activity.slice(0, 3).map((item, index) => <button className="recent-activity-row" key={`${item.time}-${index}`} onClick={() => setActiveView("activity")}><span className="recent-activity-mark">{item.error ? <TriangleAlert className="mode-alert"/> : index === 0 ? <Activity/> : <Check/>}</span><span className="recent-activity-copy"><strong>{item.title}</strong><small>{item.detail}</small><time>{item.time}</time></span></button>) : <div className="recent-activity-empty"><strong>Henüz etkinlik yok</strong><span>Oyun ve profil hareketleri burada görünür.</span></div>}</section>
        </aside>
      </div>

      <footer className="statusbar"><span><span className="status-dot"/>Hazır</span><span className="status-separator"/><span><Monitor/>{monitors.length} monitör</span><span className="status-separator"/><span><Gamepad2/>{games.length} oyun</span><span className="status-spacer"/><span>{isTauri() && hydrated ? "PIXEL SHIFT" : "PIXEL SHIFT PROTOTİPİ"} <i>·</i> WINDOWS 11</span></footer>

      {notice && <div role="status" className="toast"><CheckCircle2/><span>{notice}</span><button aria-label="Bildirimi kapat" onClick={() => setNotice("")}><X/></button></div>}

      {setupDone === false && hydrated && <div className="modal-backdrop setup-backdrop"><section className="setup-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title"><div className="setup-brand"><div className="brand-mark"><span/><span/><span/></div><span>PIXEL SHIFT <i>İLK KURULUM</i></span><button className="modal-close" aria-label="Pencereyi kapat" onClick={() => setSetupDone(true)}><X/></button></div><div className="setup-progress"><span className={setupStep >= 0 ? "current" : ""}/><span className={setupStep >= 1 ? "current" : ""}/><span className={setupStep >= 2 ? "current" : ""}/></div>
        {setupStep === 0 ? <><div className="setup-kicker">ADIM 1 / 3 <span>·</span> EKRAN SEÇİMİ</div><h2 id="setup-title">Oyun ekranınızı seçin</h2><p className="setup-description">Bu ekran varsayılan oyun monitörünüz olacak. Bu tercih istediğiniz zaman değiştirilebilir.</p><div className="setup-monitor-list">
          {(!monitors.length || monitorError || (selectedMonitor && !lookup(""))) && <div className="field-warning">
            {monitorError || (selectedMonitor ? missing("") : "Etkin ekran bulunamadı.")} <button className="secondary-button" onClick={() => refreshMonitors(true)}>Yenile</button>
          </div>}
          {monitors.map(m => <button className={`setup-monitor-option ${selectedMonitor === m.id ? "chosen" : ""}`} key={m.id} onClick={() => chooseDefaultMonitor(m)}><div className="setup-monitor-icon"><Monitor/></div><span><strong>{m.name}</strong><small>{m.model} · {m.resolution} · {m.refresh}</small></span><span className="radio-dot">{selectedMonitor === m.id && <i/>}</span></button>)}</div><div className="setup-footer"><span>1 / 3</span>
          {isTauri() && storage === "empty" && <label className="profile-import">
            Tarayıcı profillerini içe aktar
            <input type="file" accept=".json,application/json" onChange={async event => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (!file) return
              try {
                await importProfiles(file)
                window.location.reload()
              } catch {
                setNotice("Profiller aktarılamadı. Dosyayı ve depolama alanını kontrol edin.")
              }
            }}/>
          </label>}
          <button className="primary-button" onClick={() => setSetupStep(1)}>Devam et<ArrowRight/></button></div></> : setupStep === 1 ? <>
            <div className="setup-kicker">ADIM 2 / 3 · OYUNLAR</div><h2 id="setup-title">Oyunlarını ekle</h2>
            <p className="setup-description">Kurulu oyunları tara veya EXE ve Windows kısayollarını seç. Bu adımı daha sonra da tamamlayabilirsin.</p>
            <button className="secondary-button" onClick={() => setShowAdd(true)}><FolderPlus/>Oyun ekle · {games.length} kayıt</button>
            <div className="setup-footer"><button className="back-button" onClick={() => setSetupStep(0)}><ArrowLeft/>Geri</button><span>2 / 3</span>
              <button className="primary-button" onClick={() => setSetupStep(2)}>Devam et<ArrowRight/></button></div></> : <><div className="setup-kicker">ADIM 3 / 3 <span>·</span> HAZIRSINIZ</div><div className="setup-complete-mark"><Check/></div><h2 id="setup-title">Oyun alanınız hazır</h2><p className="setup-description">{games.length} oyun ve {lookup("")?.name ?? missing("")}. Her oyuna özel ekran profili şimdi oluşturabilirsiniz.</p><div className="setup-summary"><span><Gamepad2/>Oyun kütüphanesi<strong>{games.length} oyun</strong></span><span><Monitor/>Varsayılan ekran<strong>{monitors.find(m => m.id === selectedMonitor)?.name}</strong></span></div><div className="setup-footer"><button className="back-button" onClick={() => setSetupStep(1)}><ArrowLeft/>Geri</button><span>3 / 3</span><button className="primary-button" onClick={completeSetup}>PIXEL SHIFT&apos;ı kullan<Check/></button></div></>}
      </section></div>}

      {editing && draft && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) { setEditing(null); setDraft(null) } }}><section className="editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title"><header className="editor-header"><div className="editor-game-art" style={{ backgroundImage: `url(${artwork(draft)})` }}/><div><span className="eyebrow-small">OYUN PROFİLİ / DÜZENLE</span><h2 id="editor-title">{editing.title}</h2><span className="editor-publisher">{editing.publisher}</span><label className="editor-cover-change"><ImagePlus/><span>Kapağı değiştir</span><input type="file" accept="image/*" aria-label="Yeni oyun kapağı seç" onChange={event => { const file = event.target.files?.[0]; if (file) void updateCover(file); event.target.value = "" }}/></label></div><button className="modal-close" aria-label="Düzenleyiciyi kapat" onClick={() => { setEditing(null); setDraft(null) }}><X/></button></header><div className="editor-scroll">
        {monitorPicker(draft.launch, launch => setDraft({ ...draft, launch }))}
        <ProfileEditorSection profile={draft.launch} screen={lookup(draft.launch.monitor)}
          update={launch => setDraft({ ...draft, launch })}/>
        <div className="editor-note"><ShieldCheck/><div>
          <strong>Oyun kapanınca · Genel masaüstü profili</strong>
          <p>{desktopSummary}</p>
          <p>Bu profili Ayarlar’dan değiştirebilirsiniz.</p>
        </div></div>
        <div className="exe-row"><HardDrive/><span><small>OYUN DOSYASI{!draft.installed && " · BULUNAMADI"}</small><strong title={draft.exe}>{draft.exe}</strong></span><button disabled={running === draft.id} onClick={relocate}>Değiştir</button></div></div><footer className="editor-footer"><button className="remove-button" disabled={running === draft.id} onClick={() => setShowDelete(true)}><Trash2/>Oyunu kaldır</button><span className="editor-unsaved">Değişiklikler kaydedilmedi</span><button className="secondary-button" onClick={() => { setEditing(null); setDraft(null) }}>İptal</button><button className="primary-button" onClick={saveDraft} disabled={Boolean(draftIssue)}><Check/>Profili kaydet</button></footer></section></div>}

      {showAdd && <LibraryPicker close={() => setShowAdd(false)} add={addGames} log={appendActivity}/>}

      {approval && <div className="modal-backdrop"><section className="small-modal" role="dialog" aria-label="Oyunu başlat">
        <h2>{approval.title}</h2><p>Bu dosyaya güveniyorsanız başlatın. Ekran modu değişirse 15 saniye içinde onay vermeniz gerekir.</p>
        <p style={{overflowWrap:"anywhere"}}>{approval.exe}</p><div className="small-modal-footer">
          <button className="secondary-button" onClick={() => setApproval(null)}>Vazgeç</button>
          <button className="primary-button" onClick={() => { setApproval(null); launchGame(approval,true) }}>Oyunu başlat</button>
        </div></section></div>}
      {session && (session.phase === "confirmGame" || session.phase === "confirmDesktop") && <div className="modal-backdrop">
        <section className="small-modal" role="alertdialog" aria-label="Görüntüyü doğrula">
          <h2>{session.message}</h2><p>Onay vermezseniz önceki ekran modu {session.remaining} saniye içinde geri yüklenecek.</p>
          <div className="small-modal-footer">
            <button className="secondary-button" onClick={() => engine.respond(false)}>Geri dön</button>
            <button className="primary-button" onClick={() => engine.respond(true)}>{session.phase === "confirmGame" ? "Onayla ve başlat" : "Görüntüyü koru"}</button>
          </div>
        </section></div>}
      {engine.error && <div className="modal-backdrop"><section className="small-modal" role="alertdialog" aria-label="Oturum hatası">
        <h2>Oturum tamamlanamadı</h2><p>{engine.error}</p>
        <div className="small-modal-footer">
          <button className="secondary-button" onClick={engine.retry}>Ekran kurtarmayı dene</button>
          <button className="primary-button" onClick={engine.dismiss}>Kapat</button>
        </div></section></div>}


      {showDelete && <div className="modal-backdrop"><section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-title"><div className="delete-icon"><Trash2/></div><h2 id="delete-title">Oyun kaldırılsın mı?</h2><p><strong>{editing?.title}</strong> ve bu oyuna ait ekran profili kütüphanenizden kaldırılacak.</p><div className="small-modal-footer"><button className="secondary-button" onClick={() => setShowDelete(false)}>Vazgeç</button><button className="danger-button" onClick={removeGame}>Oyunu kaldır</button></div></section></div>}
    </main>
  )
}

function MonitorManagement({ monitors, selectedMonitor, onSelect, onRefresh, reading, status }: { reading: boolean; status: string; monitors: MonitorItem[]; selectedMonitor: string; onSelect: (monitor: MonitorItem) => void; onRefresh: () => void }) {
  return <section className="subview"><div className="eyebrow"><span className="eyebrow-line"/>DONANIM <span className="eyebrow-index">02</span></div><div className="subview-heading"><div><h1>Monitörler</h1><p className="intro">Varsayılan oyun ekranını seçin. {isTauri() ? "Windows’un etkin ekranları gösteriliyor." : "Tarayıcı önizlemesi"}</p></div><button className="secondary-button monitor-refresh" disabled={reading} onClick={onRefresh}><RefreshCw/>{reading ? "Yenileniyor…" : "Yenile"}</button></div>
    {status && <p className="field-warning" role="status">{status} Kayıtlarınız korunuyor.</p>}
    {monitors.length ? <div className="monitor-list">{monitors.map((monitor, index) => {
      const isSelected = monitor.id === selectedMonitor
      return <article className={`monitor-card ${isSelected ? "monitor-selected" : ""}`} key={monitor.id}><div className="monitor-art"><div className="monitor-bezel"><div className="monitor-screen"><div className="screen-shine"/><span>{String(index + 1).padStart(2, "0")}</span></div><div className="monitor-stand"/></div></div><div className="monitor-info"><div className="monitor-name-row"><h2>{monitor.name}</h2>{isSelected && <span className="default-badge"><Check/>VARSAYILAN</span>}</div><p>{monitor.model}</p><div className="monitor-specs"><span><Monitor/>{monitor.resolution}</span><span><Activity/>{monitor.refresh}</span><span>{monitor.modes?.length ? `${monitor.modes.length} mod` : "Mod listesi yok"}</span></div></div><div className="monitor-card-action">{isSelected ? <span className="selected-label"><CheckCircle2/>Varsayılan oyun ekranı</span> : <button className="secondary-button" onClick={() => onSelect(monitor)}>Oyun ekranı yap</button>}</div></article>
    })}</div> : <div className="monitor-empty"><Monitor/><h2>Monitör bulunamadı</h2><p>Ekran bağlantısını kontrol edip Yenile’ye basın.</p></div>}
    <div className="monitor-note"><CircleHelp/><p>Varsayılan ekranı kullanan profiller seçiminizi izler. Belirli bir monitöre bağlanan profillerin hedefi korunur.</p></div>
  </section>
}

function ProfileEditorSection({ profile, screen, update }: {
  profile: Profile; screen?: MonitorItem; update: (next: Profile) => void
}) {
  const { ratios, resolutions, rates, selected } = modeOptions(profile, screen)
  const issue = profileIssue(profile, screen)
  const change = (field: "ratio" | "resolution" | "refresh", value: string) => {
    if (screen) update(selectMode(profile, screen, field, value))
  }
  const ratio = ratios.includes(profile.ratio) ? profile.ratio : ""
  const resolution = resolutions.includes(profile.resolution) ? profile.resolution : ""
  return <section className="profile-section">
    <div className="editor-fields">
      <label className="editor-field"><span>EN-BOY ORANI</span>
        <select value={ratio} disabled={!ratios.length} onChange={event => change("ratio", event.target.value)}>
          {!ratio && <option value="" disabled>Oran seçin</option>}
          {ratios.map(value => <option key={value}>{value}</option>)}
        </select><ChevronDown/>
      </label>
      <label className="editor-field"><span>ÇÖZÜNÜRLÜK</span>
        <select value={resolution} disabled={!resolutions.length} onChange={event => change("resolution", event.target.value)}>
          {!resolution && <option value="" disabled>Çözünürlük seçin</option>}
          {resolutions.map(value => <option key={value}>{value}</option>)}
        </select><ChevronDown/>
      </label>
      <label className="editor-field"><span>YENİLEME HIZI</span>
        <select value={selected ? rateKey(selected) : ""} disabled={!rates.length} onChange={event => change("refresh", event.target.value)}>
          {!selected && <option value="" disabled>Hz seçin</option>}
          {rates.map(mode => <option key={rateKey(mode)} value={rateKey(mode)}>{rateLabel(mode, rates)}</option>)}
        </select><ChevronDown/>
      </label>
    </div>
    {issue && <p className="field-warning" role="status">{issue} {profile.resolution && `Kayıtlı seçim: ${profile.ratio} · ${profile.resolution} · ${profile.refresh}`}</p>}
    {screen && <div className="profile-inline-monitor"><Monitor/><span>GÜNCEL</span>
      <strong>{screen.model}</strong><span className="inline-spec">{screen.resolution} · {screen.refresh}</span>
    </div>}
  </section>
}
