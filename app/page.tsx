import ElarManager from "./elar-manager"
import { LanguageProvider } from "./language"

export default function Page() {
  return <LanguageProvider><ElarManager /></LanguageProvider>
}
