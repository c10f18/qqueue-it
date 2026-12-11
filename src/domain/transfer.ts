// JSON 내보내기·가져오기. 가져온 보드는 항상 새 보드로 만든다(기존 보드를 덮어쓰지 않는다).

import { DomainError, uid } from './core'
import { cleanLegacy } from './migrate'
import { MAX_LANES, MAX_TAGS } from './types'
import type { BoardData, Lane, TaskNode, Template } from './types'

export const EXPORT_FORMAT = 'qqueue-it/board'
export const EXPORT_VERSION = 1

export interface BoardExport {
  format: typeof EXPORT_FORMAT
  version: number
  exportedAt: number
  data: BoardData
}

export function exportBoard(data: BoardData): BoardExport {
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: Date.now(), data }
}

type JsonPath = (string | number)[]

/** 보드 JSON 검사 실패. path는 문제가 있는 항목의 위치(예: ['nodes', 1, 'laneId']). */
class BoardFormatError extends DomainError {
  path: JsonPath
  constructor(message: string, path: JsonPath) {
    super('invalid-argument', message)
    this.path = path
  }
}
function fail(message: string, path: JsonPath = []): never {
  throw new BoardFormatError(message, path)
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

interface ReadOptions {
  boardId: string
  /** true면 파일의 id를 그대로 쓴다(지금 보드 덮어쓰기). false면 모두 새로 발급한다(새 보드로 가져오기). */
  keepIds: boolean
  createdAt?: number
}

/** 보드 JSON을 검사해 BoardData로 바꾼다. 문제가 있으면 이유를 담은 DomainError를 던진다. */
function readBoard(raw: unknown, opts: ReadOptions): BoardData {
  if (!isObject(raw)) fail('JSON 객체가 아닙니다.')
  if ('format' in raw && raw.format !== EXPORT_FORMAT) fail('뀨잇 보드 파일이 아닙니다.', ['format'])
  const src = (isObject(raw.data) ? raw.data : raw) as Partial<BoardData>
  const at: JsonPath = isObject(raw.data) ? ['data'] : []

  const board = src.board
  if (!isObject(board) || typeof board.name !== 'string' || !Array.isArray(board.slotOrder)) fail('보드 정보가 없습니다.', [...at, 'board'])
  if (!Array.isArray(src.lanes) || !Array.isArray(src.nodes)) fail('카테고리 또는 작업 목록이 없습니다.', [...at, Array.isArray(src.lanes) ? 'nodes' : 'lanes'])
  if (src.lanes.length < 1 || src.lanes.length > MAX_LANES) fail(`카테고리는 1~${MAX_LANES}개여야 합니다.`, [...at, 'lanes'])

  const now = Date.now()
  const { boardId } = opts
  const newId = (old: string) => (opts.keepIds ? old : uid())
  const slotIds = new Map<string, string>()
  board.slotOrder.forEach((id, i) => {
    if (typeof id !== 'string' || !id) fail(`board.slotOrder[${i}]가 문자열 id가 아닙니다.`, [...at, 'board', 'slotOrder', i])
    if (slotIds.has(id)) fail(`board.slotOrder에 "${id}"가 두 번 있습니다.`, [...at, 'board', 'slotOrder', i])
    slotIds.set(id, newId(id))
  })
  if (slotIds.size === 0) fail('슬롯이 없습니다.', [...at, 'board', 'slotOrder'])

  const laneIds = new Map<string, string>()
  const laneNames = new Set<string>()
  const lanes: Lane[] = src.lanes
    .map((l, i) => {
      if (!isObject(l) || typeof l.id !== 'string' || !l.id || typeof l.name !== 'string') fail(`lanes[${i}]에 id 또는 name이 없습니다.`, [...at, 'lanes', i])
      if (laneIds.has(l.id)) fail(`카테고리 id "${l.id}"가 두 번 있습니다.`, [...at, 'lanes', i, 'id'])
      const name = l.name.trim()
      if (!name) fail(`lanes[${i}]의 name이 비어 있습니다.`, [...at, 'lanes', i, 'name'])
      if (laneNames.has(name)) fail(`카테고리 이름 "${name}"이 두 번 있습니다.`, [...at, 'lanes', i, 'name'])
      laneNames.add(name)
      laneIds.set(l.id, newId(l.id))
      return { l, i }
    })
    .sort((a, b) => (Number(a.l.order) || 0) - (Number(b.l.order) || 0) || a.i - b.i)
    .map(({ l }, order) => ({
      id: laneIds.get(l.id as string)!,
      boardId,
      name: (l.name as string).trim(),
      order,
      active: l.active !== false,
      ...(typeof l.color === 'string' ? { color: l.color } : {}),
    }))

  const taken = new Set<string>()
  const nodeIds = new Set<string>()
  const nodes: TaskNode[] = src.nodes.map((n, i) => {
    if (!isObject(n) || typeof n.name !== 'string') fail(`nodes[${i}]에 name이 없습니다.`, [...at, 'nodes', i])
    const where = `nodes[${i}] "${n.name}"`
    const slotId = slotIds.get(n.slotId as string)
    if (!slotId) fail(`${where}의 slotId가 board.slotOrder에 없습니다.`, [...at, 'nodes', i, 'slotId'])
    const laneId = laneIds.get(n.laneId as string)
    if (!laneId) fail(`${where}의 laneId가 lanes에 없습니다.`, [...at, 'nodes', i, 'laneId'])
    const cell = `${slotId}/${laneId}`
    if (taken.has(cell)) fail(`${where}이 다른 작업과 같은 칸(같은 slotId·laneId)에 있습니다.`, [...at, 'nodes', i])
    taken.add(cell)
    let id = uid()
    if (opts.keepIds && typeof n.id === 'string' && n.id) {
      if (nodeIds.has(n.id)) fail(`작업 id "${n.id}"가 두 번 있습니다.`, [...at, 'nodes', i, 'id'])
      id = n.id
    }
    nodeIds.add(id)
    const tags = Array.isArray(n.tags) ? n.tags.filter((t): t is string => typeof t === 'string') : []
    if (tags.length > MAX_TAGS) fail(`${where}의 태그가 ${MAX_TAGS}개를 넘습니다.`, [...at, 'nodes', i, 'tags'])
    const progress = Number(n.progress)
    const filter: Record<string, unknown> = isObject(n.linkFilter) ? n.linkFilter : {}
    const excluded: unknown[] = Array.isArray(filter.excludedLaneIds) ? filter.excludedLaneIds : []
    return {
      ...(structuredClone(n) as unknown as TaskNode),
      id,
      boardId,
      slotId,
      laneId,
      tags,
      progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress))) : 0,
      visible: n.visible !== false,
      linkFilter: {
        touched: filter.touched === true,
        excludedLaneIds: excluded.map((lid) => laneIds.get(lid as string)).filter((lid): lid is string => !!lid),
      },
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : now,
    }
  })

  const settings = isObject(board.settings) ? structuredClone(board.settings) : {}
  const result: BoardData = {
    board: {
      id: boardId,
      name: board.name.trim() || '가져온 보드',
      slotOrder: [...slotIds.values()],
      settings: settings as BoardData['board']['settings'],
      createdAt: opts.createdAt ?? (typeof board.createdAt === 'number' ? board.createdAt : now),
      updatedAt: opts.keepIds ? now : typeof board.updatedAt === 'number' ? board.updatedAt : now,
    },
    lanes,
    slots: [...slotIds.values()].map((id) => ({ id, boardId })),
    nodes,
  }
  return cleanLegacy(result)
}

