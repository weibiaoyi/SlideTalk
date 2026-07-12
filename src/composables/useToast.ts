import { ref } from 'vue'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

export interface ToastItem {
  id: number
  type: ToastType
  message: string
  duration: number
}

const toasts = ref<ToastItem[]>([])
let seed = 0

export function useToast() {
  function show(message: string, type: ToastType = 'info', duration = 2500) {
    const id = ++seed
    toasts.value.push({ id, type, message, duration })
    if (duration > 0) {
      setTimeout(() => dismiss(id), duration)
    }
    return id
  }
  function success(msg: string) { return show(msg, 'success') }
  function error(msg: string) { return show(msg, 'error', 3500) }
  function warning(msg: string) { return show(msg, 'warning') }
  function info(msg: string) { return show(msg, 'info') }
  function dismiss(id: number) {
    const idx = toasts.value.findIndex((t) => t.id === id)
    if (idx >= 0) toasts.value.splice(idx, 1)
  }

  return { toasts, show, success, error, warning, info, dismiss }
}
