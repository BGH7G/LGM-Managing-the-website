<script setup>
import { askConfirm } from '@/utils/confirmation'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { authApi } from '@/utils/axios'
import { sendParts, sizeLabel, transferApi } from '@/api/transfers'

const props = defineProps({ version: Object, groups: Array, refresh: Function })
const emit = defineEmits(['busy', 'blocked'])
const endpoint = transferApi + '/versions/' + props.version.id
const policy = ref(null)
const jobs = computed(() => policy.value?.jobs || [])
const queue = ref([])
const storage = ref('local')
const capacity = ref(null)
const required = computed(() => queue.value.reduce((bytes, item) =>
  bytes + (item.storage === 'local' && !item.resume ? item.file.size : 0), 0))
async function checkDisk() {
  capacity.value = (await authApi.get(transferApi + '/storage')).data
}
const busy = ref(false)
const progress = ref(0)
const status = ref('')
const error = ref('')
const paused = ref(false)
const controller = ref(null)
const picker = ref(0)
watch(busy, value => emit('busy', value))
watch(() => queue.value.length, n => emit('blocked', n > 0))

async function load() {
  policy.value = (await authApi.get(endpoint + '/uploads')).data
  await checkDisk().catch(() => { capacity.value = null })
}
async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  paused.value = false
  try {
    await action()
  } catch (e) {
    if (controller.value?.signal.aborted) paused.value = true
    else error.value = e.response?.data?.msg || e.message
  } finally {
    controller.value = null
    status.value = ''
    try {
      await load()
      await props.refresh()
    } catch { error.value = '刷新失败，请重新打开草稿核对上传状态' }
    busy.value = false
  }
}
onMounted(() => load().catch(() => { error.value = '无法读取上传策略，请重新打开草稿' }))
onBeforeUnmount(() => controller.value?.abort())

function add(files, target) {
  picker.value++
  error.value = ''
  for (const file of files || []) {
    const name = file.name
    const ext = name.split('.').pop().toLowerCase()
    const job = target || jobs.value.find(j => j.name === name)
    if (job && (job.name !== name || job.size !== file.size)) {
      error.value = '请选择原始文件，名称和大小须一致'
    } else if (!name.includes('.') || !policy.value.extensions.includes(ext) || name.length > 200) {
      error.value = name + ' 文件格式不支持或名称过长'
    } else if (!file.size || file.size > policy.value.maxSize) {
      error.value = name + ' 为空或超过 512 GiB'
    } else if ([...props.version.files, ...queue.value].some(f => f.name.toLowerCase() === name.toLowerCase())) {
      error.value = name + ' 已在附件或队列中'
    } else {
      const destination = job?.storage || storage.value
      const direct = !job && destination === 'local' && file.size <= policy.value.directLimit && policy.value.direct.includes(ext)
      queue.value.push({ name, file, direct, storage: destination, category: job?.category || '原始数据', resume: !!job })
    }
  }
}

async function upload(item) {
  const { file, category, name, storage } = item
  progress.value = 0
  status.value = '上传中 · ' + name
  if (item.direct) {
    const form = new FormData()
    form.append('files', file)
    form.append('category', category)
    await authApi.post(endpoint + '/files', form, {
      onUploadProgress: e => { progress.value = (e.progress || 0) * 100 }
    })
    return
  }
  if (!crypto.subtle) throw Error('请使用 HTTPS 或 localhost 进行分片校验')
  await load()
  let job = jobs.value.find(j => j.name === name)
  if (job && job.size !== file.size) throw Error('文件大小与原任务不符')
  if (job) job = (await authApi.post(transferApi + '/uploads/' + job.id + '/resume')).data
  else if (item.resume) throw Error('续传任务已结束，请移出队列并重新选择文件')
  else job = (await authApi.post(endpoint + '/uploads', { name, size: file.size, category, storage })).data
  item.resume = true
  controller.value = new AbortController()
  await sendParts(job, file, controller.value.signal, (step, i, total, bytes) => {
    status.value = step + ' · ' + name + ' · ' + Math.min(i + 1, total) + ' / ' + total
    progress.value = bytes / file.size * 100
  })
  controller.value = null
}

