<script setup>
import { askConfirm } from '@/utils/confirmation'
import StoragePanel from './StoragePanel.vue'
import SampleManager from './SampleManager.vue'
import PublishWizard from './PublishWizard.vue'
import DatasetFields from './DatasetFields.vue'
import { sizeLabel } from '@/api/transfers'
const storagePanel = ref(null)
const sampleTarget = ref(null)
import { computed, onMounted, ref } from 'vue'
import { authApi } from '@/utils/axios'

const items = ref([])
const wizard = ref(null)
const days = ref([])
const sum = list => list.reduce((n, value) => n + value, 0)
const downloads = db => sum(db.versions.flatMap(v => v.files.map(f => f.downloads)))
const total = computed(() => sum(items.value.map(downloads)))
const week = computed(() => sum(days.value.map(d => d.count)))
const peak = computed(() => Math.max(1, ...days.value.map(d => d.count)))
const types = ['宏基因组', '转录组', '代谢组', '扩增子组', '多组学', '其他']
const groups = ['原始数据', '处理数据', '分析结果', '样本信息', '数据说明', '外部资源', '其他']
const search = ref('')
const category = ref(null)
const visible = computed(() => items.value.filter(db =>
  (!category.value || category.value === db.category) &&
  [db.title, db.code, db.species, db.tissue].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
))
const busy = ref(false)
const dialog = ref(false)
const error = ref('')
const message = ref('')
const form = ref({})
const base = '/databases'

async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (action) {
      await action()
      dialog.value = false
      message.value = '操作成功'
    }
    storagePanel.value?.refresh()
    items.value = (await authApi.get(base + '/admin')).data
    days.value = (await authApi.get(base + '/admin/download-stats')).data
  } catch (e) {
    error.value = e.response?.data?.msg || e.message || '请求失败，请刷新后重试'
  } finally {
    busy.value = false
  }
}
onMounted(() => run())

function edit(row) {
  error.value = ''
  form.value = { ...row, samples: row.declaredSamples }
  dialog.value = true
}

async function save() {
  const { versions, ...data } = form.value
  run(() => authApi.put(base + '/' + data.id, data))
}

async function withdraw(version, db) {
  if (await askConfirm('撤回版本', db.title + ' · 版本 ' + version.label, '官网将停止展示此版本并关闭相关文件下载。', '确认撤回', 'primary')) {
    run(() => authApi.patch(base + '/versions/' + version.id, { publish: false }))
  }
}
async function remove(row, version = false) {
  const target = version ? version.title + ' · 版本 ' + row.label : row.title + ' · ' + row.code
  if (await askConfirm(version ? '删除版本' : '删除数据集', target, version ? '该版本的样本、附件及下载统计将永久删除，无法恢复。' : '全部版本、样本、附件及下载统计将永久删除，无法恢复。', '永久删除')) {
    run(() => authApi.delete(base + (version ? '/versions/' : '/') + row.id))
  }
}
</script>

