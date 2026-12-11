<script lang="ts">
import { ref } from 'vue'

type SettingsTab = 'theme' | 'graph' | 'node' | 'label' | 'line' | 'layout' | 'json'
// 패널을 닫았다 열어도 마지막에 보던 탭에서 이어지도록 컴포넌트 밖에 둔다.
const tab = ref<SettingsTab>('theme')
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { fileToThumbnail } from '../composables/imageFile'
import {
  GRAPH_RANGES,
  resetLabelGroupStyles,
  setGraphStyle,
  setListStyle,
  setPercentMode,
  type BoardData,
  type DoneMark,
  type EdgeHead,
  type GraphNumberKey,
  type GraphStyle,
  type ListStyle,
} from '../domain'
import { ATTR_KEYS, ATTR_LABELS, resolveAttrs, type AttrKey } from '../composables/useNodeDisplay'
import { SKIN_MODULES } from './skins'
import { DOCK_LAYOUTS, FULL_LAYOUTS, defaultLayout, type EditLayout } from '../composables/editLayout'
import { useBoardStore } from '../stores/board'
import AlignControls from './AlignControls.vue'
import ColorPicker from './ColorPicker.vue'
import JsonEditPanel from './JsonEditPanel.vue'
import LabelGroupsEditor from './LabelGroupsEditor.vue'

// 보드의 모든 표시 설정. 범위별로 탭을 나눈다: 테마 / 그래프(표시·정렬) / 노드 / 라인.
// 바꾸는 즉시 반영되고 되돌리기(Ctrl+Z) 대상이다.
// layout: 수정 화면의 배치(이 기기에만 기억되는 값이라 보드 데이터가 아니다).
const props = defineProps<{ data: BoardData; layout: EditLayout }>()
const emit = defineEmits<{ close: []; aligned: []; 'update:layout': [value: EditLayout] }>()

const TABS: { id: SettingsTab; label: string; hint: string; icon?: 'code' }[] = [
  { id: 'theme', label: '테마', hint: '보기 모드의 테마와 방식' },
  { id: 'graph', label: '그래프', hint: '그래프 표시 속성과 정렬' },
  { id: 'node', label: '작업', hint: '작업 크기·완료 표시' },
  { id: 'label', label: '라벨', hint: '작업 라벨 그룹' },
  { id: 'line', label: '라인', hint: '연결 화살표' },
  { id: 'layout', label: '레이아웃', hint: '수정 화면의 그래프·카드 배치' },
  { id: 'json', label: '개발자 모드', hint: '개발자 모드: 보드를 JSON으로 복사·고쳐서 적용', icon: 'code' },
]
const LAYOUT_GROUPS = [
  { title: '그래프 위치', items: DOCK_LAYOUTS },
  { title: '한쪽만 보기', items: FULL_LAYOUTS },
]

// 탭마다 왼쪽 아래에 놓는 "기본값으로": 지금 탭의 내용만 되돌린다.
const RESET_TEXT = '기본값으로 되돌립니다'
const RESET_HINT: Record<Exclude<SettingsTab, 'json'>, string> = {
  theme: RESET_TEXT,
  graph: RESET_TEXT,
  node: RESET_TEXT,
  label: RESET_TEXT,
  line: RESET_TEXT,
  layout: RESET_TEXT,
}
function resetTab() {
  if (tab.value === 'theme') setList({ skin: undefined, flat: undefined, attrs: undefined })
  else if (tab.value === 'graph') {
    set({ background: undefined, showBoardName: undefined, slotGap: undefined, laneGap: undefined })
    if (percentMode.value) store.apply((d) => setPercentMode(d, false))
    emit('aligned')
  } else if (tab.value === 'node') set({ nodeSize: undefined, doneColor: undefined, doneMark: undefined, doneImage: undefined })
  else if (tab.value === 'label') store.apply((d) => resetLabelGroupStyles(d))
  else if (tab.value === 'line') set({ edgeColor: undefined, edgeHead: undefined, edgeHeadSize: undefined, edgeWidth: undefined })
  else if (tab.value === 'layout') emit('update:layout', defaultLayout())
}
const store = useBoardStore()

