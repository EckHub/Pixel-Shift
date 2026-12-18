import { invoke, isTauri } from "@tauri-apps/api/core"
import { useEffect, useState } from "react"
import { BookOpen, Check, Copy, Cpu, MemoryStick, Monitor, Sparkles } from "lucide-react"
import { goals, guideData, guides, settingValue, type Goal, type Hardware } from "@/lib/guide"
import { useLanguage } from "./language"
import { guideText } from "@/lib/guide-text"

const categories = { graphics:"Grafik", latency:"Gecikme", rendering:"İşleme" } as const
const sourceKinds = { community_or_guide:"Kılavuz", publisher:"Yayıncı", official_or_community_menu_reference:"Menü kaynağı" } as const

export function GameGuide() {
  const { locale, t, localize } = useLanguage()
  const [hardware, setHardware] = useState<Hardware | null>(null)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState(guides[0].id)
  const [gpuIndex,setGpuIndex] = useState(0)
  const [rendering,setRendering] = useState("")
  const [goal, setGoal] = useState<Goal>("balanced")
  const [ready, setReady] = useState("")
  const [copied,setCopied] = useState("")
  const guide = guides.find(g => g.id === selected)!
  const key = selected
  const gpu = hardware?.gpus[gpuIndex]
  const env = { gpu, threads:hardware?.threads, rendering }
  const rows = guide.settings.flatMap(setting => {
    const value = settingValue(setting,goal,env)
    return value ? [{setting,value}] : []
  })
  useEffect(() => {
    if (!isTauri()) { setError(true); return }
    invoke<Hardware>("hardware").then(hw => {
      setHardware(hw)
      setGpuIndex(hw.gpus.reduce((best,g,i) => g[1]>hw.gpus[best][1] ? i : best,0))
    }).catch(() => setError(true))
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => setReady(key), 2300)
    return () => clearTimeout(timer)
  }, [key])
  const copy = async (url:string) => {
    try { await navigator.clipboard.writeText(url); setCopied(url) }
    catch { setCopied("error") }
  }
  const gb = (mb:number) => (mb/1024).toLocaleString(locale,{maximumFractionDigits:1}) + " GB"
  const { term, prose } = guideText(locale)
  return <section className="subview guide">
    <div className="eyebrow"><span className="eyebrow-line"/>{t("DONANIM")}</div>
    <h1>{t("Oyun Rehberi")}</h1>
    <p className="intro">{t("Yalnızca bilgi amaçlıdır. Oyun ayarları otomatik değiştirilmez.")}</p>
    {error && <p className="field-warning">{t("Donanım bilgileri okunamadı.")}</p>}
    {hardware && <div className="hardware">
      <div><Cpu/>{t("İşlemci")}<strong>{hardware.cpu || t("Okunamadı")}</strong>{hardware.threads && <small>{t("İş parçacığı")} · {hardware.threads}</small>}</div>
      <div><Monitor/>{t("Ekran kartı")}
        {hardware.gpus.length>1 ? <select aria-label={t("Ekran kartı")} value={gpuIndex} onChange={e => setGpuIndex(Number(e.target.value))}>
          {hardware.gpus.map(([name],i) => <option value={i} key={i}>{name}</option>)}
        </select> : <strong>{gpu?.[0] || t("Okunamadı")}</strong>}
        {gpu && <small>{t("Ayrılmış bellek")} · {gpu[1] ? gb(gpu[1]) : t("Okunamadı")}</small>}
      </div>
      <div><MemoryStick/>RAM<strong>{hardware.ram_mb ? gb(hardware.ram_mb) : t("Okunamadı")}</strong></div>
    </div>}
    <div className="guide-card">
      <label className="field-label" htmlFor="guide-game">{t("Oyun")} · {guides.length}</label>
      <select id="guide-game" className="modal-select" value={selected} onChange={e => { setSelected(e.target.value); setRendering(""); setCopied("") }}>
        {guides.map(g => <option value={g.id} key={g.id}>{g.name} · {g.edition}</option>)}
      </select>
      <div className="choices">{goals.map(id => <button className="secondary-button" aria-pressed={goal === id} key={id} onClick={() => setGoal(id)}>{localize(guideData.profileLabels[id])}</button>)}</div>
      {guide.settings.some(row => "condition" in row && row.condition && "rendering_mode" in row.condition) && <label className="renderer">{t("Oyundaki işleme modu")}
        <select className="modal-select" value={rendering} onChange={e => setRendering(e.target.value)}>
          <option value="">{t("Modu doğrulayın")}</option>
          <option value="performance">{term("Performance")}</option><option value="directx12">DirectX 12</option>
        </select>
      </label>}
      <div className="guide-output" aria-live="polite">
        {ready !== key ? <div className="preparing" key={key}><Sparkles/>{t("Profil hazırlanıyor…")}<i/></div> :
          <p>{prose(guide.profile_notes_tr[goal])}</p>}
      </div>
      {ready === key && <>
        {rows.length ? <table className="guide-settings">
          <thead><tr><th>{t("Ayar")} · {rows.length}</th><th>{t("Önerilen değer")}</th></tr></thead>
          <tbody>{rows.map(({setting,value}) => <tr key={setting.id}>
            <th scope="row"><small>{t(categories[setting.category as keyof typeof categories])}</small>
              <strong title={setting.label}>{term(setting.label)}</strong>
              <p>{prose(setting.description_tr)}</p>
            </th>
            <td><span title={value}>{term(value)}</span></td>
          </tr>)}</tbody>
        </table> : <p>{t("Bu profil için uygun ayar bulunamadı.")}</p>}
        {rows.length < guide.settings.length && <p className="guide-note">{t("Koşullu veya değeri olmayan ayarlar gizlendi.")}</p>}
      </>}
      <details className="guide-sources" key={guide.id}>
        <summary><BookOpen/>{t("Bilgi ve kaynaklar")} · {guide.sources.length}</summary>
        <p>{t("Son güncelleme")} · {guideData.updatedAt}</p>
        <p>{t("Menü yolu")} · {prose(guide.menu_path)}</p>
        <p>{prose(guide.notes_tr)}</p>
        <p>{prose(guide.verificationNote_tr)}</p>
        <p>{prose(guideData.disclaimer_tr)}</p>
        {guide.sources.map(({url,kind}) => <div className="reference" key={url}>
          <div><strong>{t(sourceKinds[kind as keyof typeof sourceKinds])}</strong><span className="source-url">{url}</span></div>
          <button className="secondary-button" onClick={() => copy(url)}>{copied===url ? <><Check/>{t("Kopyalandı")}</> : <><Copy/>{t("Bağlantıyı kopyala")}</>}</button>
        </div>)}
        {copied==="error" && <p role="status">{t("Bağlantıyı seçip kopyalayın.")}</p>}
      </details>
    </div>
  </section>
}