<template>
  <v-container>
    <div class="d-flex align-center flex-wrap ga-3 mb-3">
      <h2>数据库管理</h2>
      <v-spacer />
      <v-btn variant="text" :loading="busy" @click="run()">刷新</v-btn>
      <v-btn color="primary" prepend-icon="mdi-plus" :disabled="busy" @click="wizard = {}">新建数据集</v-btn>
    </div>
    <StoragePanel ref="storagePanel" @changed="run()" />
    <v-card v-if="days.length" variant="outlined" class="mb-5 pa-4">
      <v-row align="center">
        <v-col cols="6" md="2">
          <div class="text-body-2">附件累计下载</div>
          <strong class="text-h5">{{ total.toLocaleString() }}</strong>
        </v-col>
        <v-col cols="6" md="2">
          <div class="text-body-2">近 7 天下载</div>
          <strong class="text-h5">{{ week.toLocaleString() }}</strong>
        </v-col>
        <v-col cols="12" md="8" class="d-flex align-end justify-space-between ga-1">
          <div v-for="day in days" :key="day.day" class="text-center flex-grow-1 text-caption">
            {{ day.count }}
            <div class="bg-primary rounded mx-auto" :style="{height: 2 + 36 * day.count / peak + 'px', width:'60%'}" />
            {{ day.day.slice(5) }}
          </div>
        </v-col>
      </v-row>
    </v-card>
    <v-alert v-if="error && !dialog" type="error" class="mb-4">{{ error }}</v-alert>
    <v-card v-else-if="!busy && !items.length" class="pa-10 text-center" variant="outlined">
      暂无数据集
    </v-card>
    <div class="d-flex flex-wrap ga-3 mb-4">
      <v-text-field v-model="search" label="名称、编号、物种或部位" density="compact" hide-details />
      <v-select v-model="category" :items="[...new Set([...types, ...items.map(d => d.category)])]"
        label="组学分类" density="compact" clearable hide-details />
    </div>
    <p v-if="items.length && !visible.length">没有符合条件的数据集</p>
    <v-card v-for="db in visible" :key="db.id" class="mb-5 pa-5" rounded="lg">
      <div class="d-flex align-center flex-wrap ga-2">
        <v-chip size="small" color="primary">{{ db.category }}</v-chip>
        <h3 class="text-break">{{ db.title }}</h3>
        <span class="text-caption">{{ db.code }}</span>
        <v-chip size="small">{{ db.versions.length }} 个版本 · {{ downloads(db) }} 次下载</v-chip>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="edit(db)">编辑</v-btn>
        <v-btn color="error" variant="text" :disabled="busy" @click="remove(db)">删除</v-btn>
        <v-btn color="primary" variant="tonal" :disabled="busy" @click="wizard = { db }">新增版本</v-btn>
      </div>
      <v-table v-if="db.versions.length" class="mt-3">
        <thead class="text-no-wrap"><tr><th>版本</th><th>记录数</th><th>文件</th><th>发布状态</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="v in db.versions" :key="v.id">
            <td>{{ v.label }}</td>
            <td>{{ v.records ?? '—' }}</td>
            <td>
              <div v-for="file in v.files" :key="file.id" class="text-break">
                {{ file.category }} · <a v-if="v.publishedAt" :href="'/api/v1/databases/files/' + file.id">{{ file.name }}</a>
                <span v-else>{{ file.name }}</span>
                <div class="text-caption text-medium-emphasis">
                  {{ file.storage === 's3' ? 'S3' : '本地' }} · {{ sizeLabel(file.size) }} · {{ file.downloads }} 次下载
                  <span v-if="file.lastDownload"> · 最近 {{ new Date(file.lastDownload).toLocaleString() }}</span>
                </div>
              </div>
              <div v-for="(link, i) in v.links" :key="i">
                {{ link.category }} · <a :href="link.url" target="_blank" rel="noopener noreferrer">{{ link.name }} ↗</a>
              </div>
              <span v-if="!v.files.length && !v.links.length && !v.sampleCount">待上传</span>
            </td>
            <td>
              <v-chip size="small" :color="v.publishedAt ? 'success' : 'grey'">{{ v.publishedAt ? '已发布' : '草稿' }}</v-chip>
              <div v-if="v.publishedAt" class="text-caption">{{ new Date(v.publishedAt).toLocaleDateString() }}</div>
            </td>
            <td class="text-no-wrap">
              <template v-if="v.publishedAt">
                <v-btn variant="text" :disabled="busy" @click="sampleTarget = { db, version: v }">查看样本（{{ v.sampleCount }}）</v-btn>
                <v-btn variant="text" :disabled="busy" @click="withdraw(v, db)">撤回</v-btn>
              </template>
              <v-btn v-else variant="tonal" color="primary" :disabled="busy" @click="wizard = { db, version: v }">
                {{ v.pendingUploads ? '继续上传（' + v.pendingUploads + '）' : '继续草稿' }}
              </v-btn>
              <v-btn color="error" variant="text" :disabled="busy" @click="remove(v, db)">删除</v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
      <p v-else class="mt-3 text-caption">暂无版本</p>
    </v-card>

    <PublishWizard v-if="wizard" v-bind="wizard" :groups="groups"
      @close="wizard = null; message = $event; run()" />
    <SampleManager v-if="sampleTarget" v-bind="sampleTarget" @close="sampleTarget = null" />
    <v-dialog v-model="dialog" max-width="780" :persistent="busy">
      <v-card>
        <form @submit.prevent="save">
          <v-card-title>编辑数据集 · 保存后立即生效</v-card-title>
          <v-card-text>
            <v-alert v-if="error" type="error" class="mb-4">{{ error }}</v-alert>
            <DatasetFields v-model="form" />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn :disabled="busy" @click="dialog = false">取消</v-btn>
            <v-btn type="submit" color="primary" variant="flat" :loading="busy">保存</v-btn>
          </v-card-actions>
        </form>
      </v-card>
    </v-dialog>
    <v-snackbar :model-value="!!message" @update:model-value="message = ''">{{ message }}</v-snackbar>
  </v-container>
</template>
