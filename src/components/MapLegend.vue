<script setup>
import { VEGETATION } from '../assets/palette'
import { TACUBAYA_LEGEND } from '../config'
import { useMapStore } from '../stores/map'

const mapStore = useMapStore()
</script>

<template>
  <ul class="map-legend" aria-label="Map legend">
    <li v-for="item in TACUBAYA_LEGEND" :key="item.id">
      <button type="button" class="legend-item" :aria-pressed="mapStore.layerVisibility[item.id]"
        @click="mapStore.toggleLayer(item.id)">
        <span class="legend-swatch" :class="{ 'bus-swatch': item.id === 'buses', 'tree-swatch': item.id === 'trees' }" aria-hidden="true"
          :style="{ borderColor: item.color, backgroundColor: item.id === 'buses' ? item.color : item.id === 'trees' ? `${VEGETATION}38` : undefined }"></span>
        {{ item.label }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
@reference "../assets/tailwind.css";

.map-legend {
  @apply absolute bottom-3 left-3 right-10 z-10 flex w-fit
         flex-wrap items-center gap-x-3 gap-y-1 rounded-xl
         bg-dark px-3 py-1.5 text-[11px] leading-tight text-lighter;
  max-width: calc(100% - 3.25rem);
}

.legend-item {
  @apply flex cursor-pointer items-center gap-1.5 whitespace-nowrap;
}

.legend-item[aria-pressed='false'] {
  @apply opacity-50 line-through;
}

.legend-swatch {
  @apply inline-block size-2.5 rounded-sm border-2;
}

.tree-swatch {
  @apply rounded-full border;
}

.bus-swatch {
  @apply size-1 rounded-none border-0;
  opacity: 0.60;
}
</style>
