import { test } from "node:test"
import assert from "node:assert/strict"
import { aspectRatio, migrateTarget, profileForMonitor, rememberScreens, resolveLegacyId } from "../lib/monitors.ts"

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
