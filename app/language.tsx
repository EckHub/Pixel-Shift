"use client"

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { languageOf, languages, translator, type Language } from "@/lib/i18n"

const preference = "pixel-shift-language"
const Context = createContext({ ...translator("en"), choose: (_language:Language) => {} })
export const useLanguage = () => useContext(Context)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale,setLocale] = useState<Language | null>(null)
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    let stored: string | null = null
    try { stored = localStorage.getItem(preference) } catch { setFailed(true) }
    if (stored) setLocale(languageOf(stored))
    else if (isTauri()) void invoke<string>("windows_language").then(tag => setLocale(previous => previous ?? languageOf(tag))).catch(() => setLocale(previous => previous ?? "en"))
    else setLocale(languageOf(navigator.language))
  }, [])
  const value = useMemo(() => ({
    ...translator(locale ?? "en"),
    choose(language:Language) {
      try {
        localStorage.setItem(preference,language)
        setFailed(false)
        setLocale(language)
      } catch { setFailed(true) }
    }
  }), [locale])
  useEffect(() => {
    if (!locale) return
    document.documentElement.lang = locale
    document.title = "Pixel Shift — " + value.t("OYUN PROFİL YÖNETİCİSİ")
    if (isTauri()) void invoke("set_language",{locale}).catch(() => setFailed(true))
  }, [locale,value])
  return <Context.Provider value={value}>
    {locale && children}
    {failed && <button className="toast" role="alert" onClick={() => setFailed(false)}>{value.t("Dil değiştirilemedi.")}</button>}
  </Context.Provider>
}

export function LanguagePicker() {
  const {t,locale,choose} = useLanguage()
  return <label className="language-picker"><span>{t("Dil")}</span>
    <select className="modal-select" value={locale} onChange={e => choose(languageOf(e.target.value))}>
      {Object.entries(languages).map(([id,name]) => <option key={id} value={id} lang={id}>{name}</option>)}
    </select>
  </label>
}
