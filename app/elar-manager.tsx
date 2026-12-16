"use client"

import { useEffect, useMemo, useState } from "react"
import Image from "next/image"
import { isTauri } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { downloadProfiles, importProfiles, storageKey } from "@/lib/profile-transfer"
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown,
  CircleHelp, Clock3, FolderPlus, Gamepad2, HardDrive, Headphones, History,
  ImagePlus, ListFilter, Monitor, MoreHorizontal, Play, Plus, Power, RefreshCw,
  Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Square, Star, Trash2, X
} from "lucide-react"

type MonitorItem = { id: string; name: string; model: string; resolution: string; refresh: string; primary?: boolean }
type Profile = { monitor: string; ratio: string; resolution: string; refresh: string }
type Game = { id: string; title: string; publisher: string; image: string; color: string; launch: Profile; desktop: Profile; exe: string; installed: boolean; favorite: boolean; playTimeMinutes: number }
type ActivityItem = { title: string; detail: string; time: string }

const ratios: Record<string, string[]> = {
  "16:9": ["3840 × 2160", "2560 × 1440", "1920 × 1080", "1600 × 900", "1280 × 720"],
  "16:10": ["2560 × 1600", "1920 × 1200", "1680 × 1050", "1440 × 900", "1280 × 800"],
  "4:3": ["1600 × 1200", "1440 × 1080", "1280 × 960", "1024 × 768", "800 × 600"],
  "5:4": ["1280 × 1024", "1024 × 819", "800 × 640"]
}
const defaultMonitors: MonitorItem[] = [
  { id: "m1", name: "Oyun Monitörü", model: "LG UltraGear 27GP850", resolution: "2560 × 1440", refresh: "165 Hz", primary: true },
  { id: "m2", name: "İkinci Ekran", model: "Dell UltraSharp U2722D", resolution: "2560 × 1440", refresh: "60 Hz" }
]
const profileForMonitor = (monitor: MonitorItem): Profile => ({ monitor: monitor.id, ratio: "16:9", resolution: monitor.resolution, refresh: monitor.refresh })
const defaultDesktopProfile = profileForMonitor(defaultMonitors[0])
const initialGames: Game[] = [
  { id: "cs2", title: "Counter-Strike 2", publisher: "Valve", image: "/covers/cs2.png", color: "#a48e69", launch: { monitor: "m1", ratio: "4:3", resolution: "1280 × 960", refresh: "165 Hz" }, desktop: { monitor: "m1", ratio: "16:9", resolution: "2560 × 1440", refresh: "165 Hz" }, exe: ".../Steam/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe", installed: true, favorite: false, playTimeMinutes: 1480 },
  { id: "pubg", title: "PUBG: BATTLEGROUNDS", publisher: "KRAFTON, Inc.", image: "/covers/pubg.png", color: "#918b69", launch: { monitor: "m1", ratio: "16:9", resolution: "1920 × 1080", refresh: "165 Hz" }, desktop: { monitor: "m1", ratio: "16:9", resolution: "2560 × 1440", refresh: "165 Hz" }, exe: ".../Steam/steamapps/common/PUBG/TslGame/Binaries/Win64/TslGame.exe", installed: true, favorite: false, playTimeMinutes: 960 },
  { id: "valorant", title: "VALORANT", publisher: "Riot Games", image: "/covers/valorant.png", color: "#a05e4f", launch: { monitor: "m1", ratio: "16:9", resolution: "1920 × 1080", refresh: "165 Hz" }, desktop: { monitor: "m1", ratio: "16:9", resolution: "2560 × 1440", refresh: "165 Hz" }, exe: ".../Riot Games/VALORANT/live/VALORANT.exe", installed: true, favorite: false, playTimeMinutes: 540 },
  { id: "apex", title: "Apex Legends", publisher: "Electronic Arts", image: "/covers/apex.png", color: "#96715e", launch: { monitor: "m1", ratio: "16:9", resolution: "1920 × 1080", refresh: "165 Hz" }, desktop: { monitor: "m1", ratio: "16:9", resolution: "2560 × 1440", refresh: "165 Hz" }, exe: ".../Steam/steamapps/common/Apex Legends/r5apex.exe", installed: true, favorite: false, playTimeMinutes: 0 }
]
const starterActivity: ActivityItem[] = [
  { title: "Profil hazırlandı", detail: "Counter-Strike 2 · 1280 × 960, 165 Hz", time: "Bugün, 14:32" },
  { title: "Monitör tanındı", detail: "LG UltraGear 27GP850 · Oyun Monitörü", time: "Bugün, 14:30" },
  { title: "PIXEL SHIFT başlatıldı", detail: "Oturum açılışında çalıştırma kapalı", time: "Bugün, 14:29" }
]
const timeNow = () => new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" }).format(new Date())
const formatPlayTime = (minutes: number) => {
  if (minutes === 0) return "Henüz oynanmadı"
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours ? `${hours} sa${remainder ? ` ${remainder} dk` : ""}` : `${remainder} dk`
}

