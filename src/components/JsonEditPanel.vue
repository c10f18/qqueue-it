<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { copyText, showNotice } from '../composables/notice'
import { BOARD_JSON_RULES, checkBoardJson, exportBoard, type BoardData, type BoardJsonCheck } from '../domain'
import { useBoardStore } from '../stores/board'

// 설정의 </> 탭: 지금 보드를 JSON으로 복사하고, 고친 JSON을 붙여넣어 한 번에 적용한다.
// 적용 한 번이 되돌리기 한 단계다. 적용하면 입력창을 비워서, 다음엔 바뀐 보드를 다시 복사해 이어서 고치게 한다.
const props = defineProps<{ data: BoardData }>()
const store = useBoardStore()

const text = ref('')
const check = ref<BoardJsonCheck | null>(null)
const rulesOpen = ref(false)
const rulesBtn = ref<HTMLElement | null>(null)
const rulesPos = ref<Record<string, string>>({})
const input = ref<HTMLTextAreaElement | null>(null)
const gutter = ref<HTMLElement | null>(null)

let timer = 0
watch(text, (value) => {
  clearTimeout(timer)
  if (!value.trim()) {
    check.value = null
    return
  }
  timer = window.setTimeout(() => (check.value = checkBoardJson(value, props.data)), 200)
})
const reason = computed(() => (check.value && !check.value.ok ? check.value.reason : ''))
const errorLine = computed(() => (check.value && !check.value.ok ? check.value.line : undefined))

// 줄 번호: 입력창은 줄을 접지 않으므로 글의 줄 수만큼 번호를 세운다. 스크롤은 입력창을 따라간다.
const lineCount = computed(() => Math.max(1, text.value.split('\n').length))
function syncGutter() {
  if (gutter.value && input.value) gutter.value.scrollTop = input.value.scrollTop
}

function copyBoard() {
  void copyText(JSON.stringify(exportBoard(props.data), null, 2))
}

function applyJson() {
  // 입력이 멈춘 직후 바로 누를 수도 있으니 적용할 때 한 번 더 검사한다.
  const result = checkBoardJson(text.value, props.data)
  check.value = result
  if (!result.ok) return
  store.apply(() => ({ data: result.data }))
  text.value = ''
  check.value = null
  showNotice('적용했습니다')
}

// 오류 이유 말풍선: ? 바로 아래에 띄운다. 아래 자리가 모자라면 위로 올린다.
// 폭은 글에 맞춘다(화면 폭 안에서). 띄운 뒤 실제 폭을 재서 화면 밖으로 나가지 않게 옮긴다.
const TIP_MAX = 640
const tip = ref<{ style: Record<string, string>; arrow: string; above: boolean } | null>(null)
const tipEl = ref<HTMLElement | null>(null)
async function showTip(e: Event) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const center = r.left + r.width / 2
  const above = window.innerHeight - r.bottom < 100
  const place = (width: number | null) => {
    // 처음에는 왼쪽 끝에 두고 글 폭을 잰 다음(오른쪽 화면 끝에 눌려 접히지 않게), 실제 자리로 옮긴다.
    const left = width === null ? 8 : Math.max(8, Math.min(center - 24, window.innerWidth - width - 8))
    tip.value = {
      style: {
        width: 'max-content',
        maxWidth: `${Math.min(TIP_MAX, window.innerWidth - 16)}px`,
        left: `${left}px`,
        ...(above ? { bottom: `${window.innerHeight - r.top + 8}px` } : { top: `${r.bottom + 8}px` }),
      },
      arrow: `${center - left - 6}px`,
      above,
    }
  }
  place(null)
  await nextTick()
  if (tipEl.value) place(tipEl.value.offsetWidth)
}

