import messages from "./messages.json" with { type: "json" }

export const languages = { tr:"Türkçe", en:"English", es:"Español", de:"Deutsch", fr:"Français" }
export type Language = keyof typeof languages
export type Message = keyof typeof messages
export function languageOf(tag?: string | null): Language {
  const base = tag?.toLowerCase().split(/[-_]/)[0] ?? ""
  return Object.hasOwn(languages,base) ? base as Language : "en"
}

type Translations = Partial<Record<Language,string>>
export function translated(copy: Translations, language: Language) {
  return copy[language] || copy.en || ""
}

// Source strings are stable identifiers shared by React, Rust and existing local activity records.
const patterns = Object.keys(messages).filter(key => key.includes("{")).map(key => {
  const parts = key.split(/(\{\w*\})/)
  const expression = parts.map((p,i) => i%2 ? "(.+?)" : p.replace(/[.*+?^$()|[\]\\]/g,"\\$&")).join("")
  return {key:key as Message, match:new RegExp("^"+expression+"$"), args:parts.filter((_,i) => i%2)}
}).sort((a,b) => b.key.length - a.key.length)

export function translator(locale: Language) {
  const t = (key: Message, ...params: (string|number)[]) => {
    const copy = locale === "tr" ? key : translated(messages[key],locale)
    return copy.replace(/\{(\d+)\}/g,(slot,i) => params[i] === undefined ? slot : String(params[i]))
  }
  function localize(value?: string, depth = 0): string {
    if (!value || locale === "tr" || depth > 4) return value ?? ""
    if (Object.hasOwn(messages,value)) return t(value as Message)
    for (const {key, match,args} of patterns) {
      const groups = match.exec(value)
      if (groups) return t(key).replace(/\{\w*\}/g,slot => localize(groups[args.indexOf(slot)+1],depth+1))
    }
    if (value.includes(" · ")) return value.split(" · ").map(part => localize(part,depth+1)).join(" · ")
    return value
  }
  return {locale,t,localize}
}