export default function ElarManager() {
  const [games, setGames] = useState<Game[]>(initialGames)
  const [monitors, setMonitors] = useState<MonitorItem[]>(defaultMonitors)
  const [activity, setActivity] = useState<ActivityItem[]>(starterActivity)
  const [activeView, setActiveView] = useState("library")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState("Adı: A–Z")
  const [selectedMonitor, setSelectedMonitor] = useState("m1")
  const [desktopProfile, setDesktopProfile] = useState<Profile>(defaultDesktopProfile)
  const [setupDone, setSetupDone] = useState(false)
  const [setupStep, setSetupStep] = useState(0)
  const [setupMode, setSetupMode] = useState<"scan" | "manual">("scan")
  const [scanFinished, setScanFinished] = useState(false)
  const [editing, setEditing] = useState<Game | null>(null)
  const [draft, setDraft] = useState<Game | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null)
  const [currentDisplay, setCurrentDisplay] = useState<Profile>({ monitor: "m1", ratio: "16:9", resolution: "2560 × 1440", refresh: "165 Hz" })
  const [manualChanged, setManualChanged] = useState(false)
  const [showManualChange, setShowManualChange] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [selectedNewGame, setSelectedNewGame] = useState("")
  const [autoStart, setAutoStart] = useState(false)
  const [tray, setTray] = useState(true)
  const [notice, setNotice] = useState("")
  const [storage, setStorage] = useState<"loading" | "empty" | "ready" | "unreadable">("loading")
  const hydrated = storage !== "loading"

  const controlWindow = async (action: "minimize" | "toggleMaximize" | "close") => {
    if (!isTauri()) return
    try {
      await getCurrentWindow()[action]()
    } catch {
      setNotice("Pencere işlemi gerçekleştirilemedi.")
    }
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        const restoredGames = parsed.games ?? initialGames
        const restoredMonitors: MonitorItem[] = parsed.monitors ?? defaultMonitors
        const savedMonitorId = parsed.selectedMonitor ?? restoredMonitors.find(monitor => monitor.primary)?.id ?? "m1"
        const restoredMonitor = restoredMonitors.find(monitor => monitor.id === savedMonitorId) ?? restoredMonitors[0]
        setGames(restoredGames.map((game: Partial<Game>) => {
          const legacy = initialGames.find(item => item.id === game.id)
          return { ...legacy, ...game, image: game.image || "/covers/game-default.png", favorite: Boolean(game.favorite), playTimeMinutes: Number.isFinite(game.playTimeMinutes) ? game.playTimeMinutes! : legacy?.playTimeMinutes ?? 0 } as Game
        }))
        setMonitors(restoredMonitors)
        setSelectedMonitor(restoredMonitor?.id ?? "")
        const restoredDesktopProfile: Profile = parsed.desktopProfile ?? (restoredMonitor ? profileForMonitor(restoredMonitor) : defaultDesktopProfile)
        setDesktopProfile(restoredDesktopProfile)
        setCurrentDisplay(parsed.currentDisplay ?? (restoredMonitor ? profileForMonitor(restoredMonitor) : defaultDesktopProfile))
        setActivity(parsed.activity ?? starterActivity); setSetupDone(parsed.setupDone ?? false)
        setAutoStart(parsed.autoStart ?? false); setTray(parsed.tray ?? true)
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
      localStorage.setItem(storageKey, JSON.stringify({ games, monitors, selectedMonitor, desktopProfile, currentDisplay, activity, setupDone, autoStart, tray }))
      if (storage === "empty") setStorage("ready")
    } catch {
      setNotice("Değişiklikler kaydedilemedi. Depolama alanını kontrol edin.")
    }
  }, [games, monitors, selectedMonitor, desktopProfile, currentDisplay, activity, setupDone, autoStart, tray, storage])

  const visibleGames = useMemo(() => {
    const filtered = games.filter(g => g.title.toLocaleLowerCase("tr").includes(query.toLocaleLowerCase("tr")))
    return [...filtered].sort((a, b) => {
      if (sort === "Favoriler önce") return Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title)
      if (sort === "En çok oynanan") return b.playTimeMinutes - a.playTimeMinutes || a.title.localeCompare(b.title)
      return sort === "Adı: Z–A" ? b.title.localeCompare(a.title) : a.title.localeCompare(b.title)
    })
  }, [games, query, sort])
  const mostPlayedGameId = games.reduce<Game | null>((top, game) => game.playTimeMinutes > (top?.playTimeMinutes ?? 0) ? game : top, null)?.id ?? null
  const flameEdges = [
    { edge: "flame-top", count: 18 },
    { edge: "flame-bottom", count: 18 },
    { edge: "flame-left", count: 10 },
    { edge: "flame-right", count: 10 },
  ]
  const currentMonitor = monitors.find(m => m.id === (running ? currentDisplay.monitor : selectedMonitor)) ?? monitors[0]
  const appendActivity = (title: string, detail: string) => setActivity(prev => [{ title, detail, time: `Bugün, ${timeNow()}` }, ...prev].slice(0, 12))
  const chooseDefaultMonitor = (monitor: MonitorItem) => {
    setSelectedMonitor(monitor.id)
    setMonitors(prev => prev.map(item => ({ ...item, primary: item.id === monitor.id })))
    setDesktopProfile(profileForMonitor(monitor))
    if (!running) setCurrentDisplay(profileForMonitor(monitor))
    appendActivity("Varsayılan oyun ekranı değiştirildi", `${monitor.model} · ${monitor.resolution}, ${monitor.refresh}`)
    setNotice(`${monitor.name} varsayılan oyun ekranı olarak ayarlandı.`)
  }
  const refreshMonitors = () => {
    const refreshedMonitors = defaultMonitors.map(monitor => ({ ...monitor }))
    const preferredMonitor = refreshedMonitors.find(monitor => monitor.id === selectedMonitor) ?? refreshedMonitors.find(monitor => monitor.primary) ?? refreshedMonitors[0]
    if (!preferredMonitor) {
      setMonitors([])
      setSelectedMonitor("")
      setNotice("Örnek monitör verisi bulunamadı.")
      return
    }
    setMonitors(refreshedMonitors.map(monitor => ({ ...monitor, primary: monitor.id === preferredMonitor.id })))
    setSelectedMonitor(preferredMonitor.id)
    setDesktopProfile(profileForMonitor(preferredMonitor))
    if (!running) setCurrentDisplay(profileForMonitor(preferredMonitor))
    setNotice("Örnek monitör verileri yenilendi. Gerçek donanım taraması yapılmadı.")
  }
  const openEditor = (game: Game) => { setEditing(game); setDraft(JSON.parse(JSON.stringify(game))) }
  const toggleFavorite = (gameId: string) => setGames(prev => prev.map(game => game.id === gameId ? { ...game, favorite: !game.favorite } : game))
  const updateCover = async (file: File) => {
    if (!file.type.startsWith("image/") || file.size > 12 * 1024 * 1024) { setNotice("12 MB boyutuna kadar bir görsel dosyası seçin."); return }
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
      setNotice("Kapak görseli yüklenemedi. Başka bir görsel deneyin.")
    } finally {
      URL.revokeObjectURL(imageUrl)
    }
  }
  const updateProfile = (key: "launch" | "desktop", field: keyof Profile, value: string) => {
    if (!draft) return
    setDraft({ ...draft, [key]: { ...draft[key], [field]: value, ...(field === "ratio" ? { resolution: ratios[value][0] } : {}) } })
  }
  const launchGame = (game: Game) => {
    if (!game.installed) { setNotice("Oyun dosyası bulunamadı. Profil ayarlarından dosya yolunu kontrol edin."); return }
    setCurrentDisplay(game.launch); setManualChanged(false); setSessionStartedAt(Date.now()); setRunning(game.id)
    appendActivity("Oyun başlatıldı", `${game.title} · ${game.launch.resolution}, ${game.launch.refresh}`)
  }
  const closeGame = () => {
    const game = games.find(g => g.id === running)
    if (!game) return
    const sessionMinutes = Math.max(1, Math.floor((Date.now() - (sessionStartedAt ?? Date.now())) / 60000))
    setGames(prev => prev.map(item => item.id === game.id ? { ...item, playTimeMinutes: item.playTimeMinutes + sessionMinutes } : item))
    setCurrentDisplay(game.desktop); setDesktopProfile(game.desktop); setRunning(null); setSessionStartedAt(null); setManualChanged(false)
    appendActivity("Masaüstü profili geri yüklendi", `${game.title} kapandı · ${formatPlayTime(sessionMinutes)} oynandı · ${game.desktop.resolution}, ${game.desktop.refresh}`)
    setNotice("Oyun kapandı. Masaüstü profiliniz geri yüklendi.")
  }
  const saveDraft = () => {
    if (!draft) return
    const valid = [...ratios[draft.launch.ratio], ...ratios[draft.desktop.ratio]]
    if (!valid.includes(draft.launch.resolution) || !valid.includes(draft.desktop.resolution)) { setNotice("Seçilen çözünürlük bu en-boy oranı için kullanılamıyor."); return }
    setGames(prev => prev.map(g => g.id === draft.id ? draft : g)); setDesktopProfile(draft.desktop); appendActivity("Profil kaydedildi", `${draft.title} · başlatma ve masaüstü ayarları`)
    setEditing(null); setDraft(null); setNotice("Profil değişiklikleri kaydedildi.")
  }
  const removeGame = () => {
    if (!editing) return
    setGames(prev => prev.filter(g => g.id !== editing.id)); appendActivity("Oyun kaldırıldı", editing.title)
    setEditing(null); setDraft(null); setShowDelete(false); setNotice("Oyun kütüphaneden kaldırıldı.")
  }
  const completeSetup = () => {
    setSetupDone(true); appendActivity("İlk kurulum tamamlandı", `${monitors.find(m => m.id === selectedMonitor)?.name ?? "Oyun Monitörü"} seçildi`)
    if (setupMode === "scan") { setScanFinished(true); setNotice("Tarama tamamlandı. 4 oyun kütüphanenize eklendi.") }
  }
  const addGame = () => {
    const game = initialGames.find(g => g.id === selectedNewGame)
    if (!game) { setNotice("Eklemek için listeden bir oyun seçin."); return }
    if (games.some(g => g.id === game.id)) { setNotice("Bu oyun zaten kütüphanenizde."); return }
    setGames(prev => [...prev, game]); appendActivity("Oyun eklendi", game.title); setShowAdd(false); setSelectedNewGame(""); setNotice(`${game.title} kütüphaneye eklendi.`)
  }

  return (
    <main className="app-shell">
      <header className="titlebar" data-tauri-drag-region="deep">
        <div className="brand"><div className="brand-mark"><span /><span /><span /></div><span className="brand-name">pixel shift</span><span className="brand-divider" /><span className="brand-product">OYUN PROFİL YÖNETİCİSİ</span></div>
        <div className="window-caption">ELAR <span>·</span> v0.1.0</div>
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
          </div>
          <div className="rail-bottom"><button className={`rail-button ${activeView === "settings" ? "active" : ""}`} onClick={() => setActiveView("settings")} title="Ayarlar"><Settings2 /><span>Ayarlar</span></button><div className="rail-version">PIXEL SHIFT <span>01</span></div></div>
        </nav>

        <section className="workspace">
          <div className="topline"><div className="breadcrumbs"><span>PIXEL SHIFT</span><span className="crumb-slash">/</span><strong>{activeView === "library" ? "OYUN KÜTÜPHANESİ" : activeView === "monitors" ? "MONİTÖR YÖNETİMİ" : activeView === "activity" ? "ETKİNLİK GEÇMİŞİ" : "UYGULAMA AYARLARI"}</strong></div><div className="top-actions"><span className="status-dot" />{running ? "Oyun oturumu etkin" : "Sistem hazır"}<button className="help-button" title="Yardım" onClick={() => setNotice("PIXEL SHIFT, oyun başlarken ekran profilini simüle eder; oyun grafik ayarlarına dokunmaz.")}><CircleHelp /></button></div></div>

          {activeView === "library" && <>
            <section className="hero-row"><div><div className="eyebrow"><span className="eyebrow-line" />OYUN ALANI <span className="eyebrow-index">01 — 04</span></div><h1>Oyun kütüphanesi</h1><p className="intro">Her oyun için doğru ekran profili. Tek tıkla hazır.</p></div><button className="primary-button add-game-top" onClick={() => setShowAdd(true)}><Plus />Oyun ekle</button></section>
            <div className="library-toolbar"><div className="library-count"><span className="count-number">{String(games.length).padStart(2, "0")}</span><span>OYUN KAYITLI</span></div><div className="toolbar-controls"><label className="search-box"><Search /><input aria-label="Oyun ara" placeholder="Kütüphanede ara" value={query} onChange={e => setQuery(e.target.value)} /><kbd>⌘ K</kbd></label><label className="sort-select"><ArrowDownUp /><select aria-label="Sıralama" value={sort} onChange={e => setSort(e.target.value)}><option>Adı: A–Z</option><option>Adı: Z–A</option><option>Favoriler önce</option><option>En çok oynanan</option></select><ChevronDown /></label></div></div>
            {running && <div className="running-banner"><span className="live-pip"/><div><strong>{games.find(g => g.id === running)?.title} çalışıyor</strong><span>Gösterilen profil: {currentDisplay.resolution} · {currentDisplay.refresh}{manualChanged ? " · Oyun içi değişiklik algılandı" : ""}</span></div><button onClick={() => setShowManualChange(true)}><SlidersHorizontal />Ekranı değiştir</button><button className="close-game" onClick={closeGame}><Power />Oyunu kapat</button></div>}
            {visibleGames.length > 0 ? <div className="game-grid">{visibleGames.map((game, index) => <article className={`game-card ${running === game.id ? "is-running" : ""}`} key={game.id} style={{ "--game-accent": game.color } as React.CSSProperties} tabIndex={0} aria-label={`${game.title} profil ayarları. Açmak için Enter tuşuna basın.`} onClick={() => openEditor(game)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openEditor(game) } }}>
              {game.id === mostPlayedGameId && game.playTimeMinutes > 0 && <div className="poster-flames" aria-hidden="true">{flameEdges.flatMap(({ edge, count }) => Array.from({ length: count }, (_, flameIndex) => <span className={`poster-flame ${edge}`} key={`${edge}-${flameIndex}`} style={{ "--flame-position": `${(flameIndex / (count - 1)) * 100}%`, "--flame-delay": `${-((flameIndex * 17) % 7) * 0.11}s`, "--flame-scale": 0.82 + ((flameIndex * 13) % 4) * 0.1 } as React.CSSProperties} />))}</div>}
              <div className="cover-wrap"><Image src={game.image} alt={`${game.title} oyun posteri`} fill sizes="(max-width: 850px) 34vw, (max-width: 1199px) 18vw, 170px" className="cover-image" priority={index < 2} unoptimized={game.image.startsWith("data:")} onError={event => { if (!event.currentTarget.src.includes("game-default.png")) event.currentTarget.src = "/covers/game-default.png" }} /><div className="cover-shade"/><div className="cover-topline"><span className="cover-tag">{game.publisher}</span><div className="cover-controls"><button className={`favorite-toggle ${game.favorite ? "is-favorite" : ""}`} aria-label={game.favorite ? `${game.title} favorilerden çıkar` : `${game.title} favorilere ekle`} aria-pressed={game.favorite} onClick={event => { event.stopPropagation(); toggleFavorite(game.id) }}><Star fill={game.favorite ? "currentColor" : "none"}/></button><button className="card-more" aria-label={`${game.title} profil ayarları`} onClick={event => { event.stopPropagation(); openEditor(game) }}><MoreHorizontal /></button></div></div><div className="cover-title-wrap"><span className="game-index">{game.launch.resolution} <i>·</i> {game.launch.refresh}</span><h2>{game.title}</h2><div className="poster-meta"><span><Clock3/>{formatPlayTime(game.playTimeMinutes)}</span><span>{game.launch.ratio}</span></div><button className="play-button" onClick={event => { event.stopPropagation(); launchGame(game) }} disabled={Boolean(running)}><Play fill="currentColor" />Oyna</button></div>{running === game.id && <span className="game-live-label"><span className="live-pip"/>ÇALIŞIYOR</span>}</div>
            </article>)}</div> : <div className="empty-state"><Search /><h3>Aramanızla eşleşen oyun yok</h3><p>Farklı bir oyun adı deneyin veya arama metnini temizleyin.</p><button className="secondary-button" onClick={() => setQuery("")}>Aramayı temizle</button></div>}
            <div className="library-footer"><span><ShieldCheck />Ekran profilleri bu cihazda saklanır</span><span>SON EŞİTLEME <strong>ŞİMDİ</strong></span></div>
          </>}

          {activeView === "monitors" && <MonitorManagement monitors={monitors} selectedMonitor={selectedMonitor} onSelect={chooseDefaultMonitor} onRefresh={refreshMonitors}/>}

          {activeView === "activity" && <section className="subview"><div className="eyebrow"><span className="eyebrow-line"/>SİSTEM KAYDI <span className="eyebrow-index">03</span></div><div className="subview-heading"><div><h1>Etkinlik geçmişi</h1><p className="intro">Profil değişiklikleri ve oyun oturumları.</p></div><span className="history-count">{activity.length} KAYIT</span></div><div className="timeline">{activity.length ? activity.map((item, index) => <article className="timeline-item" key={`${item.time}-${index}`}><div className="timeline-marker">{index === 0 ? <Activity/> : <Check/>}</div><div className="timeline-copy"><strong>{item.title}</strong><span>{item.detail}</span></div><time>{item.time}</time></article>) : <div className="empty-state"><History/><h3>Henüz etkinlik yok</h3><p>Oyun başlatma ve profil değişiklikleriniz burada görünür.</p></div>}</div></section>}

          {activeView === "settings" && <section className="subview"><div className="eyebrow"><span className="eyebrow-line"/>TERCİHLER <span className="eyebrow-index">04</span></div><div className="subview-heading"><div><h1>Uygulama ayarları</h1><p className="intro">PIXEL SHIFT&apos;ın bu cihazdaki davranışını özelleştirin.</p></div></div><div className="settings-panel"><div className="settings-section-title"><span>BAŞLANGIÇ</span><p>Uygulama açılış tercihleri</p></div><div className="setting-row"><div><strong>Windows ile başlat</strong><span>Bilgisayarınız açıldığında PIXEL SHIFT&apos;ı otomatik başlatır.</span></div><button role="switch" aria-checked={autoStart} className={`switch ${autoStart ? "on" : ""}`} onClick={() => setAutoStart(v => !v)} aria-label="Windows ile başlat"><span/></button></div><div className="setting-row"><div><strong>Sistem tepsisine küçült</strong><span>Pencereyi kapatmak yerine bildirim alanında çalışmaya devam eder.</span></div><button role="switch" aria-checked={tray} className={`switch ${tray ? "on" : ""}`} onClick={() => setTray(v => !v)} aria-label="Sistem tepsisine küçült"><span/></button></div><div className="settings-section-title second"><span>OYUN OTURUMU</span><p>Ekran profilinin uygulanma biçimi</p></div><div className="setting-row"><div><strong>Oyun kapanınca masaüstünü geri yükle</strong><span>Oyun oturumu sona erdiğinde kaydettiğiniz masaüstü profilini döndürür.</span></div><span className="always-on"><Check/>Her zaman açık</span></div><div className="setting-row"><div><strong>Manuel ekran değişikliklerini koru</strong><span>Oyun sırasında değiştirdiğiniz ekran profiline PIXEL SHIFT müdahale etmez.</span></div><span className="always-on"><Check/>Her zaman açık</span></div><div className="settings-bottom"><span>PIXEL SHIFT · ELAR <strong>0.1.0</strong></span>
            {!isTauri() && <button onClick={() => {
              try { downloadProfiles() } catch { setNotice("Profiller dışa aktarılamadı.") }
            }}>Profilleri dışa aktar</button>}
            <button onClick={() => { setSetupDone(false); setSetupStep(0); setNotice("İlk kurulum sıfırlandı.") }}><RefreshCw/>İlk kurulumu sıfırla</button></div></div></section>}
        </section>

        <aside className="inspector">
          <div className="inspector-heading"><span>EKRAN DURUMU</span><button aria-label="Örnek ekran bilgilerini yenile" onClick={refreshMonitors}><RefreshCw/></button></div>
          <div className="active-monitor-visual"><div className="mini-monitor"><div className="mini-screen"><div/><span>{running ? "OYUN" : "MASAÜSTÜ"}</span></div><div className="mini-stand"/></div><span className="monitor-ready-dot"/></div>
          <div className="active-monitor-name"><span>{running ? "AKTİF OYUN EKRANI" : "VARSAYILAN OYUN EKRANI"}</span><strong>{currentMonitor?.name ?? "Monitör seçilmedi"}</strong><small>{currentMonitor?.model ?? "Bağlı ekran bulunamadı"}</small></div>
          <div className="inspector-rule"/>
          <div className="resolution-block"><div className="resolution-label"><span>{running ? "UYGULANAN PROFİL" : "MASAÜSTÜ PROFİLİ"}</span><span className="resolution-state"><i/>{running ? "ETKİN" : "KAYITLI"}</span></div><strong className="resolution-value">{running ? currentDisplay.resolution : desktopProfile.resolution}</strong><div className="resolution-meta"><span>{running ? currentDisplay.ratio : desktopProfile.ratio}</span><span>{running ? currentDisplay.refresh : desktopProfile.refresh}</span></div></div>
          {currentDisplay.resolution !== desktopProfile.resolution && <div className="display-mismatch" role="status"><strong>Çözünürlük farklı</strong><span>Şu an {currentDisplay.resolution}; kayıtlı masaüstü profili {desktopProfile.resolution}.</span></div>}
          {running && <div className="inspector-running"><div className="running-title"><span className="live-pip"/>OYUN OTURUMU</div><strong>{games.find(g => g.id === running)?.title}</strong><button onClick={() => setShowManualChange(true)}><SlidersHorizontal/>Simüle ekran değiştir</button><button className="inspector-close" onClick={closeGame}><Power/>Oyunu kapat</button>{manualChanged && <p>Manuel değişiklik korunuyor. PIXEL SHIFT müdahale etmeyecek.</p>}</div>}
          <div className="inspector-rule"/>
          <div className="quick-settings"><div className="quick-title"><span>BAŞLATMA DAVRANIŞI</span></div><div className="quick-row"><span><Monitor/>Hedef monitör</span><strong>{currentMonitor?.name ?? "—"}</strong></div><div className="quick-row"><span><Power/>Oyun kapanınca</span><strong>{running ? `${games.find(game => game.id === running)?.desktop.resolution ?? desktopProfile.resolution} geri yüklenir` : "Masaüstü profili"}</strong></div></div>
          <section className="recent-activity" aria-label="Son etkinlikler"><div className="recent-activity-heading"><span>SON ETKİNLİKLER</span><button onClick={() => setActiveView("activity")}>Tümünü gör<ArrowRight/></button></div>{activity.length ? activity.slice(0, 3).map((item, index) => <button className="recent-activity-row" key={`${item.time}-${index}`} onClick={() => setActiveView("activity")}><span className="recent-activity-mark">{index === 0 ? <Activity/> : <Check/>}</span><span className="recent-activity-copy"><strong>{item.title}</strong><small>{item.detail}</small><time>{item.time}</time></span></button>) : <div className="recent-activity-empty"><strong>Henüz etkinlik yok</strong><span>Oyun ve profil hareketleri burada görünür.</span></div>}</section>
        </aside>
      </div>

      <footer className="statusbar"><span><span className="status-dot"/>Hazır</span><span className="status-separator"/><span><Monitor/>{monitors.length} monitör</span><span className="status-separator"/><span><Gamepad2/>{games.length} oyun</span><span className="status-spacer"/><span>PIXEL SHIFT PROTOTİPİ <i>·</i> WINDOWS 11</span></footer>

      {notice && <div role="status" className="toast"><CheckCircle2/><span>{notice}</span><button aria-label="Bildirimi kapat" onClick={() => setNotice("")}><X/></button></div>}

      {setupDone === false && hydrated && <div className="modal-backdrop setup-backdrop"><section className="setup-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title"><div className="setup-brand"><div className="brand-mark"><span/><span/><span/></div><span>PIXEL SHIFT <i>İLK KURULUM</i></span><button className="modal-close" aria-label="Pencereyi kapat" onClick={() => setSetupDone(true)}><X/></button></div><div className="setup-progress"><span className={setupStep >= 0 ? "current" : ""}/><span className={setupStep >= 1 ? "current" : ""}/><span className={setupStep >= 2 ? "current" : ""}/></div>
        {setupStep === 0 ? <><div className="setup-kicker">ADIM 1 / 3 <span>·</span> EKRAN SEÇİMİ</div><h2 id="setup-title">Oyun ekranınızı seçin</h2><p className="setup-description">PIXEL SHIFT oyun profillerini seçtiğiniz monitörde uygular. Bu tercih istediğiniz zaman değiştirilebilir.</p><div className="setup-monitor-list">{monitors.map(m => <button className={`setup-monitor-option ${selectedMonitor === m.id ? "chosen" : ""}`} key={m.id} onClick={() => chooseDefaultMonitor(m)}><div className="setup-monitor-icon"><Monitor/></div><span><strong>{m.name}</strong><small>{m.model} · {m.resolution} · {m.refresh}</small></span><span className="radio-dot">{selectedMonitor === m.id && <i/>}</span></button>)}</div><div className="setup-footer"><span>1 / 3</span>
          {isTauri() && storage === "empty" && <label className="profile-import">
            Tarayıcı profillerini içe aktar
            <input type="file" accept=".json,application/json" onChange={async event => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (!file) return
              try {
                await importProfiles(file, Object.keys(ratios))
                window.location.reload()
              } catch {
                setNotice("Profiller aktarılamadı. Dosyayı ve depolama alanını kontrol edin.")
              }
            }}/>
          </label>}
          <button className="primary-button" onClick={() => setSetupStep(1)}>Devam et<ArrowRight/></button></div></> : setupStep === 1 ? <><div className="setup-kicker">ADIM 2 / 3 <span>·</span> OYUNLARI EKLE</div><h2 id="setup-title">Oyunlarınızı bulun</h2><p className="setup-description">Steam veya Riot Games kurulumunuzu simüle ederek kütüphanenizi hazırlayın.</p><div className="setup-methods"><button className={`setup-method ${setupMode === "scan" ? "chosen" : ""}`} onClick={() => { setSetupMode("scan"); setScanFinished(false) }}><div className="method-icon"><Search/></div><div><strong>Otomatik tara</strong><span>Yaygın oyun klasörlerini tarayın</span></div><span className="radio-dot">{setupMode === "scan" && <i/>}</span></button><button className={`setup-method ${setupMode === "manual" ? "chosen" : ""}`} onClick={() => setSetupMode("manual")}><div className="method-icon"><FolderPlus/></div><div><strong>Elle oyun ekle</strong><span>Oyun dosyasını kendiniz seçin</span></div><span className="radio-dot">{setupMode === "manual" && <i/>}</span></button></div>{setupMode === "manual" && <div className="tutorial-box"><span className="tutorial-icon"><CircleHelp/></span><div><strong>Oyun dosyasını nasıl bulurum?</strong><ol><li>Steam&apos;de oyuna sağ tıklayın, <b>Yönet → Yerel dosyalara göz at</b> seçin.</li><li>Açılan klasörde <b>.exe</b> uzantılı oyun dosyasını bulun.</li><li>PIXEL SHIFT&apos;da <b>Dosya seç</b> ile dosyayı belirtin.</li></ol><button className="secondary-button" onClick={() => setShowAdd(true)}><FolderPlus/>Dosya seç</button></div></div>}{setupMode === "scan" && scanFinished && <div className="scan-result"><CheckCircle2/><span><strong>4 oyun bulundu</strong><small>Counter-Strike 2, PUBG, VALORANT, Apex Legends</small></span></div>}<div className="setup-footer"><button className="back-button" onClick={() => setSetupStep(0)}><ArrowLeft/>Geri</button><span>2 / 3</span><button className="primary-button" onClick={() => { if (setupMode === "scan") { if (!scanFinished) { setScanFinished(true); setNotice("Tarama tamamlandı. 4 oyun bulundu.") } else setSetupStep(2) } else setSetupStep(2) }}>{setupMode === "scan" && !scanFinished ? "Oyunları tara" : "Devam et"}{setupMode === "scan" && !scanFinished ? <Search/> : <ArrowRight/>}</button></div></> : <><div className="setup-kicker">ADIM 3 / 3 <span>·</span> HAZIRSINIZ</div><div className="setup-complete-mark"><Check/></div><h2 id="setup-title">Oyun alanınız hazır</h2><p className="setup-description">{games.length} oyun ve {monitors.find(m => m.id === selectedMonitor)?.name} kullanıma hazır. Her oyuna özel ekran profili şimdi oluşturabilirsiniz.</p><div className="setup-summary"><span><Gamepad2/>Oyun kütüphanesi<strong>{games.length} oyun</strong></span><span><Monitor/>Varsayılan ekran<strong>{monitors.find(m => m.id === selectedMonitor)?.name}</strong></span></div><div className="setup-footer"><button className="back-button" onClick={() => setSetupStep(1)}><ArrowLeft/>Geri</button><span>3 / 3</span><button className="primary-button" onClick={completeSetup}>PIXEL SHIFT&apos;ı kullan<Check/></button></div></>}
      </section></div>}

      {editing && draft && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) { setEditing(null); setDraft(null) } }}><section className="editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title"><header className="editor-header"><div className="editor-game-art" style={{ backgroundImage: `url(${draft.image})` }}/><div><span className="eyebrow-small">OYUN PROFİLİ / DÜZENLE</span><h2 id="editor-title">{editing.title}</h2><span className="editor-publisher">{editing.publisher}</span><label className="editor-cover-change"><ImagePlus/><span>Kapağı değiştir</span><input type="file" accept="image/*" aria-label="Yeni oyun kapağı seç" onChange={event => { const file = event.target.files?.[0]; if (file) void updateCover(file); event.target.value = "" }}/></label></div><label className="editor-cover-change"><ImagePlus/><span>Kapağı değiştir</span><input type="file" accept="image/*" aria-label="Yeni oyun kapağı seç" onChange={event => { const file = event.target.files?.[0]; if (file) void updateCover(file); event.target.value = "" }}/></label><button className="modal-close" aria-label="Düzenleyiciyi kapat" onClick={() => { setEditing(null); setDraft(null) }}><X/></button></header><div className="editor-scroll"><div className="editor-target"><Monitor/><span>HEDEF MONİTÖR</span><select aria-label="Hedef monitör" value={draft.launch.monitor} onChange={e => { const m = e.target.value; setDraft({ ...draft, launch: { ...draft.launch, monitor: m }, desktop: { ...draft.desktop, monitor: m } }) }}>{monitors.map(m => <option value={m.id} key={m.id}>{m.name} · {m.model}</option>)}</select><ChevronDown/></div><ProfileEditorSection title="OYUN BAŞLATMA PROFİLİ" subtitle="Oyun açılırken simüle edilecek ekran ayarı" profile={draft.launch} monitors={monitors} update={(field, value) => updateProfile("launch", field, value)}/><ProfileEditorSection title="MASAÜSTÜ GERİ YÜKLEME" subtitle="Oyun kapandığında döndürülecek ekran ayarı" profile={draft.desktop} monitors={monitors} update={(field, value) => updateProfile("desktop", field, value)}/><div className="editor-note"><ShieldCheck/><span>Bu profil yalnızca Windows ekran ayarlarının simülasyonudur. Oyunun kendi grafik ayarları değiştirilmez.</span></div><div className="exe-row"><HardDrive/><span><small>OYUN DOSYASI</small><strong>{draft.exe}</strong></span><button onClick={() => setNotice("Dosya seçici bu prototipte simüle edilmiştir.")}>Değiştir</button></div></div><footer className="editor-footer"><button className="remove-button" onClick={() => setShowDelete(true)}><Trash2/>Oyunu kaldır</button><span className="editor-unsaved">Değişiklikler kaydedilmedi</span><button className="secondary-button" onClick={() => { setEditing(null); setDraft(null) }}>İptal</button><button className="primary-button" onClick={saveDraft}><Check/>Profili kaydet</button></footer></section></div>}

      {showAdd && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowAdd(false) }}><section className="small-modal" role="dialog" aria-modal="true" aria-labelledby="add-title"><div className="small-modal-top"><span className="small-icon"><FolderPlus/></span><button className="modal-close" aria-label="Kapat" onClick={() => setShowAdd(false)}><X/></button></div><h2 id="add-title">Kütüphaneye oyun ekle</h2><p>Listeden eklemek istediğiniz oyunu seçin. Dosya seçimi bu prototipte simüle edilir.</p><label className="field-label" htmlFor="game-select">OYUN</label><select className="modal-select" id="game-select" value={selectedNewGame} onChange={e => setSelectedNewGame(e.target.value)}><option value="">Bir oyun seçin</option>{initialGames.filter(g => !games.some(x => x.id === g.id)).map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select><button className="file-select-row" onClick={() => setNotice("Dosya seçici açıldı (simülasyon). Oyun dosyası bulundu.")}><HardDrive/><span><strong>Oyun dosyasını seç</strong><small>.exe dosyası · simüle edilmiş</small></span><ArrowRight/></button><div className="small-modal-footer"><button className="secondary-button" onClick={() => setShowAdd(false)}>İptal</button><button className="primary-button" onClick={addGame}><Plus/>Oyunu ekle</button></div></section></div>}

      {showManualChange && <div className="modal-backdrop"><section className="small-modal" role="dialog" aria-modal="true" aria-labelledby="manual-title"><div className="small-modal-top"><span className="small-icon"><SlidersHorizontal/></span><button className="modal-close" aria-label="Kapat" onClick={() => setShowManualChange(false)}><X/></button></div><h2 id="manual-title">Ekran ayarını değiştir</h2><p>Oyun sırasında yaptığınız değişiklik korunur. PIXEL SHIFT oyun kapanana kadar bu ayara müdahale etmez.</p><label className="field-label" htmlFor="manual-resolution">SİMÜLE EDİLEN ÇÖZÜNÜRLÜK</label><select className="modal-select" id="manual-resolution" value={currentDisplay.resolution} onChange={e => { setCurrentDisplay({ ...currentDisplay, resolution: e.target.value }); setManualChanged(true) }}>{ratios["16:9"].map(r => <option key={r}>{r}</option>)}</select><label className="field-label" htmlFor="manual-refresh">YENİLEME HIZI</label><select className="modal-select" id="manual-refresh" value={currentDisplay.refresh} onChange={e => { setCurrentDisplay({ ...currentDisplay, refresh: e.target.value }); setManualChanged(true) }}><option>60 Hz</option><option>120 Hz</option><option>144 Hz</option><option>165 Hz</option><option>240 Hz</option></select><div className="manual-warning"><ShieldCheck/>PIXEL SHIFT bu manuel değişikliği otomatik olarak geçersiz kılmayacak.</div><div className="small-modal-footer"><button className="secondary-button" onClick={() => setShowManualChange(false)}>İptal</button><button className="primary-button" onClick={() => { setManualChanged(true); setShowManualChange(false); appendActivity("Oyun içi ekran değişikliği", `${games.find(g => g.id === running)?.title} · ${currentDisplay.resolution}, ${currentDisplay.refresh}`); setNotice("Manuel ekran değişikliği korundu. PIXEL SHIFT müdahale etmeyecek.") }}>Değişikliği uygula<Check/></button></div></section></div>}


      {showDelete && <div className="modal-backdrop"><section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-title"><div className="delete-icon"><Trash2/></div><h2 id="delete-title">Oyun kaldırılsın mı?</h2><p><strong>{editing?.title}</strong> ve bu oyuna ait ekran profili kütüphanenizden kaldırılacak.</p><div className="small-modal-footer"><button className="secondary-button" onClick={() => setShowDelete(false)}>Vazgeç</button><button className="danger-button" onClick={removeGame}>Oyunu kaldır</button></div></section></div>}
    </main>
  )
}

