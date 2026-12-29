/**
 * Runs ONE simulation without the map and prints its results as JSON.
 * Started many times by scripts/batch-runs.mjs. It uses the same loading code,
 * settings and step order as the web app, so results describe the real model.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { bbox } from '@turf/turf'
import { createPinia, setActivePinia } from 'pinia'

import { GEOMETRY, TIMING, WGS84 } from '../../src/config'
import { createDefaultBehaviorParams, setBehaviorParams } from '../../src/sim/agentBehavior'
import { INTERVENTION_RULES } from '../../src/sim/scenarioBInterventions'
import { Simulation } from '../../src/sim/Simulation'
import { computePatchesWidth, spawnFromNodes } from '../../src/stores/geo'
import { useScenariosStore } from '../../src/stores/scenarios'

const [variant = 'A', seedText = '1', minutesText = '15', warmupText = '2'] = process.argv.slice(2)
const seed = Number(seedText)
const steps = Math.round(Number(minutesText) * 60 / TIMING.baseDeltaTime)
const warmupSteps = Math.round(Number(warmupText) * 60 / TIMING.baseDeltaTime)

/** Same generator the app uses for its seeded video export. */
function seededRandom(start: number): () => number {
  let state = start >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ state >>> 15, state | 1)
    value ^= value + Math.imul(value ^ value >>> 7, value | 61)
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
}
// Arrivals and agent choices use separate streams. A given seed therefore sends the
// same people to the same places in every variant, which makes the comparison fair.
const arrivals = seededRandom(seed * 7919)
const choices = seededRandom(seed * 104729 + 1)
Math.random = choices

const rules = Object.values(INTERVENTION_RULES)
if (variant === 'B_no_risk_cut' || variant === 'B_layout_only') {
  for (const rule of rules) rule.crimeRiskMultiplier = 1
}

// The store loads files over the network in the browser. Read them from disk here.
const root = join(process.cwd(), 'public')
Object.assign(globalThis, {
  window: { location: { origin: 'http://localhost' } },
  fetch: async (url: URL) => {
    try {
      return new Response(readFileSync(join(root, decodeURIComponent(url.pathname)), 'utf8'))
    } catch {
      return new Response('', { status: 404 })
    }
  },
})

setActivePinia(createPinia())
const store = useScenariosStore()
await store.loadScenarios()
if (!store.scenarioA || !store.scenarioB) throw new Error(store.error ?? 'Scenarios did not load.')
const scenario = variant === 'A' ? store.scenarioA : store.scenarioB
if (variant === 'B_layout_only' && scenario.routing) {
  // Keep B's stalls and buses, drop every assumed benefit of the redesigned areas.
  scenario.routing.interventionZones = undefined
  for (const crossing of scenario.routing.pedestrian?.zebraCrossings?.features ?? []) crossing.properties.improved = 0
}

const boxes = [store.scenarioA, store.scenarioB].map((s) => bbox(s.routing!.studyBoundary!, { recompute: true }))
const south = Math.min(...boxes.map((b) => b[1]!))
const north = Math.max(...boxes.map((b) => b[3]!))
const latPad = GEOMETRY.bboxPaddingMeters * WGS84.degPerMeterEquator
const lonPad = latPad / Math.cos((south + north) * Math.PI / 360)
const bounds: [number, number, number, number] = [
  Math.min(...boxes.map((b) => b[0]!)) - lonPad, south - latPad,
  Math.max(...boxes.map((b) => b[2]!)) + lonPad, north + latPad,
]

setBehaviorParams(createDefaultBehaviorParams())
const sim = new Simulation(bounds, computePatchesWidth(bounds, GEOMETRY.targetPatchMeters))
const nodes = store.sharedNodes.map((node) => ({
  ...node,
  worldX: node.coords && sim.lonToX(node.coords[0]),
  worldY: node.coords && sim.latToY(node.coords[1]),
}))
sim.generateScenario(scenario, nodes)

let agentSteps = 0
let exposedSteps = 0
const start = { events: 0, arrivals: 0, distance: 0, time: 0 }
for (let step = 0; step < steps; step++) {
  Math.random = arrivals
  const spawns = spawnFromNodes(nodes, TIMING.baseDeltaTime)
  Math.random = choices
  sim.pendingSpawns = spawns
  sim.step()
  if (step + 1 === warmupSteps) {
    Object.assign(start, { events: sim.cumulativeExposureEvents, arrivals: sim.totalArrivals,
      distance: sim.totalNormalDistanceTraveled, time: sim.totalNormalTime })
  } else if (step >= warmupSteps) {
    agentSteps += sim.pedAliveCount
    exposedSteps += sim.activeExposureCount
  }
}

process.stdout.write(`${JSON.stringify({
  variant,
  seed,
  exposure_pct_of_time: 100 * exposedSteps / agentSteps,
  exposure_entries: sim.cumulativeExposureEvents - start.events,
  arrivals: sim.totalArrivals - start.arrivals,
  mean_people: agentSteps / (steps - warmupSteps),
  mean_walking_speed_ms: (sim.totalNormalDistanceTraveled - start.distance) / (sim.totalNormalTime - start.time),
})}\n`)
