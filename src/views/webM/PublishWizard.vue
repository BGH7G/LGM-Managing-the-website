<script setup>
import { askConfirm } from '@/utils/confirmation'
import { computed, onMounted, ref } from 'vue'
import { authApi } from '@/utils/axios'
import { sizeLabel, transferApi } from '@/api/transfers'
import DatasetFields from './DatasetFields.vue'
import SampleManager from './SampleManager.vue'
import TransferManager from './TransferManager.vue'

const props = defineProps({ db: Object, version: Object, groups: Array })
const emit = defineEmits(['close'])
const steps = ['基本信息', '样本信息', '数据文件', '版本信息', '预览与发布']
const step = ref(1)
const busy = ref(false)
const working = ref(false)
const blocked = ref(false)
const locked = computed(() => busy.value || working.value)
const error = ref('')
const notice = ref('')
const preview = ref(null)
const ready = ref(!props.version)
const dataset = ref({ category: '其他' })
if (props.db) {
  const { versions, ...fields } = props.db
  dataset.value = { ...fields, samples: fields.declaredSamples }
}
let next = 1
while (props.db?.versions.some(v => v.label === next + '.0')) next++
const form = ref({ label: next + '.0', links: [], records: null, notes: '' })
const code = computed(() => 'LGM-' + String(preview.value?.databaseId).padStart(4, '0'))
const url = id => transferApi + '/versions/' + id

async function run(action) {
  if (locked.value) return
  busy.value = true
  error.value = notice.value = ''
  try {
    await action()
  } catch (e) {
    error.value = e.response?.data?.msg || e.message || '操作失败，请重试'
  } finally {
    busy.value = false
  }
}

async function refresh() {
  const current = (await authApi.get(url(preview.value.id) + '/preview')).data
  if (current.revision !== preview.value.revision) throw Error('其他操作已更新草稿')
  preview.value = current
}
onMounted(() => {
  if (!props.version) return
  run(async () => {
    const p = (await authApi.get(url(props.version.id) + '/preview')).data
    preview.value = p
    dataset.value = { ...p.dataset }
    form.value = { label: p.label, records: p.records, notes: p.notes || '', links: p.links.map(l => ({ ...l })) }
    step.value = p.pending ? 3 : p.step
    ready.value = true
  })
})
async function save(target, exit = false) {
  if (blocked.value && target !== step.value && !exit) {
    error.value = step.value === 2 ? '请先确认导入或清除已选样本表' : '请先上传或移出队列中的文件'
    return
  }
  if (exit && blocked.value && !await askConfirm('保存草稿并退出', dataset.value.title, '已确认的分片会保留，未完成的本地文件需要重新选择。', '保存并退出', 'primary')) return
  run(async () => {
    if (!dataset.value.title?.trim()) throw Error('请填写数据集名称')
    if (!form.value.label?.trim()) throw Error('请填写版本号')
    const p = preview.value
    const result = await authApi.post(transferApi + '/drafts', {
      ...form.value, step: target, dataset: dataset.value,
      id: p?.id, databaseId: props.db?.id, revision: p?.revision
    })
    preview.value = result.data
    if (exit) return emit('close', '草稿已保存，可从版本列表继续')
    step.value = target
    notice.value = '已保存至草稿 · ' + code.value
  })
}
async function close() {
  if (!ready.value || await askConfirm('关闭发布向导', dataset.value.title || '未命名数据集', '已保存的草稿、样本和附件会保留，未保存的修改将丢失。', '放弃修改')) emit('close', '')
}
async function publish() {
  if (!await askConfirm('发布数据集', preview.value.dataset.title + ' · 版本 ' + preview.value.label, '全部样本字段、附件和外部链接将在官网公开。', '立即发布', 'primary')) return
  run(async () => {
    const p = preview.value
    await authApi.post(url(p.id) + '/publish', { token: p.token })
    emit('close', '已发布至官网 · ' + code.value)
  })
}
</script>