/**
 * 내보낸 JSON(또는 BoardData 그대로)을 검사하고, 모든 id를 새로 발급한 새 보드로 바꾼다.
 * 진행도·라벨·색·그래프 설정은 그대로 유지한다.
 */
export function importBoardData(raw: unknown): BoardData {
  try {
    return readBoard(raw, { boardId: uid(), keepIds: false })
  } catch (e) {
    if (e instanceof DomainError) throw new DomainError('invalid-argument', `가져올 수 없는 파일입니다: ${e.message}`)
    throw e
  }
}

/** JSON 문법 오류의 줄 번호를 찾는다. 브라우저마다 원문 형식이 달라 위치만 뽑아 쓴다. */
function syntaxReason(text: string, err: unknown): { reason: string; line?: number } {
  const msg = err instanceof Error ? err.message : String(err)
  let line: number | undefined
  const lc = /line (\d+) column \d+/i.exec(msg)
  const pos = /position (\d+)/i.exec(msg)
  if (lc) line = Number(lc[1])
  else if (pos) line = text.slice(0, Number(pos[1])).split('\n').length
  else if (/end of (JSON )?(data|input)/i.test(msg)) line = text.split('\n').length
  // 줄 번호는 화면의 안내 문구에 따로 보여 주므로, 이유는 브라우저 원문 한 줄만 쓴다.
  return { reason: msg, line }
}

/**
 * 문법이 맞는 JSON 글에서 path가 가리키는 값이 시작하는 줄 번호를 찾는다.
 * 끝까지 못 찾으면 찾은 데까지의 줄을 돌려준다.
 */
