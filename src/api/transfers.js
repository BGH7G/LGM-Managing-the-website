import { authApi } from '@/utils/axios'

export const transferApi = '/databases/admin'

export function sizeLabel(bytes) {
  const index = Math.max(0, Math.min(4, Math.floor(Math.log2(bytes || 1) / 10)))
  return (bytes / 1024 ** index).toFixed(index ? 1 : 0) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][index]
}

async function digest(buffer) {
  const hash = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
}

// Recheck the entire saved prefix locally, without sending previously acknowledged bytes.
export async function sendParts(job, file, signal, update) {
  const url = transferApi + '/uploads/' + job.id
  const total = Math.ceil(file.size / job.chunkSize)
  for (let i = 0; i < total; i++) {
    signal.throwIfAborted()
    const start = i * job.chunkSize
    const end = Math.min(start + job.chunkSize, file.size)
    const saved = job.parts[i]
    update(saved ? '校验已上传分片' : '上传中', i, total, start)
    const buffer = await file.slice(start, end).arrayBuffer()
    const sha = await digest(buffer)
    if (saved) {
      if (sha !== saved) throw Error('选择的文件与已上传内容不一致，请重新选择原文件')
      continue
    }
    for (let attempt = 0; ; attempt++) {
      try {
        await authApi.put(url + '/parts/' + i, buffer, {
          signal, timeout: 300000,
          headers: { 'Content-Type': 'application/octet-stream', 'X-Part-Sha256': sha },
          onUploadProgress: e => update('上传中', i, total, start + e.loaded),
        })
        break
      } catch (error) {
        if (signal.aborted || attempt >= 2 || error.response?.status < 500) throw error
        update('网络异常，正在重试', i, total, start)
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
      }
    }
  }
  signal.throwIfAborted()
  update('正在合并', total, total, file.size)
  await authApi.post(url + '/complete')
}
