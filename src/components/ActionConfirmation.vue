<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { pendingConfirmation as request, settleConfirmation as settle } from '@/utils/confirmation'

const cancel = ref(null)
const route = useRoute()
watch(() => route.fullPath, () => settle())
onBeforeUnmount(() => settle())
</script>

<template>
  <v-dialog :model-value="!!request" max-width="440" aria-labelledby="confirm-title"
    aria-describedby="confirm-target confirm-body" @update:model-value="!$event && settle()"
    @after-enter="cancel?.$el.focus()">
    <v-card v-if="request" class="confirm-panel" rounded="lg">
      <h2 id="confirm-title">{{ request.title }}</h2>
      <div id="confirm-target">{{ request.target }}</div>
      <p id="confirm-body">{{ request.message }}</p>
      <div class="actions">
        <v-btn ref="cancel" variant="outlined" @click="settle()">取消</v-btn>
        <v-btn variant="flat" :color="request.tone" @click="settle(true)">{{ request.action }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.confirm-panel { padding:22px 24px 20px; overflow-wrap:anywhere; }
h2 { font-size:19px; font-weight:700; line-height:1.5; }
#confirm-target { margin:14px 0 10px; padding:10px 12px; border-radius:6px; background:rgba(var(--v-theme-on-surface),.055); font-size:15px; font-weight:600; }
p { font-size:14px; line-height:1.7; color:rgba(var(--v-theme-on-surface),.8); }
.actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:10px; margin-top:22px; }
.actions .v-btn { border-radius:6px !important; letter-spacing:normal; min-width:80px; }
.actions .v-btn--outlined { border-color:rgba(var(--v-theme-on-surface),.28); }
.actions .v-btn:focus-visible { outline:2px solid rgb(var(--v-theme-primary)); outline-offset:2px; }
</style>