export function lineOfPath(text: string, path: JsonPath): number {
  let i = 0
  let line = 1
  const ws = () => {
    while (i < text.length && /\s/.test(text[i])) {
      if (text[i] === '\n') line++
      i++
    }
  }
  // 문법이 맞는 JSON의 문자열 안에는 줄바꿈이 없으므로 줄은 공백에서만 센다.
  const skipString = () => {
    i++
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
    i++
  }
  const skipValue = (): void => {
    ws()
    const c = text[i]
    if (c === '"') return skipString()
    if (c !== '{' && c !== '[') {
      while (i < text.length && !/[\s,\]}]/.test(text[i])) i++
      return
    }
    const close = c === '{' ? '}' : ']'
    i++
    for (;;) {
      ws()
      if (text[i] === close) {
        i++
        return
      }
      if (c === '{') {
        skipString()
        ws()
        i++ // :
      }
      skipValue()
      ws()
      if (text[i] === ',') i++
    }
  }
  /** 지금 위치의 객체·배열에서 key 항목의 값 앞으로 옮긴다. */
  const enter = (key: string | number): boolean => {
    ws()
    const c = text[i]
    if (c !== '{' && c !== '[') return false
    const close = c === '{' ? '}' : ']'
    i++
    for (let index = 0; ; index++) {
      ws()
      if (i >= text.length || text[i] === close) return false
      let match = index === key
      if (c === '{') {
        const start = i
        skipString()
        match = JSON.parse(text.slice(start, i)) === key
        ws()
        i++ // :
      }
      ws()
      if (match) return true
      skipValue()
      ws()
      if (text[i] === ',') i++
    }
  }
  ws()
  let found = line
  for (const key of path) {
    if (!enter(key)) break
    found = line
  }
  return found
}

/** line: 문제가 있는 줄(1부터). 알 수 없으면 없다. */
export type BoardJsonCheck = { ok: true; data: BoardData } | { ok: false; reason: string; line?: number }

/**
 * 붙여넣은 JSON 글을 검사해 지금 보드를 바꿀 데이터로 만든다.
 * 보드 id·만든 시각은 지금 보드 것을 쓰고, 카테고리·슬롯·작업 id는 글에 적힌 그대로 둔다(새 작업은 id를 빼도 된다).
 */
export function checkBoardJson(text: string, current: BoardData): BoardJsonCheck {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, ...syntaxReason(text, e) }
  }
  try {
    return { ok: true, data: readBoard(raw, { boardId: current.board.id, keepIds: true, createdAt: current.board.createdAt }) }
  } catch (e) {
    if (e instanceof BoardFormatError) {
      const line = lineOfPath(text, e.path)
      return { ok: false, reason: `${line}번째 줄: ${e.message}`, line }
    }
    if (e instanceof DomainError) return { ok: false, reason: e.message }
    throw e
  }
}

// ── 전체 백업: 모든 보드와 템플릿을 파일 하나로 ─────────────────
export const BACKUP_FORMAT = 'qqueue-it/backup'

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: number
  boards: BoardData[]
  templates: Template[]
}

export function exportBackup(boards: BoardData[], templates: Template[]): BackupFile {
  return { format: BACKUP_FORMAT, version: EXPORT_VERSION, exportedAt: Date.now(), boards, templates }
}

/**
 * 백업 파일(또는 보드 하나짜리 내보내기 파일)을 읽어 새로 추가할 보드·템플릿 목록으로 바꾼다.
 * 모든 id를 새로 발급하므로 지금 있는 보드를 덮어쓰지 않는다. 하나라도 잘못되면 전체를 거부한다.
 */
export function importBackup(raw: unknown): { boards: BoardData[]; templates: Template[] } {
  if (!isObject(raw)) fail('JSON 객체가 아닙니다.')
  if (raw.format !== BACKUP_FORMAT) return { boards: [importBoardData(raw)], templates: [] }
  if (!Array.isArray(raw.boards)) fail('보드 목록이 없습니다.')
  const boards = raw.boards.map((b) => importBoardData(b))
  const now = Date.now()
  const templates = (Array.isArray(raw.templates) ? raw.templates : []).map((t): Template => {
    if (!isObject(t) || typeof t.name !== 'string' || !isObject(t.snapshot) || !Array.isArray(t.snapshot.lanes) || !Array.isArray(t.snapshot.nodes)) {
      fail('템플릿 정보가 잘못되었습니다.')
    }
    return { ...(structuredClone(t) as unknown as Template), id: uid(), updatedAt: now }
  })
  return { boards, templates }
}
