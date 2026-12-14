<script setup>
import maplibregl from 'maplibre-gl'
import { defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'

import { CRIME_RISK_MARKER } from '../config'
import { createTacubayaAgentsLayer } from '../rendering/TacubayaAgentsLayer'
import {
  addTacubayaInterventions, addTacubayaMapAssets, createTacubayaBasemap, loadTacubayaMapAssets, updateTacubayaCrime,
} from '../sim/createMapRenderer'
import { useMapStore } from '../stores/map'
import { useModelsStore } from '../stores/models'
import { useScenariosStore } from '../stores/scenarios'
import { useSimulationStore } from '../stores/simulation'
import MapLegend from './MapLegend.vue'

const CentralControls = defineAsyncComponent(() => import('./CentralControl.vue'))
const mapStore = useMapStore()
const modelsStore = useModelsStore()
const scenariosStore = useScenariosStore()
const simStore = useSimulationStore()
const loadError = ref('')
const panels = [
  { container: 'mapA', map: null, renderer: null },
  { container: 'mapB', map: null, renderer: null },
]
let disposed = false

onMounted(async () => {
  try {
    // The local basemap and site overlays have no dependency on simulation startup.
    const assets = loadTacubayaMapAssets().catch((error) => {
      console.error('Tacubaya map layers could not load:', error)
      return []
    })
    const scenariosReady = scenariosStore.hasScenarios ? Promise.resolve() : scenariosStore.loadScenarios()
    for (const [index, panel] of panels.entries()) {
      const map = new maplibregl.Map({
        ...mapStore.baseConfig,
        container: panel.container,
        style: createTacubayaBasemap(),
      })
      panel.map = map
      let styleGeneration = 0
      map.on('style.load', async () => {
        const generation = ++styleGeneration
        const loaded = await assets
        if (disposed || generation !== styleGeneration) return
        addTacubayaMapAssets(map, loaded[index] ?? [])
        mapStore.applyLayerVisibility(map)
        await scenariosReady
        if (disposed || generation !== styleGeneration) return
        const scenario = index === 0 ? scenariosStore.scenarioA : scenariosStore.scenarioB
        panel.renderer?.attach()
        if (index === 1) addTacubayaInterventions(map, scenario?.routing?.interventionZones)
      })
    }
    mapStore.setMapReferences(panels[0].map, panels[1].map)

    await scenariosReady
    if (disposed) return
    const { scenarioA, scenarioB, sharedNodes, error } = scenariosStore
    if (!scenarioA || !scenarioB) throw new Error(error || 'Scenario data is unavailable.')

    const models = await modelsStore.initModel(scenarioA, scenarioB, sharedNodes)
    if (disposed) return

    for (const [index, panel] of panels.entries()) {
      const model = models[index]
      const { map } = panel
      let lastPositions
      let crimeRefresh = 0
      let crimeWasVisible = false
      panel.renderer = {
        attach() {
          if (!map.getLayer('agents')) map.addLayer(createTacubayaAgentsLayer(model))
          updateTacubayaCrime(map, model)
        },
        draw() {
          if (lastPositions === model.pedX) return
          lastPositions = model.pedX
          const firstExposed = model.pedVisualRisk.indexOf(CRIME_RISK_MARKER)
          const crimeVisible = firstExposed >= 0 && firstExposed < model.pedCount
          if ((crimeVisible && crimeRefresh++ % 5 === 0) || crimeVisible !== crimeWasVisible) {
            updateTacubayaCrime(map, model)
          }
          crimeWasVisible = crimeVisible
          map.triggerRepaint()
        },
      }
      if (map.getLayer('background')) panel.renderer.attach()
    }
    modelsStore.getClient()?.onSnapshot((index) => {
      panels[index]?.renderer?.draw()
    })
    simStore.registerMasterControllers({
      viewA: panels[0].renderer,
      viewB: panels[1].renderer,
    })
    if (simStore.isRunning) simStore.start()
  } catch (error) {
    if (disposed) return
    loadError.value = 'The simulation could not start.'
    console.error('Tacubaya initialization failed:', error instanceof Error ? error.message : String(error), error)
  }
})

onUnmounted(() => {
  disposed = true
  simStore.destroy()
  for (const panel of panels) panel.map?.remove()
  mapStore.setMapReferences(null, null)
})
</script>

<template>
  <div class="page-grid bg-darkest">
    <div class="grid-sidebar">
      <p v-if="loadError" class="absolute left-3 top-3 z-20 rounded-md bg-dark px-3 py-2 text-sm text-lighter" role="alert">
        {{ loadError }}
      </p>
      <CentralControls />
    </div>
    <div id="mapA" class="map-container grid-map-a relative">
      <MapLegend />
    </div>
    <div id="mapB" class="map-container grid-map-b relative">
      <MapLegend />
    </div>
  </div>
</template>

<style scoped>
@reference "../assets/tailwind.css";

.page-grid {
  @apply relative h-full w-full gap-1.5 p-1.5;
  display: grid;
  grid-template-columns: min(33.33%, 34rem) 1fr 1fr;
  grid-template-rows: 1fr;
}

.map-container {
  @apply overflow-hidden rounded-lg;
}

.grid-map-a {
  min-height: 0;
}

.grid-map-b {
  min-height: 0;
}

.grid-sidebar {
  @apply flex h-full w-full items-stretch overflow-hidden;
  min-height: 0;
}
</style>
