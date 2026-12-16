import { invoke, isTauri } from "@tauri-apps/api/core"
import { useEffect, useState } from "react"
import { Cpu, MemoryStick, Monitor, Sparkles } from "lucide-react"
import { goals, guides, recommendation, type Hardware } from "@/lib/guide"
import type { Game } from "@/lib/library"

export function GameGuide({ games }: { games: Game[] }) {
  const [hardware, setHardware] = useState<Hardware | null>(null)
  const [error, setError] = useState("")
  const [selected, setSelected] = useState(guides[0].source)
  const [goal, setGoal] = useState(1)
  const [ready, setReady] = useState("")
  const guide = guides.find(g => g.source === selected)!
  const game = games.find(g => g.source === selected)
  const key = selected + "/" + goal
  useEffect(() => {
    if (!isTauri()) { setError("Donanım okuması için Windows uygulamasını açın."); return }
    invoke<Hardware>("hardware").then(setHardware).catch(() => setError("Donanım bilgileri okunamadı."))
  }, [])
  useEffect(() => {
    setReady("")
    const timer = setTimeout(() => setReady(key), 2300)
    return () => clearTimeout(timer)
  }, [key])
  return <section className="subview guide">
    <div className="eyebrow"><span className="eyebrow-line"/>DONANIM VE PERFORMANS</div>
    <h1>Oyun Rehberi</h1>
    <p className="intro">Ayarları kendiniz deneyin. Pixel Shift oyuna veya Windows’a değişiklik uygulamaz.</p>
    {error && <p className="field-warning">{error}</p>}
    {hardware && <div className="hardware">
      <div><Cpu/> İşlemci<strong>{hardware.cpu || "Okunamadı"}</strong></div>
      <div><Monitor/> Ekran kartı{hardware.gpus.length ? hardware.gpus.map(([name,mb], i) =>
        <strong key={i}>{name} · {mb ? (mb / 1024).toFixed(1) + " GB ayrılmış" : "Paylaşımlı"}</strong>) : <strong>Okunamadı</strong>}</div>
      <div><MemoryStick/> RAM<strong>{hardware.ram_mb ? (hardware.ram_mb / 1024).toFixed(1) + " GB" : "Okunamadı"}</strong></div>
    </div>}
    <div className="guide-card">
      <label className="field-label" htmlFor="guide-game">OYUN · {guides.length}</label>
      <select id="guide-game" className="modal-select" value={selected} onChange={e => setSelected(e.target.value)}>
        {guides.map(g => <option value={g.source} key={g.source}>{g.title}</option>)}
      </select>
      <div className="choices">{goals.map((label,i) => <button className="secondary-button" aria-pressed={goal === i} key={label} onClick={() => setGoal(i)}>{label}</button>)}</div>
      <div className="guide-output" aria-live="polite">
        {ready !== key ? <div className="preparing" key={key}><Sparkles/>Öneri hazırlanıyor…<i/></div> :
          hardware ? <p>{recommendation(guide,goal,hardware)}</p> : <p>{error || "Donanım okunuyor…"}</p>}
      </div>
      <div className="settings-section-title"><span>YAYINCI GEREKSİNİMLERİ · WINDOWS</span>
        <p>Minimum · {guide.cpu} · {guide.gpu} · {guide.min} GB RAM{guide.rec ? " · Önerilen RAM " + guide.rec + " GB" : ""}</p>
        <p>{game?.build ? "Son taranan yapı " + game.build : "Kurulu sürüm doğrulanmadı."} Bu yapıya özel performans ölçümü yok. Yalnızca oyununuzda bulunan seçenekleri deneyin.</p>
        <p>Bellek ve bildirilen donanım koşulları dikkate alınır. İşlemci ve GPU modelleri için eşdeğerlik veya FPS garantisi verilmez.</p>
        <p>Kaynak · 16.12.2026 · <span className="source-url">{guide.url}</span></p>
      </div>
    </div>
  </section>
}
