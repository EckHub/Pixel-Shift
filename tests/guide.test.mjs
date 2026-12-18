import { test } from "node:test"
import assert from "node:assert/strict"
import { goals, guides, settingValue } from "../lib/guide.ts"

const full = {threads: 8, gpu:["NVIDIA GeForce RTX 4070", 8192], rendering:"directx12"}
const rows = guides.flatMap(game => game.settings)
test("the supplied guide preserves every label and all 720 profile fields, including nulls", () => {
  assert.equal(new Set(guides.map(game => game.id)).size,30)
  assert.equal(rows.length,240)
  let missing = 0
  for (const game of guides) {
    assert.equal(new Set(game.settings.map(s => s.id)).size,game.settings.length)
    assert(game.sources.length && game.sources.every(src => new URL(src.url).protocol === "https:"))
    for(const setting of game.settings){
      assert(setting.label && setting.description_tr)
      for(const goal of goals){
        const value = setting.recommendations[goal]
        if(value === null) missing++
        assert.equal(settingValue(setting,goal,full),value)
      }
    }
  }
  assert.equal(missing,4)
})
test("unconfirmed hardware, profile and renderer conditions hide inapplicable rows",()=>{
  const dx12 = rows.filter(r=>r.condition?.rendering_mode)
  assert.equal(dx12.length,4)
  for(const row of dx12){
    assert.equal(settingValue(row,"competitive",full),null)
    assert.equal(settingValue(row,"balanced",{}),null)
    assert.equal(settingValue(row,"quality",{rendering:"performance"}),null)
    assert.equal(settingValue(row,"quality",full),row.recommendations.quality)
  }
  for(const row of rows.filter(r=>/NVIDIA/.test(r.label))){
    for(const gpu of [undefined,["AMD Radeon",16384],["NVIDIA GTX 1080",8192]]){
      assert.equal(settingValue(row,"balanced",{gpu}),null)
    }
  }
  const threads=rows.find(r=>r.condition?.cpu_threads_min)
  assert.equal(settingValue(threads,"balanced",{threads:7}),null)
  assert.equal(settingValue(threads,"balanced",full),threads.recommendations.balanced)
  const vram=rows.find(r=>r.condition?.vram_gb_min_for_quality)
  assert.equal(settingValue(vram,"quality",{gpu:["GPU",8191]}),null)
  assert.equal(settingValue(vram,"balanced",{}),vram.recommendations.balanced)
  assert.equal(settingValue({...vram,condition:{unknown:true}},"quality",full),null)
})