// 규칙 팝업: 설정 패널 밖, 패널 왼쪽에 따로 띄운다. 왼쪽 자리가 좁으면 버튼 아래에 띄운다.
const POP_W = 380
function toggleRules() {
  if (rulesOpen.value) {
    rulesOpen.value = false
    return
  }
  const btn = rulesBtn.value?.getBoundingClientRect()
  const panel = rulesBtn.value?.closest('.dialog')?.getBoundingClientRect()
  if (!btn || !panel) return
  rulesPos.value =
    panel.left >= POP_W + 16
      ? { top: `${Math.max(8, btn.top - 8)}px`, left: `${panel.left - POP_W - 8}px` }
      : { top: `${btn.bottom + 6}px`, left: `${Math.max(8, Math.min(btn.left, window.innerWidth - POP_W - 8))}px` }
  rulesOpen.value = true
}
function onDocDown(e: PointerEvent) {
  const target = e.target as HTMLElement
  if (rulesOpen.value && !target.closest('.rules-pop, .rules-btn')) rulesOpen.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && rulesOpen.value) rulesOpen.value = false
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocDown, true)
  document.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocDown, true)
  document.removeEventListener('keydown', onKey)
  clearTimeout(timer)
})
</script>

<template>
  <div class="json-panel">
    <button type="button" class="btn copy-board" title="지금 보드 전체를 JSON으로 클립보드에 복사" @click="copyBoard">
      <AppIcon name="copy" /> 현재 보드 JSON 복사
    </button>

    <div class="rules-row">
      <span class="label">JSON 규칙</span>
      <button
        ref="rulesBtn"
        type="button"
        class="icon-btn sm rules-btn"
        title="규칙 보기"
        aria-label="규칙 보기"
        aria-haspopup="dialog"
        :aria-expanded="rulesOpen"
        @click="toggleRules"
      >
        <AppIcon name="help" />
      </button>
      <button type="button" class="icon-btn sm" title="규칙 복사" aria-label="규칙 복사" @click="copyText(BOARD_JSON_RULES)">
        <AppIcon name="copy" />
      </button>
    </div>

    <div class="editor input">
      <div ref="gutter" class="gutter" aria-hidden="true">
        <div v-for="n in lineCount" :key="n" :class="{ bad: n === errorLine }">{{ n }}</div>
      </div>
      <textarea
        ref="input"
        v-model="text"
        class="json-input"
        spellcheck="false"
        wrap="off"
        placeholder="고친 JSON을 여기에 붙여넣으세요"
        aria-label="적용할 JSON"
        @scroll="syncGutter"
      />
    </div>

    <!-- 검사 안내와 적용 버튼은 설정 패널 아래쪽, 닫기 버튼 왼쪽에 놓는다 -->
    <Teleport defer to="#settings-json-actions">
      <div class="apply-row">
        <template v-if="check">
          <span v-if="check.ok" class="state ok">적용 가능한 형태입니다.</span>
          <template v-else>
            <span class="state bad">데이터 형태가 맞지 않습니다.<template v-if="errorLine"> ({{ errorLine }}번째 줄)</template></span>
            <button
              type="button"
              class="icon-btn sm reason-btn"
              aria-label="이유 복사"
              aria-describedby="json-reason-tip"
              @mouseenter="showTip"
              @focus="showTip"
              @mouseleave="tip = null"
              @blur="tip = null"
              @click="copyText(reason)"
            >
              <AppIcon name="help" :size="14" />
            </button>
          </template>
        </template>
        <span style="flex: 1" />
        <button type="button" class="btn primary" :disabled="!check?.ok" @click="applyJson">적용</button>
      </div>
    </Teleport>

    <!-- 오류 이유 말풍선: 패널에 잘리지 않게 body에 띄우고, ? 아래로 내려 보여 준다 -->
    <Teleport to="body">
      <div v-if="tip && reason" id="json-reason-tip" ref="tipEl" class="reason-tip" :class="{ above: tip.above }" role="tooltip" :style="tip.style">
        <span class="arrow" :style="{ left: tip.arrow }" />
        {{ reason }}<em><AppIcon name="help" :size="13" />를 누르면 복사됩니다</em>
      </div>
    </Teleport>

    <!-- 규칙 팝업은 설정 패널 밖에 따로 띄운다. data-panel-keep: 눌러도 설정 패널이 닫히지 않게 한다. -->
    <Teleport to="body">
      <div v-if="rulesOpen" class="rules-pop" data-panel-keep role="dialog" aria-label="JSON 규칙" :style="rulesPos">
        <div class="pop-head">
          <b>JSON 규칙</b>
          <span style="flex: 1" />
          <button type="button" class="icon-btn sm" title="규칙 복사" aria-label="규칙 복사" @click="copyText(BOARD_JSON_RULES)">
            <AppIcon name="copy" />
          </button>
          <button type="button" class="icon-btn sm" title="닫기" aria-label="닫기" @click="rulesOpen = false">
            <AppIcon name="close" />
          </button>
        </div>
        <pre>{{ BOARD_JSON_RULES }}</pre>
      </div>
    </Teleport>
  </div>