// 개발자 모드 탭의 패널 폭: 왼쪽 가장자리를 끌어 바꾸고, 이 기기에 기억한다.
const DEV_WIDTH_KEY = 'qqueue.devPanelWidth'
const devWidth = ref(560)
try {
  const saved = Number(localStorage.getItem(DEV_WIDTH_KEY))
  if (saved) devWidth.value = saved
} catch {
  // 기억하지 못해도 기본 폭으로 쓴다.
}
function setDevWidth(value: number) {
  devWidth.value = Math.round(Math.min(window.innerWidth - 32, Math.max(380, value)))
  try {
    localStorage.setItem(DEV_WIDTH_KEY, String(devWidth.value))
  } catch {
    // 기억하지 못해도 동작에는 지장이 없다.
  }
}
const devResizing = ref(false)
function devResizeStart(e: PointerEvent) {
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  devResizing.value = true
}
function devResizeMove(e: PointerEvent) {
  if (!devResizing.value) return
  const right = (e.currentTarget as HTMLElement).closest('.dialog')!.getBoundingClientRect().right
  setDevWidth(right - e.clientX)
}

const style = computed<GraphStyle>(() => props.data.board.settings.graph ?? {})
const percentMode = computed(() => props.data.board.settings.percent === true)
function set(patch: GraphStyle) {
  store.apply((d) => setGraphStyle(d, patch))
}
// 보기 모드 리스트의 테마(스킨)·방식·표시 속성
const list = computed<ListStyle>(() => props.data.board.settings.list ?? {})
const listAttrs = computed(() => resolveAttrs(list.value.attrs))
function setList(patch: ListStyle) {
  store.apply((d) => setListStyle(d, patch))
}
function toggleAttr(key: AttrKey) {
  const next = listAttrs.value.includes(key) ? listAttrs.value.filter((k) => k !== key) : [...listAttrs.value, key]
  setList({ attrs: next })
}

function num(key: GraphNumberKey): number {
  return style.value[key] ?? GRAPH_RANGES[key].default
}
function setNum(key: GraphNumberKey, e: Event) {
  set({ [key]: Number((e.target as HTMLInputElement).value) })
}

const MARKS: { value: Exclude<DoneMark, 'image'>; glyph?: string; icon?: 'check' | 'cross'; label: string }[] = [
  { value: 'check', icon: 'check', label: '체크' },
  { value: 'x', icon: 'cross', label: '엑스' },
  { value: 'star', glyph: '★', label: '별' },
  { value: 'dot', glyph: '●', label: '점' },
  { value: 'none', label: '표시 없음' },
]
// 완료 표시로 쓸 이미지: 정사각형으로 잘라 192px로 줄여 보드에 저장한다.
const DONE_IMAGE_HINT = '192×192px 사이즈, 정사각형 이미지 권장'
const DONE_IMAGE_ADD_HINT = '이미지 추가. 20MB 이하, 64×64px 이상 정사각형 이미지'
const doneImageInput = ref<HTMLInputElement | null>(null)
const doneImageError = ref('')
async function onDoneImage(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    doneImageError.value = ''
    set({ doneMark: 'image', doneImage: await fileToThumbnail(file) })
  } catch (err) {
    doneImageError.value = err instanceof Error ? err.message : '이미지를 첨부할 수 없습니다.'
  }
}
/** 이미지 칸: 이미지가 있고 아직 고르지 않았으면 고르고, 그 밖에는 파일을 고르게 한다. */
function clickDoneImage() {
  if (style.value.doneImage && style.value.doneMark !== 'image') set({ doneMark: 'image' })
  else doneImageInput.value?.click()
}
const HEADS: { value: EdgeHead; glyph: string; label: string }[] = [
  { value: 'arrow', glyph: '▶', label: '채운 화살표' },
  { value: 'open', glyph: '＞', label: '열린 화살표' },
  { value: 'dot', glyph: '●', label: '점' },
  { value: 'none', glyph: '—', label: '없음 (선만)' },
]
</script>

