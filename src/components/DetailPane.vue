<script setup>
import { provide } from 'vue'
import { routeLocationKey, useRouter } from 'vue-router'
import VnDetail from '@/pages/VnDetail.vue'

const props = defineProps({ id: { type: String, required: true } })
const router = useRouter()
// Reuse the full detail page with its own resolved route. Changing the selected
// work unmounts this keyed pane and cancels its outstanding detail requests.
provide(routeLocationKey, router.resolve('/vn/' + props.id))
</script>
<template>
  <aside class="detail-pane" :aria-label="$t('vn.details')">
    <VnDetail />
  </aside>
</template>