</template>

<style>
/* 패널 밖(body)에 띄우는 오류 이유 말풍선 */
.reason-tip {
  position: fixed;
  width: max-content;
  z-index: 70;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(30, 30, 30, 0.94);
  color: #fff;
  font-size: 12px;
  line-height: 1.6;
  word-break: keep-all;
  overflow-wrap: anywhere;
  pointer-events: none;
  box-shadow: var(--shadow);
}
.reason-tip em {
  display: flex;
  gap: 1px;
  align-items: center;
  margin-top: 6px;
  font-style: normal;
  opacity: 0.7;
}
.reason-tip .arrow {
  position: absolute;
  top: -6px;
  width: 12px;
  height: 6px;
  background: inherit;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}
.reason-tip.above .arrow {
  top: auto;
  bottom: -6px;
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}

/* 패널 밖(body)에 띄우는 규칙 팝업 */
.rules-pop {
  position: fixed;
  z-index: 60;
  width: 380px;
  max-width: calc(100vw - 16px);
  max-height: min(70vh, 560px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: var(--shadow);
}
.rules-pop .pop-head {
  display: flex;
  gap: 2px;
  align-items: center;
  padding: 8px 8px 8px 12px;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}
.rules-pop pre {
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: keep-all;
}
</style>

<style scoped>
.json-panel {
  position: relative;
  display: grid;
  gap: 10px;
}
.copy-board {
  justify-self: start;
}
.rules-row {
  display: flex;
  gap: 2px;
  align-items: center;
}
.rules-row .label {
  margin-right: 4px;
  font-size: 13px;
  font-weight: 600;
}
.editor {
  display: flex;
  /* 패널 아래에 오류 말풍선이 뜰 자리를 남기고 높이를 정한다. 아래 모서리를 끌어 높이를 바꿀 수 있다. */
  height: max(240px, calc(100dvh - 430px));
  padding: 0;
  overflow: hidden;
  resize: vertical;
}
.gutter {
  flex: none;
  min-width: 34px;
  padding: 8px 6px 8px 4px;
  overflow: hidden;
  border-right: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-dim);
  font: 12px/1.45 ui-monospace, SFMono-Regular, Consolas, monospace;
  text-align: right;
  user-select: none;
}
.gutter .bad {
  margin: 0 -6px 0 -4px;
  padding: 0 6px 0 4px;
  background: color-mix(in srgb, var(--danger) 18%, transparent);
  color: var(--danger);
  font-weight: 700;
}
.json-input {
  flex: 1;
  min-width: 0;
  padding: 8px;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  resize: none;
  font: 12px/1.45 ui-monospace, SFMono-Regular, Consolas, monospace;
  white-space: pre;
  overflow: auto;
}
.editor:focus-within {
  border-color: var(--accent);
}
.apply-row {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 4px;
  align-items: center;
  font-size: 13px;
}
.state.ok {
  color: var(--ok, #2e9d5b);
}
.state.bad {
  color: var(--danger);
}
.reason-btn {
  color: var(--danger);
}
</style>