function MonitorManagement({ monitors, selectedMonitor, onSelect, onRefresh }: { monitors: MonitorItem[]; selectedMonitor: string; onSelect: (monitor: MonitorItem) => void; onRefresh: () => void }) {
  return <section className="subview"><div className="eyebrow"><span className="eyebrow-line"/>DONANIM <span className="eyebrow-index">02</span></div><div className="subview-heading"><div><h1>Monitörler</h1><p className="intro">Varsayılan oyun ekranını seçin. Bu prototip örnek cihaz verileri kullanır.</p></div><button className="secondary-button monitor-refresh" onClick={onRefresh}><RefreshCw/>Yenile</button></div>
    {monitors.length ? <div className="monitor-list">{monitors.map((monitor, index) => {
      const isSelected = monitor.id === selectedMonitor
      return <article className={`monitor-card ${isSelected ? "monitor-selected" : ""}`} key={monitor.id}><div className="monitor-art"><div className="monitor-bezel"><div className="monitor-screen"><div className="screen-shine"/><span>{String(index + 1).padStart(2, "0")}</span></div><div className="monitor-stand"/></div></div><div className="monitor-info"><div className="monitor-name-row"><h2>{monitor.name}</h2>{isSelected && <span className="default-badge"><Check/>VARSAYILAN</span>}</div><p>{monitor.model}</p><div className="monitor-specs"><span><Monitor/>{monitor.resolution}</span><span><Activity/>{monitor.refresh}</span></div></div><div className="monitor-card-action">{isSelected ? <span className="selected-label"><CheckCircle2/>Varsayılan oyun ekranı</span> : <button className="secondary-button" onClick={() => onSelect(monitor)}>Oyun ekranı yap</button>}</div></article>
    })}</div> : <div className="monitor-empty"><Monitor/><h2>Monitör bulunamadı</h2><p>Örnek monitör bilgileri yüklenmemiş. Yenile ile prototip verilerini tekrar kontrol edin.</p><button className="secondary-button" onClick={onRefresh}><RefreshCw/>Örnek verileri yükle</button></div>}
    <div className="monitor-note"><CircleHelp/><p>Yenileme, bu prototipteki örnek monitör kayıtlarını tekrar yükler; Windows donanım taraması yapmaz. Ekran ayarları yalnızca simüle edilir.</p></div>
  </section>
}

