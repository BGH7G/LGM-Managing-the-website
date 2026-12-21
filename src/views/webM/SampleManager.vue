<script setup>
import { askConfirm } from '@/utils/confirmation'
import { ref, onMounted, watch } from 'vue'
import { VDialog } from 'vuetify/components'
import { authApi } from '@/utils/axios'

const props = defineProps({ db: Object, version: Object, inline: Boolean })
const emit = defineEmits(['close', 'saved', 'blocked', 'busy'])
const path = '/databases/admin/versions/' + props.version.id + '/samples'
const file = ref(null)
const preview = ref(null)
const saved = ref(null)
const page = ref(1)
const busy = ref(false)
const error = ref('')
const query = ref('')
watch(busy, value => emit('busy', value))
watch(file, value => emit('blocked', Array.isArray(value) ? !!value.length : !!value))

async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (e) {
    error.value = e.response?.data?.msg || '操作失败，请检查网络或文件后重试'
  } finally {
    busy.value = false
  }
}
function load(n = 1) {
  run(async () => {
    saved.value = (await authApi.get(path, { params: { page: n, q: query.value } })).data
    page.value = n
  })
}
onMounted(() => load())

function download(template) {
  run(async () => {
    const url = template ? '/databases/admin/samples/template' : path + '?format=xlsx'
    const res = await authApi.get(url, { responseType: 'blob' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(res.data)
    a.download = template ? '样本导入模板.xlsx' : props.db.code + '-' + props.version.label + '-样本.xlsx'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  })
}

async function submit(mode) {
  const selected = Array.isArray(file.value) ? file.value[0] : file.value
  if (!selected) return
  if (mode === 'replace' && !await askConfirm('确认导入样本', props.db.title + ' · 版本 ' + props.version.label, props.version.sampleCount ? '原有 ' + props.version.sampleCount + ' 条样本将被替换为 ' + preview.value.total + ' 条，附件不变。' : '将向该版本导入 ' + preview.value.total + ' 条样本。', props.version.sampleCount ? '替换清单' : '确认导入', props.version.sampleCount ? 'error' : 'primary')) return
  run(async () => {
    const body = new FormData()
    body.append('file', selected)
    body.append('mode', mode)
    if (preview.value) body.append('revision', preview.value.revision)
    const result = (await authApi.post(path, body)).data
    if (mode === 'preview') preview.value = result
    else {
      file.value = preview.value = null
      query.value = ''
      emit('saved', result.total)
      saved.value = (await authApi.get(path)).data
      page.value = 1
    }
  })
}
</script>

<template>
  <component :is="inline ? 'div' : VDialog" :model-value="true" :persistent="busy" max-width="1040" @update:model-value="emit('close')">
    <v-card :flat="inline">
      <v-card-title v-if="!inline" class="text-wrap">样本管理 · {{ db.title }} · 版本 {{ version.label }}</v-card-title>
      <v-card-text :class="{ 'pa-0': inline }">
        <div class="d-flex flex-wrap align-center ga-2 mb-3">
          <v-chip size="small">{{ version.publishedAt ? '已发布' : '草稿' }} · {{ version.sampleCount }} 份样本</v-chip>
          <v-spacer />
          <v-btn variant="text" :disabled="busy" @click="download(true)">下载 Excel 模板</v-btn>
          <v-btn v-if="version.sampleCount" variant="text" :disabled="busy" @click="download(false)">导出原清单</v-btn>
        </div>
        <p v-if="!version.publishedAt" class="text-body-2 mb-3">首行填写列名，样本编号必填且唯一。支持 Excel 首张工作表、UTF-8 CSV，最多 5 MB、1 万行、40 列。自定义列会一并公开，请移除敏感字段。</p>
        <div v-if="!version.publishedAt" class="d-flex flex-wrap ga-2 align-center">
          <v-file-input variant="outlined" v-model="file" accept=".xls,.xlsx,.csv" label="选择样本表" hide-details density="compact"
            :disabled="busy" @update:model-value="preview = null; error = ''" />
          <v-btn color="primary" variant="tonal" :disabled="busy || !file" @click="submit('preview')">校验并预览</v-btn>
        </div>
        <v-progress-linear v-if="busy" indeterminate color="primary" class="my-3" />
        <v-alert v-if="error" type="error" class="my-3">{{ error }}</v-alert>
        <v-alert v-if="preview" type="warning" variant="tonal" class="my-4">
          共 {{ preview.total }} 份样本，以下预览前 5 行。确认后替换本版本清单，原始下载附件保持不变。
        </v-alert>
        <div v-else class="d-flex align-center ga-2 my-4">
          <v-text-field variant="outlined" v-model="query" label="搜索现有样本" density="compact" hide-details @keyup.enter="load()" />
          <v-btn variant="tonal" :disabled="busy" @click="load()">查询</v-btn>
        </div>
        <v-table v-if="preview || saved" density="compact" class="text-no-wrap">
          <thead><tr><th v-for="col in (preview || saved).columns" :key="col">{{ col }}</th></tr></thead>
          <tbody>
            <tr v-for="row in (preview || saved).rows" :key="row[0]">
              <td v-for="(value, i) in row" :key="i">{{ value || '—' }}</td>
            </tr>
          </tbody>
        </v-table>
        <p v-if="!preview && saved && !saved.total" class="pa-6 text-center">暂无匹配的样本</p>
        <v-pagination v-if="!preview && saved?.total > 10" :model-value="page" :length="Math.ceil(saved.total / 10)"
          :disabled="busy" @update:model-value="load" />
      </v-card-text>
      <v-card-actions v-if="preview || !inline">
        <v-btn v-if="!inline" :disabled="busy" @click="emit('close')">关闭</v-btn>
        <v-spacer />
        <v-btn v-if="preview" :disabled="busy" @click="preview = null; file = null">取消导入</v-btn>
        <v-btn v-if="preview" color="primary" variant="flat" :loading="busy" @click="submit('replace')">确认导入</v-btn>
      </v-card-actions>
    </v-card>
  </component>
</template>
