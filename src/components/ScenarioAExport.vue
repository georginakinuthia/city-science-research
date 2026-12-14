<script setup lang="ts">
import maplibregl from 'maplibre-gl'
import { onMounted, onUnmounted, ref } from 'vue'

import { TACUBAYA_CAMERA, TACUBAYA_CROWD } from '../config'
import { createTacubayaAgentsLayer } from '../rendering/TacubayaAgentsLayer'
import {
  addTacubayaMapAssets, createTacubayaBasemap, loadTacubayaMapAssets, updateTacubayaCrime,
} from '../sim/createMapRenderer'
import type { SimView } from '../sim/SimView'
import { useBehaviorStore } from '../stores/behavior'
import { useModelsStore } from '../stores/models'
import { useScenariosStore } from '../stores/scenarios'

const CAPTURE_SEED = 428157
const WIDE = { center: [-99.18832, 19.40248] as const, zoom: 17.85 }
// Shared node of Cerrada Rufina and Calle Arquitecto Carlos Lazo in OpenStreetMap.
const CLOSE = { center: [-99.1879851, 19.4022826] as const, zoom: 19.45 }

function cameraAt(progress: number): maplibregl.CameraOptions {
  const eased = progress * progress * (3 - 2 * progress)
  const interpolate = (from: number, to: number) => from + (to - from) * eased
  return {
    center: [
      interpolate(WIDE.center[0], CLOSE.center[0]),
      interpolate(WIDE.center[1], CLOSE.center[1]),
    ],
    zoom: interpolate(WIDE.zoom, CLOSE.zoom),
    pitch: TACUBAYA_CAMERA.pitch,
    bearing: TACUBAYA_CAMERA.bearing,
  }
}

function copyAgents(agents: SimView) {
  const { pedCount, pedX, pedY, pedVisualRisk, captureAgentIds } = agents.snapshot
  if (!captureAgentIds) throw new Error('The capture snapshot does not contain agent IDs.')
  return {
    ids: captureAgentIds,
    x: pedX.slice(0, pedCount), y: pedY.slice(0, pedCount), risk: pedVisualRisk.slice(0, pedCount),
  }
}

const container = ref<HTMLDivElement>()
const error = ref('')
const models = useModelsStore()
const scenarios = useScenariosStore()
const behavior = useBehaviorStore()
let map: maplibregl.Map | undefined
let disposed = false

const captureWindow = window as Window & {
  tacubayaExport?: { frame: (index: number, duration: number, count: number) => Promise<number> }
}

onMounted(async () => {
  try {
    const view = map = new maplibregl.Map({
      container: container.value!,
      style: createTacubayaBasemap(),
      ...cameraAt(0),
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: 1,
      canvasContextAttributes: { antialias: true },
    })
    let mapError: Error | undefined
    view.on('error', (event) => { mapError ??= event.error })

    // Preserve Scenario A's shared input nodes and grid extent from the comparison view.
    const [assets] = await Promise.all([
      loadTacubayaMapAssets(),
      scenarios.loadScenarios(),
      view.once('style.load'),
    ])
    if (disposed) return
    const { scenarioA, scenarioB, sharedNodes } = scenarios
    if (!scenarioA || !scenarioB) throw new Error(scenarios.error || 'Scenario A inputs are unavailable.')

    const stepSeconds = behavior.snapshotParams().baseDeltaTime
    const [agents] = await models.initModel(scenarioA, scenarioB, sharedNodes, CAPTURE_SEED)
    if (disposed) return
    const worker = models.getClient()!
    addTacubayaMapAssets(view, assets[0])
    const buffers = Array.from({ length: 2 }, () => ({
      x: new Float32Array(TACUBAYA_CROWD.capacity), y: new Float32Array(TACUBAYA_CROWD.capacity),
    }))
    let before = copyAgents(agents)
    let after = before
    let afterTick = 0
    const nextById = new Map<number, number>()
    const renderAgents = {
      pedCount: 0,
      pedX: buffers[0]!.x,
      pedY: buffers[0]!.y,
      pedVisualRisk: before.risk,
      xToLon: agents.xToLon.bind(agents),
      yToLat: agents.yToLat.bind(agents),
    }
    view.addLayer(createTacubayaAgentsLayer(renderAgents))

    let nextFrame = 0
    let displayedCrime: typeof before | undefined
    let exposedCount = 0
    captureWindow.tacubayaExport = {
      async frame(index, duration, count) {
        if (index !== nextFrame || !Number.isFinite(duration) || duration <= 0 || count < 2 || index >= count) {
          throw new Error('Request frames in order with a valid capture duration.')
        }
        const progress = index / (count - 1)
        const timeInTicks = progress * duration / stepSeconds
        const requiredTick = Math.ceil(timeInTicks)
        while (afterTick < requiredTick) {
          before = after
          await worker.captureStep()
          after = copyAgents(agents)
          afterTick++
          nextById.clear()
          after.ids.forEach((id, i) => nextById.set(id, i))
        }
        // Interpolate positions by ID without changing the model's timestep or risk states.
        const fraction = Math.max(0, timeInTicks - (afterTick - 1))
        const wholeTick = Number.isInteger(timeInTicks)
        const current = wholeTick ? after : before
        const buffer = buffers[index % buffers.length]!
        renderAgents.pedX = buffer.x
        renderAgents.pedY = buffer.y
        renderAgents.pedCount = current.ids.length
        renderAgents.pedVisualRisk = current.risk
        for (let i = 0; i < current.ids.length; i++) {
          const j = wholeTick ? undefined : nextById.get(current.ids[i]!)
          const x = current.x[i]!, y = current.y[i]!
          buffer.x[i] = j === undefined ? x : x + (after.x[j]! - x) * fraction
          buffer.y[i] = j === undefined ? y : y + (after.y[j]! - y) * fraction
        }

        if (current !== displayedCrime) {
          exposedCount = updateTacubayaCrime(view, renderAgents)
          displayedCrime = current
        }
        const idle = view.once('idle')
        view.jumpTo(cameraAt(progress))
        view.triggerRepaint()
        await idle
        if (mapError) throw mapError
        nextFrame++
        return exposedCount
      },
    }
  } catch (reason) {
    if (!disposed) error.value = reason instanceof Error ? reason.message : String(reason)
  }
})

onUnmounted(() => {
  disposed = true
  delete captureWindow.tacubayaExport
  models.disposeClient()
  map?.remove()
})
</script>

<template>
  <div ref="container" class="h-full w-full" aria-label="Scenario A export">
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
