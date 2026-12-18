import terms from "./guide-terms.json" with { type: "json" }
import descriptions from "./guide-descriptions.json" with { type: "json" }
import notes from "./guide-notes.json" with { type: "json" }
import type { Language } from "./i18n"

type Catalog = Record<string, Partial<Record<Language, string>>>
const englishTerms: Catalog = terms
const turkishText: Catalog = { ...descriptions, ...notes }

export function guideText(locale: Language) {
  return {
    // The source term is also the English fallback. Numbers and technology names stay intact.
    term: (source: string) => englishTerms[source]?.[locale] ?? source,
    prose: (source: string) => locale === "tr" ? source :
      turkishText[source]?.[locale] ?? turkishText[source]?.en ?? "",
  }
}