function ProfileEditorSection({ title, subtitle, profile, monitors, update }: { title: string; subtitle: string; profile: Profile; monitors: MonitorItem[]; update: (field: keyof Profile, value: string) => void }) {
  const available = ratios[profile.ratio] ?? ratios["16:9"]
  const unavailable = !available.includes(profile.resolution)
  return <section className="profile-section"><div className="profile-section-heading"><div><span>{title}</span><p>{subtitle}</p></div><span className="section-dash"/></div><div className="editor-fields"><label className="editor-field"><span>EN-BOY ORANI</span><select value={profile.ratio} onChange={e => update("ratio", e.target.value)}>{Object.keys(ratios).map(r => <option key={r}>{r}</option>)}</select><ChevronDown/></label><label className="editor-field"><span>ÇÖZÜNÜRLÜK</span><select aria-invalid={unavailable} value={unavailable ? "" : profile.resolution} onChange={e => update("resolution", e.target.value)}><option value="" disabled>Desteklenmiyor</option>{available.map(r => <option key={r}>{r}</option>)}</select><ChevronDown/></label><label className="editor-field"><span>YENİLEME HIZI</span><select value={profile.refresh} onChange={e => update("refresh", e.target.value)}>{["60 Hz", "75 Hz", "120 Hz", "144 Hz", "165 Hz", "240 Hz"].map(r => <option key={r}>{r}</option>)}</select><ChevronDown/></label></div>{unavailable && <div className="field-warning">{profile.resolution} bu en-boy oranında kullanılamıyor. Yeni bir çözünürlük seçin.</div>}<div className="profile-inline-monitor"><Monitor/><span>HEDEF</span><strong>{monitors.find(m => m.id === profile.monitor)?.name ?? monitors[0]?.name}</strong><span className="inline-spec">{profile.resolution} <i>·</i> {profile.refresh}</span></div></section>
}
