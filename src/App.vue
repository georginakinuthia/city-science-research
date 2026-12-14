<template>
  <main class="flex h-screen w-screen">
    <ScenarioAExport v-if="exportingScenarioA" />
    <MapView v-else-if="mode === 'freetown'" />
    <SandboxView v-else />
  </main>
</template>

<script setup lang="ts">
import 'maplibre-gl/dist/maplibre-gl.css'

import { defineAsyncComponent,provide, ref } from 'vue'

import MapView from './components/MapView.vue'

const exportingScenarioA = new URLSearchParams(window.location.search).get('export') === 'scenario-a'
const ScenarioAExport = defineAsyncComponent(() => import('./components/ScenarioAExport.vue'))
const SandboxView = defineAsyncComponent(() => import('./components/SandboxView.vue'))

const mode = ref<'freetown' | 'sandbox'>('freetown')
provide('appMode', mode)
</script>