<template>
  <div class="overlay side-panel">
    <div class="dialog" :class="{ dev: tab === 'json' }" :style="tab === 'json' ? { width: devWidth + 'px' } : undefined" role="dialog" aria-label="설정">
      <!-- 개발자 모드 탭만 왼쪽 가장자리를 끌어 폭을 바꿀 수 있다 -->
      <div
        v-if="tab === 'json'"
        class="dev-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="설정 패널 폭 조절"
        title="끌어서 폭 조절"
        tabindex="0"
        @pointerdown.prevent="devResizeStart"
        @pointermove="devResizeMove"
        @pointerup="devResizing = false"
        @pointercancel="devResizing = false"
        @keydown.left.prevent="setDevWidth(devWidth + 40)"
        @keydown.right.prevent="setDevWidth(devWidth - 40)"
      />
      <h2>설정</h2>

      <div class="tabs" role="tablist" aria-label="설정 분류">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          role="tab"
          :class="{ on: tab === t.id }"
          :aria-selected="tab === t.id"
          :title="t.hint"
          :aria-label="t.icon ? t.label : undefined"
          @click="tab = t.id"
        >
          <AppIcon v-if="t.icon" :name="t.icon" :size="18" />
          <template v-else>{{ t.label }}</template>
        </button>
      </div>

      <!-- 테마: 보기 모드 리스트의 테마와 방식 -->
      <div v-if="tab === 'theme'" role="tabpanel">
        <div class="field">
          <label for="l-skin">테마</label>
          <select id="l-skin" class="input" :value="list.skin ?? 'simple'" @change="setList({ skin: ($event.target as HTMLSelectElement).value })">
            <option v-for="(m, id) in SKIN_MODULES" :key="id" :value="id">{{ m.label }}</option>
          </select>
        </div>
        <div class="field">
          <span class="label">방식</span>
          <div class="seg" role="radiogroup" aria-label="목록 방식">
            <button type="button" role="radio" :aria-checked="!list.flat" :class="{ on: !list.flat }" @click="setList({ flat: undefined })">
              레이어별
            </button>
            <button type="button" role="radio" :aria-checked="!!list.flat" :class="{ on: list.flat }" @click="setList({ flat: true })">
              플랫
            </button>
          </div>
        </div>
        <div class="field">
          <span class="label">표시 속성</span>
          <div class="attrs">
            <label v-for="k in ATTR_KEYS" :key="k">
              <input type="checkbox" :checked="listAttrs.includes(k)" @change="toggleAttr(k)" /> {{ ATTR_LABELS[k] }}
            </label>
          </div>
        </div>
      </div>

      <!-- 그래프: 표시 속성과 정렬 -->
      <div v-else-if="tab === 'graph'" role="tabpanel">
        <h3>표시</h3>
      <div class="field">
        <span class="label">전체 배경 색</span>
        <ColorPicker :model-value="style.background" default-label="기본 배경" @update:model-value="(v) => set({ background: v })" />
      </div>

      <label class="switch-row">
        <span>그래프 위에 보드 이름 표시</span>
        <input
          type="checkbox"
          class="switch"
          role="switch"
          :checked="style.showBoardName ?? false"
          @change="set({ showBoardName: ($event.target as HTMLInputElement).checked })"
        />
      </label>
      <label class="switch-row gap" title="카드에 진행도 슬라이더와 % 숫자가, 그래프 작업에 진행률이 나옵니다.">
        <span>진행도를 백분율(%)로 표시</span>
        <input
          type="checkbox"
          class="switch"
          role="switch"
          :checked="percentMode"
          @change="store.apply((d) => setPercentMode(d, ($event.target as HTMLInputElement).checked))"
        />
      </label>

        <section>
          <h3>정렬</h3>
          <AlignControls :data="data" @aligned="emit('aligned')" />
        </section>

      </div>

      <!-- 노드: 크기, 진행률, 라벨, 완료 표시 -->
      <div v-else-if="tab === 'node'" role="tabpanel">
        <div class="field">
          <label for="g-node">크기 {{ num('nodeSize') }}</label>
          <input
            id="g-node"
            type="range"
            :min="GRAPH_RANGES.nodeSize.min"
            :max="GRAPH_RANGES.nodeSize.max"
            :step="GRAPH_RANGES.nodeSize.step"
            :value="num('nodeSize')"
            @change="setNum('nodeSize', $event)"
          />
        </div>

        <section>
          <h3>완료된 작업</h3>
        <div class="field">
          <span class="label">색</span>
          <ColorPicker :model-value="style.doneColor" default-label="기본 초록" @update:model-value="(v) => set({ doneColor: v })" />
        </div>
        <div class="field">
          <span class="label">표시</span>
          <div class="slots" role="radiogroup" aria-label="완료 표시">
            <button
              v-for="m in MARKS"
              :key="m.value"
              type="button"
              role="radio"
              class="slot"
              :class="{ on: (style.doneMark ?? 'check') === m.value }"
              :aria-checked="(style.doneMark ?? 'check') === m.value"
              :title="m.label"
              :aria-label="m.label"
              @click="set({ doneMark: m.value })"
            >
              <span class="done-dot"><AppIcon v-if="m.icon" :name="m.icon" :size="14" /><template v-else>{{ m.glyph }}</template></span>
            </button>
            <button
              type="button"
              role="radio"
              class="slot"
              :class="{ on: style.doneMark === 'image' }"
              :aria-checked="style.doneMark === 'image'"
              :title="style.doneImage ? '내 이미지' : DONE_IMAGE_ADD_HINT"
              :aria-label="style.doneImage ? '내 이미지' : '이미지 추가'"
              @click="clickDoneImage"
            >
              <span v-if="style.doneImage" class="done-dot image" :style="{ backgroundImage: `url(${style.doneImage})` }" />
              <AppIcon v-else name="image" />
            </button>
            <input ref="doneImageInput" type="file" accept="image/*" hidden @change="onDoneImage" />
          </div>
          <span class="muted note">{{ DONE_IMAGE_HINT }}</span>
          <span v-if="doneImageError" class="err">{{ doneImageError }}</span>
        </div>
        </section>

      </div>

      <!-- 라벨: 노드 둘레에 표시하는 글자 그룹 -->
      <div v-else-if="tab === 'label'" role="tabpanel">
        <LabelGroupsEditor :data="data" />
      </div>

      <!-- 라인: 연결 화살표 -->
      <div v-else-if="tab === 'line'" role="tabpanel">
        <div class="field">
          <span class="label">색</span>
          <ColorPicker :model-value="style.edgeColor" default-label="기본 회색" @update:model-value="(v) => set({ edgeColor: v })" />
        </div>
        <div class="field">
          <span class="label">끝 모양</span>
          <div class="slots" role="radiogroup" aria-label="화살표 끝 모양">
            <button
              v-for="h in HEADS"
              :key="h.value"
              type="button"
              role="radio"
              class="slot"
              :class="{ on: (style.edgeHead ?? 'arrow') === h.value }"
              :aria-checked="(style.edgeHead ?? 'arrow') === h.value"
              :title="h.label"
              :aria-label="h.label"
              @click="set({ edgeHead: h.value })"
            >
              {{ h.glyph }}
            </button>
          </div>
        </div>
        <div class="two">
          <div class="field">
            <label for="g-head-size">끝 크기 ×{{ num('edgeHeadSize') }}</label>
            <input
              id="g-head-size"
              type="range"
              :min="GRAPH_RANGES.edgeHeadSize.min"
              :max="GRAPH_RANGES.edgeHeadSize.max"
              :step="GRAPH_RANGES.edgeHeadSize.step"
              :value="num('edgeHeadSize')"
              :disabled="(style.edgeHead ?? 'arrow') === 'none'"
              @change="setNum('edgeHeadSize', $event)"
            />
          </div>
          <div class="field">
            <label for="g-width">선 두께 {{ num('edgeWidth') }}</label>
            <input
              id="g-width"
              type="range"
              :min="GRAPH_RANGES.edgeWidth.min"
              :max="GRAPH_RANGES.edgeWidth.max"
              :step="GRAPH_RANGES.edgeWidth.step"
              :value="num('edgeWidth')"
              @change="setNum('edgeWidth', $event)"
            />
          </div>
        </div>

      </div>

      <!-- JSON: 보드 전체를 JSON으로 복사하고, 고친 JSON을 붙여넣어 적용한다 -->
      <div v-else-if="tab === 'json'" role="tabpanel">
        <JsonEditPanel :data="data" />
      </div>

      <!-- 레이아웃: 수정 화면에서 그래프와 카드를 놓는 방식 -->
      <div v-else role="tabpanel">
        <div v-for="group in LAYOUT_GROUPS" :key="group.title" class="field">
          <span class="label">{{ group.title }}</span>
          <div class="slots" role="radiogroup" :aria-label="group.title">
            <button
              v-for="l in group.items"
              :key="l.value"
              type="button"
              role="radio"
              class="slot lay-slot"
              :class="{ on: layout === l.value }"
              :aria-checked="layout === l.value"
              :title="l.label"
              :aria-label="l.label"
              @click="emit('update:layout', l.value)"
            >
              <svg class="lay" viewBox="0 0 18 14" aria-hidden="true">
                <rect x="1" y="1" width="16" height="12" rx="2.5" />
                <rect v-if="l.fill" class="fill" v-bind="{ x: l.fill.x, y: l.fill.y, width: l.fill.w, height: l.fill.h }" rx="1" />
                <path v-else class="lines" d="M4.5 4.5h9M4.5 7h9M4.5 9.5h9" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div class="actions">
        <!-- JSON 탭은 검사 안내와 적용 버튼을 이 자리(닫기 왼쪽)에 넣는다 -->
        <div v-if="tab === 'json'" id="settings-json-actions" class="json-actions" />
        <template v-else>
          <button type="button" class="btn" :title="RESET_HINT[tab]" @click="resetTab">기본값으로</button>
          <span style="flex: 1" />
        </template>
        <button type="button" class="btn" :class="{ primary: tab !== 'json' }" @click="emit('close')">닫기</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  /* 설정을 바꾸며 그래프를 볼 수 있게 화면을 가리지 않고 오른쪽에 붙인다 */
  place-items: start end;
  /* 작업 편집창 같은 모달보다는 아래에 둔다 */
  z-index: 40;
  background: transparent;
  pointer-events: none;
}
.dialog {
  width: min(380px, 100%);
  border: 1px solid var(--border);
  pointer-events: auto;
}
.json-actions {
  display: flex;
  flex: 1;
  min-width: 0;
}
.dialog.dev {
  position: relative;
  max-width: 100%;
}
.dev-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 8px;
  cursor: col-resize;
  touch-action: none;
}
.dev-resizer:hover,
.dev-resizer:focus-visible {
  background: color-mix(in srgb, var(--accent) 35%, transparent);
  outline: none;
}
section {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
/* 범위별 탭 */
.tabs {
  display: grid;
  grid-template-columns: repeat(6, auto) 40px;
  margin-bottom: 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.tabs button {
  padding: 6px 4px;
  font-size: 13px;
  white-space: nowrap;
  border: 0;
  background: var(--surface);
  cursor: pointer;
}
.tabs button + button {
  border-left: 1px solid var(--border);
}
.tabs button.on {
  background: var(--accent);
  color: #fff;
  font-weight: 700;
}
.intro {
  margin: 0 0 12px;
  font-size: 12px;
}
/* 레이아웃 아이콘: 테두리 안에 그래프가 붙는 쪽을 칠해 보여 준다 */
.lay-slot {
  width: 44px;
  color: var(--text);
}
.lay-slot.on {
  color: var(--accent);
}
.lay {
  width: 24px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
}
.lay .fill {
  fill: currentColor;
  stroke: none;
}
.lay .lines {
  stroke-width: 1.2;
  stroke-linecap: round;
}
h3 {
  margin: 0 0 8px;
  font-size: 14px;
}
.seg {
  display: inline-flex;
  justify-self: start;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.seg button {
  padding: 5px 14px;
  border: 0;
  background: var(--surface);
  cursor: pointer;
}
.seg button.on {
  background: var(--accent);
  color: #fff;
}
.attrs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 12px;
}
.attrs label {
  display: flex;
  gap: 6px;
  align-items: center;
  cursor: pointer;
}
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
input[type='range'] {
  width: 100%;
}
/* 색 슬롯과 같은 모양의 선택 칸 */
.slots {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.slot {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  font-size: 15px;
  cursor: pointer;
}
.slot.on {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.done-dot {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: v-bind("style.doneColor ?? 'var(--ok)'");
  color: #fff;
  font-size: 13px;
  line-height: 1;
}
.done-dot.image {
  background-size: cover;
  background-position: center;
}
.note {
  font-size: 11px;
}
.err {
  color: var(--danger);
  font-size: 12px;
}
/* 켜고 끄는 슬라이드 토글 */
.switch-row.gap {
  margin-top: 10px;
}
.switch-row.disabled {
  opacity: 0.5;
  cursor: default;
}
.switch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
}
.switch {
  position: relative;
  flex: none;
  width: 40px;
  height: 22px;
  margin: 0;
  border-radius: 11px;
  background: var(--border);
  appearance: none;
  cursor: pointer;
  transition: background 0.15s;
}
.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
  transition: transform 0.15s;
}
.switch:checked {
  background: var(--accent);
}
.switch:checked::after {
  transform: translateX(18px);
}
.switch:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