function start() {
  run(async () => {
    if (required.value) {
      await checkDisk()
      if (required.value > capacity.value.available) throw Error('本地空间不足，请减少队列文件或更换存储位置')
    }
    while (queue.value.length) {
      await upload(queue.value[0])
      queue.value.shift()
    }
  })
}
async function cancel(job) {
  if (!await askConfirm('取消上传任务', job.name, '已上传的分片将被清除，下次需要重新上传。', '清除任务')) return
  run(async () => {
    await authApi.delete(transferApi + '/uploads/' + job.id)
    queue.value = queue.value.filter(item => item.name !== job.name)
  })
}
function changeCategory(item, category) {
  run(() => authApi.patch(endpoint + '/files/' + item.id, { category }))
}
async function removeFile(item) {
  if (await askConfirm('删除附件', item.name, '该文件和对应的下载统计将永久删除，无法恢复。')) {
    run(() => authApi.delete(endpoint + '/files/' + item.id))
  }
}
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-3">{{ error }}</v-alert>
    <v-alert v-if="paused" type="info" class="mb-3">已暂停。可继续上传，或保存退出后重新选择原文件。</v-alert>
    <div v-for="job in jobs" :key="job.id" class="d-flex align-center flex-wrap ga-3 py-2 border-b mb-2">
      <div class="text-break">{{ job.name }} · 已确认 {{ sizeLabel(Math.min(job.size, job.parts.length * job.chunkSize)) }} / {{ sizeLabel(job.size) }}</div>
      <v-spacer />
      <label v-if="!queue.some(q => q.name === job.name)" class="text-primary cursor-pointer">选择原文件续传
        <input type="file" hidden :disabled="busy" @change="add($event.target.files, job); $event.target.value = ''" />
      </label>
      <v-btn :disabled="busy" color="error" variant="text" @click="cancel(job)">取消任务</v-btn>
    </div>
    <template v-if="policy">
      <div v-if="capacity" class="mb-3 text-body-2">
        本地可上传 <b>{{ sizeLabel(capacity.available) }}</b> · 队列新增 {{ sizeLabel(required) }}
        <span v-if="required > capacity.available" class="text-error">　空间不足</span>
        <span v-else-if="capacity.warning" class="text-warning">　磁盘容量预警</span>
      </div>
      <p v-else class="mb-3 text-warning">无法读取本地容量，请检查存储配置。</p>
      <p class="text-body-2 mb-3">本地常规文件 ≤ 100 MiB 直接上传。大文件、特殊格式及 S3 自动分片，可暂停续传。单文件上限 512 GiB。</p>
      <div class="d-flex flex-wrap ga-3">
        <v-select variant="outlined" density="compact" hide-details v-if="policy.s3" v-model="storage" label="新增文件存储位置" :disabled="busy"
          :items="[{title:'本地磁盘',value:'local'}, {title:'S3 对象存储',value:'s3'}]" />
        <v-file-input variant="outlined" density="compact" hide-details :key="picker" :disabled="busy" multiple label="选择文件加入队列" :accept="policy.extensions.map(x => '.' + x).join(',')" @update:model-value="add($event)" />
      </div>
      <details class="text-body-2 mt-2 mb-4"><summary class="cursor-pointer text-primary">可上传格式</summary>{{ policy.extensions.join(' · ') }}</details>
    </template>
    <div v-for="(item,i) in queue" :key="item.name" class="d-flex align-center flex-wrap ga-3 py-2 border-b mb-2">
      <div class="text-break flex-grow-1" style="flex-basis:45%">{{ item.name }} · {{ sizeLabel(item.file.size) }}
        <div class="text-caption">{{ item.storage === 's3' ? 'S3' : '本地' }} · {{ item.direct ? '普通上传' : item.resume ? '断点续传' : '分片上传' }}</div>
      </div>
      <v-select v-model="item.category" :items="groups" :disabled="busy || item.resume" label="分类" density="compact" hide-details />
      <v-btn :disabled="busy" variant="text" @click="queue.splice(i,1)">移出队列</v-btn>
    </div>
    <div v-if="status" class="mb-3 text-break">{{ status }} · {{ progress.toFixed(1) }}%
      <v-progress-linear :model-value="progress" color="primary" />
    </div>
    <v-btn v-if="controller && !status.startsWith('正在合并')" @click="controller.abort()">暂停</v-btn>
    <v-btn v-if="queue.length" color="primary" :disabled="busy" @click="start">{{ queue[0].resume ? '继续上传' : '开始上传' }}（{{ queue.length }}）</v-btn>
    <h4 class="mt-5">已保存附件（{{ version.files.length }}）</h4>
    <div v-for="item in version.files" :key="item.id" class="d-flex align-center flex-wrap ga-2 py-1">
      <span class="text-break">{{ item.name }} · {{ sizeLabel(item.size) }} · {{ item.storage === 's3' ? 'S3' : '本地' }}</span>
      <v-spacer />
      <v-select :model-value="item.category" :items="groups" :disabled="busy" style="max-width:180px"
        density="compact" label="分类" hide-details @update:model-value="changeCategory(item,$event)" />
      <v-btn variant="text" color="error" :disabled="busy" @click="removeFile(item)">删除</v-btn>
    </div>
  </div>
</template>
