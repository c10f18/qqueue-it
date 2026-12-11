import { ref } from 'vue'

// 짧게 떴다 사라지는 안내(예: "클립보드에 복사되었습니다"). 오류 알림과 따로 둔다.
export const notice = ref<string | null>(null)
let timer = 0

export function showNotice(message: string, ms = 1600) {
  clearTimeout(timer)
  notice.value = message
  timer = window.setTimeout(() => (notice.value = null), ms)
}

/** 글을 클립보드에 넣고 안내를 띄운다. 실패하면 false. */
export async function copyText(text: string, message = '클립보드에 복사되었습니다'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    showNotice('클립보드에 복사하지 못했습니다')
    return false
  }
  showNotice(message)
  return true
}
