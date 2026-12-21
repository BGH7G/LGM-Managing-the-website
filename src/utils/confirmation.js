import { shallowRef } from 'vue'

export const pendingConfirmation = shallowRef(null)

export function askConfirm(title, target, message, action = '确认删除', tone = 'error') {
  if (pendingConfirmation.value) return Promise.resolve(false)
  return new Promise(resolve => {
    pendingConfirmation.value = { title, target, message, action, tone, resolve }
  })
}

export function settleConfirmation(accepted = false) {
  const request = pendingConfirmation.value
  pendingConfirmation.value = null
  request?.resolve(accepted)
}
