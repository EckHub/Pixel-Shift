import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import ts from "typescript"
import catalog from "../lib/messages.json" with { type:"json" }
import {languageOf,languages,translated,translator} from "../lib/i18n.ts"

test("Windows locale variants and fallback to English",()=>{
  for (const tag of ["tr-TR","en-GB","de_AT","es-MX","fr-CA"]) assert.equal(languageOf(tag),tag.slice(0,2))
  for (const tag of ["ru-RU","zh-CN",null,"","constructor"]) assert.equal(languageOf(tag),"en")
  assert.equal(translated({tr:"Ekran",en:"Display"},"de"),"Display")
})
test("all locale keys and interpolation fields are present",()=>{
  const slots = text => (text.match(/\{\w*\}/g)??[]).sort()
  for(const [key,entry] of Object.entries(catalog)){
    assert.deepEqual(Object.keys(entry).sort(),Object.keys(languages).filter(l=>l!=="tr").sort(),key)
    for (const value of Object.values(entry)){
      assert(value.trim(),key)
      assert.deepEqual(slots(value),slots(key),key)
    }
  }
})
test("UI, activity and profile messages use catalog keys",()=>{
  for (const name of ["app/elar-manager.tsx","app/library-picker.tsx","app/game-guide.tsx","app/use-session.ts","lib/monitors.ts"]){
    const source=ts.createSourceFile(name,readFileSync(name,"utf8"),ts.ScriptTarget.Latest,true)
    function visit(node){
      if(ts.isJsxText(node)) assert.doesNotMatch(node.text,/[ğüşıöçİĞÜŞÖÇ]/,name)
      if(ts.isStringLiteral(node) && /[ğüşıöçİĞÜŞÖÇ]/.test(node.text))
        assert(Object.hasOwn(catalog,node.text),name+" "+node.text)
      ts.forEachChild(node,visit)
    }
    visit(source)
  }
  for (const text of ["Ekranlar yenilendi. 2 etkin monitör bulundu.","Ekran 2 varsayılan oyun ekranı olarak ayarlandı.","2 kayıt işlendi","2 kayıt bulundu. Eklenecek oyunları ve dosya yollarını kontrol edin."]){
    const result=translator("en").localize(text)
    assert.notEqual(result,text)
    assert.match(result,/2/)
  }
})
test("all Turkish native messages have catalog entries",()=>{
  for(const name of readdirSync("src-tauri/src",{recursive:true}).filter(name=>name.endsWith(".rs"))){
    const code=readFileSync("src-tauri/src/"+name,"utf8").split("#[cfg(test)]")[0]
    for(const [,value] of code.matchAll(/"([^"\n]*[ğüşıöçİĞÜŞÖÇ][^"\n]*)"/g)){
      assert(Object.hasOwn(catalog,value),name+" "+value)
    }
  }
})
test("native messages, including nested recovery errors, keep identifiers and codes",()=>{
  for(const locale of ["en","de","fr","es"]){
    const {t,localize}=translator(locale)
    assert.equal(localize("Ekran 2"),t("Ekran {0}",2))
    const err=localize("Windows ekran modunu doğrulamadı (kod 87).")
    assert.match(err,/87/)
    assert(!err.includes("doğrulamadı"))
    const nested=localize("Oyun çalışıyor Güvenli dönüş bekliyor. Monitörün bağlantısı kesiliyor. Monitörü bağlayıp tekrar deneyin.")
    assert(!nested.includes("bağlantısı") && !nested.includes("Güvenli"))
    assert.equal(localize("Counter-Strike 2"),"Counter-Strike 2")
  }
})
