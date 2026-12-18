import { test } from "node:test"
import assert from "node:assert/strict"
import {
  aspectRatio, defaultProfile, followDefault, fromMode, matchingMode, migrateTarget, modeOptions, profileForMonitor,
  profileIssue, rateKey, rateLabel, rememberScreens, resolveLegacyId, selectMode,
} from "../lib/monitors.ts"

const primary = { id: "path-A", name: "Ekran 1", model: "Panel", resolution: "1920 × 1080", refresh: "59.94 Hz" }
const secondary = { ...primary, id: "path-B", name: "Ekran 2" }
const screens = [primary, secondary]
const legacy = { monitor: "m2", ratio: "4:3", resolution: "1280 × 960", refresh: "144 Hz" }

test("old targets follow the saved default or bind to the intended second display", () => {
  assert.equal(resolveLegacyId("m2", screens), secondary.id)
  assert.deepEqual(migrateTarget(legacy, "m2", screens), { ...legacy, monitor: "" })
  assert.deepEqual(migrateTarget(legacy, "m1", screens), { ...legacy, monitor: secondary.id })
  assert.equal(migrateTarget(legacy, "m1", [primary]).monitor, "m2")
})

test("disconnect, reordering and identical model names never retarget a saved profile", () => {
  const pinned = { ...legacy, monitor: secondary.id }
  for (const connected of [[], [primary], [secondary, primary]]) {
    assert.equal(resolveLegacyId(secondary.id, connected), secondary.id)
    assert.equal(migrateTarget(pinned, primary.id, connected), pinned)
  }
})

test("refresh updates known values without deleting the disconnected display", () => {
  const changed = { ...secondary, refresh: "120 Hz" }
  const known = rememberScreens(screens, [changed])
  assert.deepEqual(known, [primary, changed])
  assert.deepEqual(rememberScreens(known, []), known)
  assert.deepEqual(rememberScreens(known, screens), screens)
})

test("desktop defaults preserve current frequency, portrait and wide aspect ratios", () => {
  assert.deepEqual(profileForMonitor(primary), { monitor: "", ratio: "16:9", resolution: primary.resolution, refresh: "59.94 Hz" })
  assert.equal(aspectRatio("1920 × 1200"), "16:10")
  assert.equal(aspectRatio("1080 × 1920"), "9:16")
  assert.equal(aspectRatio("5120 × 1440"), "32:9")
})

const mode = (width, height, numerator, denominator = 1) => ({ width, height, numerator, denominator })
const fractional = mode(1920, 1080, 60000, 1001)
const first = { ...primary, modes: [
  fractional, mode(1920, 1080, 60), mode(1280, 720, 120), mode(1280, 960, 144),
  mode(1280, 1024, 75), mode(1920, 1200, 60), mode(2560, 1080, 100),
] }
const second = { ...secondary, modes: [mode(1600, 1200, 75), mode(1920, 1080, 120)] }

test("highest physical rate on a new target, exact manual rate on reload or same size", () => {
  const fast = mode(1440,1080,360113,1000)
  const slow = mode(1440,1080,120)
  const panel = {...first, modes:[slow,fast,mode(1280,960,120),mode(1920,1080,420),mode(1440,1080,240)]}
  const auto = selectMode(fromMode("",panel.modes[2]),panel,"resolution","1440 × 1080")
  assert.equal(matchingMode(auto,panel),fast)
  assert.equal(rateLabel(fast,modeOptions(auto,panel).rates),"360 Hz")
  assert.equal(rateKey(auto.rate),"360113/1000")
  const manual = JSON.parse(JSON.stringify(selectMode(auto,panel,"refresh","120/1")))
  assert.equal(selectMode(manual,panel,"resolution",manual.resolution),manual)
  assert.equal(matchingMode(manual,panel),slow)
  assert.equal(selectMode(manual,panel,"refresh","420/1"),manual)
  assert.equal(defaultProfile(panel).refresh,"420 Hz")
  assert.deepEqual(followDefault(manual,panel),auto)
  const pinned = {...manual,monitor:second.id}
  assert.equal(followDefault(pinned,panel),pinned)
  assert.equal(followDefault(manual,second),manual)
  assert.equal(matchingMode(selectMode(pinned,panel,"monitor",panel.id),panel),fast)
})

test("ratios, sizes and available rates cascade from one device only", () => {
  const profile = profileForMonitor(first)
  const { ratios, resolutions, rates } = modeOptions(profile, first)
  assert.deepEqual(new Set(ratios), new Set(["16:9", "16:10", "4:3", "5:4", "64:27"]))
  assert.deepEqual(resolutions, ["1920 × 1080", "1280 × 720"])
  assert.deepEqual(rates.map(rateKey), ["60/1", "60000/1001"])
  const smaller = selectMode(profile, first, "resolution", "1280 × 720")
  assert.equal(smaller.refresh, "120 Hz")
  assert.equal(selectMode(smaller, first, "refresh", "60/1"), smaller)
  const changed = selectMode(smaller, first, "ratio", "4:3")
  assert.deepEqual(changed, fromMode("", first.modes[3]))
  assert.equal(selectMode(changed, first, "resolution", "1600 × 1200"), changed)
})

test("fractional, integer and legacy rates remain distinct after a JSON round trip", () => {
  const saved = JSON.parse(JSON.stringify(profileForMonitor(first)))
  assert.equal(rateKey(saved.rate), "60000/1001")
  assert.equal(matchingMode(saved, first), fractional)
  assert.equal(rateLabel(fractional, first.modes), "59,94 Hz")
  const exact = selectMode(saved, first, "refresh", "60/1")
  assert.equal(matchingMode(exact, first), first.modes[1])
  assert.equal(matchingMode({ ...exact, rate: undefined }, first), first.modes[1])
  assert.equal(matchingMode({ ...saved, rate: { numerator: 5994, denominator: 100 } }, first), undefined)
})

test("a missing device or an invalid saved combination stays intact and cannot supply options", () => {
  const saved = Object.freeze(fromMode(first.id, fractional))
  assert.match(profileIssue(saved, undefined), /bağlı değil/)
  assert.match(profileIssue(saved, primary), /okunamadı/)
  assert.match(profileIssue(saved, second), /desteklenmiyor/)
  assert.equal(modeOptions(saved, undefined).ratios.length, 0)
  assert.equal(modeOptions(saved, second).selected, undefined)
  assert.equal(rememberScreens([], [first])[0].modes, undefined)
  const moved = selectMode(saved, second, "monitor", second.id)
  assert.equal(moved.monitor, second.id)
  assert.equal(moved.refresh, "120 Hz")
  assert.equal(profileIssue(saved, first), "")
})
