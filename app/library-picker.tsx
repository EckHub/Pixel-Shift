import { useLanguage } from "./language"
import { useState } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { FolderPlus, Search, X } from "lucide-react"
import type { Entry } from "@/lib/library"

export function LibraryPicker({ close, add, log }: {
  close: () => void; add: (entries: Entry[]) => void
  log: (title: string, detail: string, error?: boolean) => void
}) {
  const {t,localize} = useLanguage()
  const [entries, setEntries] = useState<Entry[]>([])
  const [chosen, setChosen] = useState<string[]>([])
  const [pending, setPending] = useState("")
  const [message, setMessage] = useState("")
  const load = async (manual: boolean) => {
    setPending(manual ? "Dosya seçimi bekleniyor…" : "Oyun kayıtları okunuyor…")
    setMessage("")
    try {
      if (!isTauri()) throw "Bu işlem için Windows uygulamasını açın."
      if (manual) {
        const file = await invoke<Entry | null>("pick_game")
        if (file) add([file])
      } else {
        const found = await invoke<Entry[]>("scan_games")
        setEntries(found); setChosen([])
        const detail = found.length ? `${found.length} kayıt bulundu. Eklenecek oyunları ve dosya yollarını kontrol edin.` : "Erişilebilir bir oyun kurulumu bulunamadı. EXE veya kısayol seçebilirsiniz."
        log("Oyun taraması", detail); setMessage(detail)
      }
    } catch (e) {
      const reason = typeof e === "string" ? e : "Oyun dosyaları okunamadı."
      setMessage(reason); log(manual ? "Dosya eklenemedi" : "Tarama hatası", reason, true)
    } finally { setPending("") }
  }
  return <div className="modal-backdrop" onMouseDown={e => { if (!pending && e.target === e.currentTarget) close() }}>
    <section className="small-modal library-picker" role="dialog" aria-modal="true" aria-labelledby="add-title">
      <div className="small-modal-top"><span className="small-icon"><FolderPlus/></span><button className="modal-close" aria-label={t("Kapat")} disabled={!!pending} onClick={close}><X/></button></div>
      <h2 id="add-title">{t("Kütüphaneye oyun ekle")}</h2>
      <p>{t("Steam, Epic Games, Riot ve GOG kayıtlarını tarayın veya EXE, Windows kısayolu ya da Steam .url dosyası seçin.")}</p>
      <div className="choices">
        <button disabled={!!pending} className="primary-button" onClick={() => load(false)}><Search/>{t("Oyunları tara")}</button>
        <button disabled={!!pending} className="secondary-button" onClick={() => load(true)}><FolderPlus/>{t("Dosya seç")}</button>
      </div>
      <p role="status">{localize(pending || message)}</p>
      {!!entries.length && <>
        <label className="pick-all"><input type="checkbox" checked={chosen.length === entries.length}
          onChange={e => setChosen(e.target.checked ? entries.map(x => x.exe) : [])}/>{t("Tümünü seç")}</label>
        <div className="pick-list">{entries.map(item => <label key={item.exe}>
          <input type="checkbox" checked={chosen.includes(item.exe)} onChange={e => setChosen(e.target.checked ? [...chosen,item.exe] : chosen.filter(path => path !== item.exe))}/>
          <span><strong>{item.title}</strong> · {item.launcher}<small title={item.exe}>{item.exe}</small></span>
        </label>)}</div>
        <div className="small-modal-footer"><button className="secondary-button" disabled={!!pending} onClick={close}>{t("İptal")}</button>
          <button className="primary-button" disabled={!chosen.length || !!pending} onClick={() => add(entries.filter(e => chosen.includes(e.exe)))}>{t("Ekle veya güncelle")} ({chosen.length})</button>
        </div>
      </>}
    </section>
  </div>
}
