import { test } from "node:test"
import assert from "node:assert/strict"
import { appearance, creditSession, leader, mergeEntries, restoreGame, themes } from "../lib/library.ts"
import { guides, recommendation } from "../lib/guide.ts"

const profile = {monitor:"device1", ratio:"16:9",resolution:"1920 × 1080",refresh:"59.94 Hz", rate:{numerator:60000,denominator:1001}}
const sample = {source:"steam:730",title:"Counter-Strike 2",exe:"C:/Steam/cs2.exe",launcher:"Steam",build:"123"}
test("only new seconds count across polls, reload and the next game",()=>{
  const [zero]=mergeEntries([], [sample], profile)
  assert.equal(creditSession(zero,"client",0),zero)
  const first=creditSession(zero,"one",8)
  const reload=restoreGame(JSON.parse(JSON.stringify(first)))
  assert.equal(creditSession(reload,"one",8),reload)
  assert.equal(creditSession(reload,"one",4),reload)
  const next=creditSession(creditSession(reload,"one",12),"two",2)
  assert.equal(next.playedSeconds,14)
  assert.equal(leader([next,{...zero,id:"other",playedSeconds:15}]),"other")
  assert.equal(leader([creditSession(next,"two",4),{...zero,id:"other",playedSeconds:15}]),next.id)
})
test("old sample minutes never create a leader; local seconds survive restart",()=>{
  const saved=restoreGame({playTimeMinutes:5000,id:"example",exe:".../test.exe"})
  assert.equal(saved.playedSeconds,0)
  assert.equal(leader([saved]),undefined)
  const real=restoreGame(JSON.parse(JSON.stringify({...saved,playedSeconds:65})))
  assert.equal(leader([real]),real.id)
  assert.equal(leader([restoreGame({...saved,playedSeconds:-1})]),undefined)
})
test("merge links the old card and retains profile, favorites, custom art and local time",()=>{
  const previous={id:"cs2",title:sample.title,exe:".../cs2.exe",image:"data:image/jpeg;base64,AAAA",playedSeconds:91,favorite:true,launch:profile}
  const result=mergeEntries([previous],[sample],{})
  assert.equal(result.length,1)
  const [item]=result
  assert.equal(item.id,"cs2")
  assert.equal(item.exe,sample.exe)
  assert.equal(item.playedSeconds,91)
  assert.deepEqual(item.launch,profile)
  assert.equal(item.favorite,true)
  assert.equal(item.image,previous.image)
  const moved=mergeEntries(result,[{...sample,exe:"D:/Game/cs2.exe"}],{})
  assert.equal(moved.length,1)
  assert.equal(moved[0].exe,"D:/Game/cs2.exe")
})
test("same EXE and shortcut target cannot create duplicate cards",()=>{
  const added=mergeEntries([], [sample,{...sample,source:"",exe:"c:\\steam\\CS2.exe"}],profile)
  assert.equal(added.length,1)
  assert.equal(added[0].playedSeconds,0)
  assert.equal(added[0].source,"steam:730")
})
test("palette restores valid individual colors only",()=>{
  const custom=appearance({theme:"Mor", colors:{panel:"#456789",background:"invalid"}})
  assert.equal(custom.colors.panel,"#456789")
  assert.equal(custom.colors.background,themes.Mor.background)
  assert.equal(appearance({theme:"unknown"}).theme,"Dark")
})
test("each guide has a source, three distinct targets and a low-memory warning",()=>{
  assert.equal(new Set(guides.map(g=>g.source)).size,20)
  for(const game of guides){
    assert.match(game.url,/^https:\/\/(store\.steampowered\.com|support-[a-z]+\.riotgames\.com)\//)
    const results=[0,1,2].map(goal=>recommendation(game,goal,{ram_mb:32768,threads:8,gpus:[["sample",8192]]}))
    assert.equal(new Set(results).size,3)
    assert(!results.some(r=>r.includes("undefined")))
    assert.match(recommendation(game,1,{ram_mb:1024,gpus:[]}),/öneremiyoruz/)
  }
})
