<script setup>
import { computed, onMounted, ref } from 'vue'
import { askConfirm } from '@/utils/confirmation'
import { authApi } from '@/utils/axios'
import { transferApi, sizeLabel } from '@/api/transfers'

const emit = defineEmits(['changed'])
const url = transferApi + '/storage'
const info = ref(null)
const rows = ref([])
const selected = ref([])
const opened = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const percent = computed(() => info.value ? 100 * info.value.used / info.value.total : 0)
const chosen = computed(() => rows.value.filter(r => selected.value.includes(r.id)))
const bytes = computed(() => chosen.value.reduce((n,r) => n + r.received, 0))

async function load(clean = false) {
  if (busy.value) return
  busy.value = true
  error.value = notice.value = ''
  try {
    if (clean) {
      const items = chosen.value.map(({id, updatedAt}) => ({ id, updatedAt }))
      const { data } = await authApi.post(url + '/cleanup', { items })
      notice.value = '已清理 ' + data.removed + ' 项，跳过 ' + data.skipped + ' 项，失败 ' + data.failed + ' 项'
      emit('changed')
    }
    info.value = (await authApi.get(url)).data
    if (opened.value) {
      selected.value = []
      rows.value = (await authApi.get(url + '/stale')).data
    }
  } catch (e) {
    error.value = e.response?.data?.msg || '无法读取本地存储，请检查磁盘和目录配置'
    info.value = null
  } finally {
    busy.value = false
  }
}
async function clean() {
  if (!chosen.value.length || busy.value) return
  if (await askConfirm('清理过期分片', chosen.value.length + ' 个本地任务 · 已上传 ' + sizeLabel(bytes.value),
    '所选任务的分片将被永久删除，无法继续续传。已完成的附件不受影响。', '清理分片')) await load(true)
}
onMounted(() => load())
defineExpose({ refresh: () => load() })
</script>
<template>
  <v-card variant="outlined" class="pa-3 mb-4">
    <div class="d-flex align-center flex-wrap ga-3">
      <strong>本地磁盘</strong>
      <template v-if="info">
        <span class="text-body-2">已用 {{ sizeLabel(info.used) }} / {{ sizeLabel(info.total) }}</span>
        <v-progress-linear class="meter" rounded :height="7" :model-value="percent" :color="info.warning ? 'warning' : 'primary'" />
        <span>{{ percent.toFixed(1) }}%</span>
        <span class="text-body-2">可上传 <b>{{ sizeLabel(info.available) }}</b></span>
        <v-chip v-if="info.count" size="small">{{ info.count }} 个过期任务</v-chip>
      </template>
      <span v-if="error" class="text-error">{{ error }}</span>
      <v-spacer />
      <v-btn size="small" variant="tonal" :disabled="busy" @click="opened = true; load()">存储管理</v-btn>
    </div>
    <v-alert v-if="info?.warning" class="mt-2" type="warning" variant="tonal" density="compact">
      {{ info.available ? '磁盘使用率达到预警阈值 ' + info.warningPercent + '%，请及时释放空间。' : '本地可上传空间不足，已暂停接收新的本地文件。' }}
    </v-alert>
  </v-card>
  <v-dialog v-model="opened" max-width="940" scrollable :persistent="busy">
    <v-card rounded="lg">
      <v-card-title>本地存储管理</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error">{{ error }}</v-alert>
        <v-alert v-if="notice" variant="tonal" class="mb-3">{{ notice }}</v-alert>
        <template v-if="info">
          <div class="text-break mb-3">新附件目录　{{ info.directory }}</div>
          <div class="d-flex flex-wrap ga-4 text-body-2">
            <span>磁盘剩余 {{ sizeLabel(info.free) }}</span><span>安全预留 {{ sizeLabel(info.reserve) }}</span>
            <span>待写入 {{ sizeLabel(info.committed) }}</span><b>可上传 {{ sizeLabel(info.available) }}</b>
            <span>预警阈值 {{ info.warningPercent }}%</span>
          </div>
          <v-divider class="my-4" />
          <h3 class="text-subtitle-1 font-weight-bold">超过 {{ info.staleDays }} 天未更新的本地分片任务</h3>
          <p v-if="!rows.length && !busy" class="py-4">暂无可清理任务</p>
          <v-table v-else density="compact">
            <thead><tr><th>选择</th><th>数据集 / 版本</th><th>文件名</th><th>账号 ID</th><th>已上传 / 总量</th><th>最近更新</th></tr></thead>
            <tbody><tr v-for="r in rows" :key="r.id">
              <td><input type="checkbox" :aria-label="'选择 ' + r.name" v-model="selected" :value="r.id" :disabled="busy" /></td>
              <td>LGM-{{ String(r.databaseId).padStart(4,'0') }} / {{ r.label }}</td>
              <td class="text-break">{{ r.name }}</td><td>{{ r.owner }}</td>
              <td>{{ sizeLabel(r.received) }} / {{ sizeLabel(r.size) }}</td>
              <td>{{ new Date(r.updatedAt).toLocaleString() }}</td>
            </tr></tbody>
          </v-table>
          <small v-if="info.count > rows.length">仅显示最早的 100 项，请清理后刷新。</small>
        </template>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn :disabled="busy" @click="opened = false">关闭</v-btn>
        <v-spacer />
        <v-btn :loading="busy" @click="load()">刷新容量</v-btn>
        <v-btn variant="flat" color="error" :disabled="busy || !info || !chosen.length" @click="clean">清理选中（{{ chosen.length }}）</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.meter { flex:1 1 120px; max-width:240px; }
input { width:17px; height:17px; cursor:pointer; }
</style>