<template>
  <v-dialog :model-value="true" persistent max-width="950" scrollable>
    <v-card rounded="lg" class="publisher">
      <header class="wizard-heading">
        <h2>数据集发布向导</h2>
        <span v-if="preview">{{ code }} · 草稿</span>
        <small v-else>仅名称必填</small>
        <v-spacer />
        <v-btn variant="text" size="small" :disabled="locked" @click="close">关闭</v-btn>
      </header>
      <nav class="steps" aria-label="发布步骤">
        <button v-for="(label,i) in steps" :key="label" :disabled="locked || !ready || i+1 >= step"
          :class="{ done: i+1 < step }" :aria-current="step === i+1 ? 'step' : undefined" @click="save(i+1)">
          <span>{{ i+1 }}</span>{{ label }}
        </button>
      </nav>
      <v-card-text class="wizard-body" :key="step">
        <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ error }}</v-alert>
        <v-progress-linear v-if="busy" indeterminate color="primary" />
        <template v-if="ready">
          <template v-if="step === 1">
            <DatasetFields v-model="dataset" />
          </template>
          <template v-else-if="step === 2">
            <h3 class="mb-2">样本清单 <small class="text-medium-emphasis font-weight-regular">选填，可跳过</small></h3>
            <SampleManager inline :db="{ code, title: dataset.title }" :version="preview"
              @busy="working = $event" @blocked="blocked = $event"
              @saved="preview.sampleCount = $event; notice = '样本清单已保存'" />
          </template>
          <template v-else-if="step === 3">
            <h3 class="mb-2">上传附件</h3>
            <TransferManager :version="preview" :groups="groups" :refresh="refresh" @busy="working = $event" @blocked="blocked = $event" />
            <v-divider class="my-4" />
            <div class="d-flex align-center justify-space-between">
              <strong>外部链接</strong>
              <v-btn variant="tonal" :disabled="form.links.length >= 12"
                @click="form.links.push({name:'', url:'', category:'外部资源'})">添加链接</v-btn>
            </div>
            <div v-for="(link, i) in form.links" :key="i" class="mt-4">
              <div class="d-flex flex-wrap ga-2">
                <v-text-field variant="outlined" v-model="link.name" label="资源名称" required maxlength="150" density="compact" />
                <v-select variant="outlined" v-model="link.category" :items="groups" label="分类" density="compact" />
                <v-btn color="error" variant="text" @click="form.links.splice(i, 1)">移除</v-btn>
              </div>
              <v-text-field variant="outlined" v-model="link.url" required type="url" label="HTTPS 地址" maxlength="1500" density="compact" />
            </div>

          </template>
          <template v-else-if="step === 4">
            <div class="version">
              <v-text-field v-model="form.label" variant="outlined" density="compact" label="版本号（同一数据集内唯一）" maxlength="64" hide-details />
              <v-text-field v-model="form.records" variant="outlined" density="compact" type="number" min="0" max="4294967295" label="记录数（选填，独立于样本数）" hide-details />
              <v-textarea v-model="form.notes" variant="outlined" density="compact" label="本次更新说明" maxlength="4000" rows="3" hide-details />
            </div>
          </template>
          <div v-else class="review text-break">
            <v-alert v-for="issue in preview.errors" :key="issue" type="warning" class="mb-3">{{ issue }}</v-alert>
            <v-alert v-if="!preview.errors.length" type="success" variant="tonal">检查通过。请确认以下内容及样本扩展字段均可公开。</v-alert>
            <h2>{{ preview.dataset.title }}</h2>
            <p>{{ preview.dataset.category }} · 版本 {{ preview.label }} · {{ preview.sampleCount || preview.dataset.samples || 0 }} 份样本 · {{ preview.files.length }} 个附件 · {{ preview.links.length }} 条外链</p>
            <p v-if="preview.records != null">记录数 {{ preview.records }}</p>
            <p>{{ [preview.dataset.species, preview.dataset.tissue, preview.dataset.platform, preview.dataset.source].filter(Boolean).join(' · ') }}</p>
            <p>{{ preview.dataset.description }}</p>
            <p v-if="preview.dataset.projectUrl">项目地址 · {{ preview.dataset.projectUrl }}</p>
            <p v-if="preview.dataset.paperUrl">关联论文 · {{ preview.dataset.paperUrl }}</p>
            <p v-if="preview.dataset.citation">引用 · {{ preview.dataset.citation }}</p>
            <p v-if="preview.notes">更新说明 · {{ preview.notes }}</p>
            <template v-if="preview.samples">
              <h3>样本清单 · 共 {{ preview.sampleCount }} 份，最多展示前 5 行</h3>
              <v-table density="compact" class="text-no-wrap">
                <thead><tr><th v-for="col in preview.samples.columns" :key="col">{{ col }}</th></tr></thead>
                <tbody><tr v-for="row in preview.samples.rows" :key="row[0]"><td v-for="(cell,i) in row" :key="i">{{ cell || '—' }}</td></tr></tbody>
              </v-table>
            </template>
            <h3 v-if="preview.files.length || preview.links.length">公开资源</h3>
            <v-table v-if="preview.files.length" density="compact">
              <thead><tr><th>附件名称</th><th>分类</th><th>大小</th><th>存储位置</th></tr></thead>
              <tbody><tr v-for="f in preview.files" :key="f.id">
                <td>{{ f.name }}</td><td>{{ f.category }}</td><td class="text-no-wrap">{{ sizeLabel(f.size) }}</td>
                <td>{{ f.storage === 's3' ? 'S3' : '本地磁盘' }}</td>
              </tr></tbody>
            </v-table>
            <p v-for="l in preview.links" :key="l.url">{{ l.category }} · {{ l.name }} · {{ l.url }}</p>
          </div>
        </template>
      </v-card-text>
      <v-card-actions class="wizard-actions">
        <template v-if="ready">
          <span class="save-note" role="status">{{ notice || '进入下一步自动保存，发布前官网不可见' }}</span>
          <v-spacer />
          <v-btn variant="outlined" :disabled="locked" @click="save(step,true)">保存草稿并退出</v-btn>
          <v-btn v-if="step > 1" :disabled="locked" @click="save(step-1)">上一步</v-btn>
          <v-btn v-if="step < 5" variant="flat" color="primary" :disabled="locked" @click="save(step+1)">{{ step === 4 ? '校验并预览' : '下一步' }}</v-btn>
          <template v-else>
            <v-btn :disabled="locked" @click="save(5)">重新校验</v-btn>
            <v-btn variant="flat" color="primary" :disabled="locked || !!preview.errors.length" @click="publish">确认发布</v-btn>
          </template>
        </template>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.publisher { --line: rgba(var(--v-theme-on-surface),.13); --accent: rgb(var(--v-theme-primary)); }
.wizard-heading,.steps,.wizard-actions { flex:none; display:flex; align-items:center; }
.wizard-heading { padding:15px 18px 14px 24px; gap:12px; }
.wizard-heading h2 { font-size:20px; line-height:1.4; }
.wizard-heading span,.wizard-heading small,.save-note { font-size:13px; color:rgba(var(--v-theme-on-surface),.74); }
.wizard-heading span { color:var(--accent); }
.steps { padding:0 24px; background:rgba(var(--v-theme-primary),.04); border-block:1px solid var(--line); }
.steps button { flex:1; display:flex; align-items:center; justify-content:center; gap:8px; padding:12px 0; position:relative; color:rgba(var(--v-theme-on-surface),.73); font-size:14px; }
.steps button span { border:1px solid currentColor; border-radius:50%; line-height:21px; width:23px; font-size:13px; }
.steps .done,.steps [aria-current] { color:var(--accent); }
.steps .done:hover { background:rgba(var(--v-theme-primary),.07); }
.steps [aria-current] { font-weight:700; box-shadow:inset 0 -3px var(--accent); }
.steps [aria-current] span { background:var(--accent); color:rgb(var(--v-theme-on-primary)); border-color:var(--accent); }
.publisher .wizard-body { padding:14px 24px 14px !important; font-size:14px; line-height:1.55; }
.publisher .wizard-actions { padding:12px 24px; border-top:1px solid var(--line); flex-wrap:wrap; gap:10px; }
.publisher :deep(.v-btn) { border-radius:6px !important; letter-spacing:normal; }
.publisher .wizard-actions :deep(.v-btn) { padding-inline:16px; height:36px; }
.publisher .wizard-actions :deep(.v-btn--outlined) { border-color:rgba(var(--v-theme-on-surface),.3); }
.publisher :deep(.v-table) { border:1px solid var(--line); border-radius:6px; }
.publisher :deep(.v-table th) { background:rgba(var(--v-theme-primary),.06); font-weight:600; }
.publisher :deep(.v-table tbody tr:nth-child(even)) { background:rgba(var(--v-theme-on-surface),.025); }
.publisher :deep(.v-alert) { font-size:14px; padding:10px 14px; }
.version { display:grid; grid-template-columns:1fr 1fr; gap:18px; padding-top:8px; }
.version > :last-child { grid-column:1/-1; }
.review p { margin:6px 0; white-space:pre-wrap; }
.review p:empty { display:none; }
.review h2,.review h3 { margin:16px 0 8px; }
@media(max-width:700px) {
  .steps { padding:0 4px; }
  .steps button { flex-direction:column; gap:4px; font-size:12px; padding:8px 0; }
  .wizard-heading { padding:10px 12px; gap:6px; }
  .wizard-heading h2 { font-size:16px; }
  .wizard-heading span { font-size:11px; }
  .wizard-heading small,.save-note { display:none; }
  .publisher .wizard-body { padding:12px !important; }
  .publisher .wizard-actions { padding:10px; gap:6px; }
  .publisher .wizard-actions :deep(.v-btn) { padding-inline:7px; font-size:13px; min-width:0; }
  .version { grid-template-columns:1fr; }
}
</style>
