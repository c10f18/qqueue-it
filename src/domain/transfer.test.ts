import { describe, expect, it } from 'vitest'
import {
  addLabelGroup,
  checkBoardJson,
  createTemplateFromBoard,
  exportBackup,
  exportBoard,
  importBackup,
  importBoardData,
  setGraphStyle,
  setLinkFilter,
  setNodeLabel,
  updateNode,
} from './index'
import { assertInvariants, build } from './testUtils'

describe('JSON 내보내기·가져오기', () => {
  it('내보낸 보드를 가져오면 내용은 같고 id는 모두 새로 발급된다', () => {
    let d = build(['A', 'B'], [['a', 'b'], ['c', null]])
    d = updateNode(d, 'a', { progress: 40, tags: ['x'], color: '#112233' }).data
    d = setGraphStyle(d, { direction: 'left', nodeSize: 20 }).data
    d = setLinkFilter(d, 'a', ['lane-B']).data
    const group = addLabelGroup(d)
    d = setNodeLabel(group.data, 'a', group.id!, '메모').data

    const copy = importBoardData(JSON.parse(JSON.stringify(exportBoard(d))))
    assertInvariants(copy)
    expect(copy.board.id).not.toBe(d.board.id)
    expect(copy.board.name).toBe(d.board.name)
    expect(copy.board.settings.graph).toEqual(d.board.settings.graph)
    expect(copy.lanes.map((l) => l.name)).toEqual(['A', 'B'])
    expect(copy.nodes).toHaveLength(3)

    const a = copy.nodes.find((n) => n.name === 'a')!
    expect(a).toMatchObject({ progress: 40, tags: ['x'], color: '#112233', labels: { [group.id!]: '메모' } })
    expect(a.id).not.toBe('a')
    // 링크 필터의 레인 id도 새 id로 바뀐다
    expect(a.linkFilter).toEqual({ touched: true, excludedLaneIds: [copy.lanes[1].id] })
    // 슬롯 순서 유지
    const c = copy.nodes.find((n) => n.name === 'c')!
    expect(copy.board.slotOrder.indexOf(a.slotId)).toBe(0)
    expect(copy.board.slotOrder.indexOf(c.slotId)).toBe(1)
  })

  it('감싸지 않은 보드 데이터도 받는다', () => {
    const d = build(['A'], [['a']])
    expect(importBoardData(JSON.parse(JSON.stringify(d))).nodes[0].name).toBe('a')
  })

  it('전체 백업: 모든 보드와 템플릿을 담고, 복원하면 새 id로 추가된다', () => {
    const a = build(['A'], [['a']])
    const b = build(['B'], [['b'], ['c']])
    const template = createTemplateFromBoard(a, '틀')
    const file = JSON.parse(JSON.stringify(exportBackup([a, b], [template])))
    expect(file.format).toBe('qqueue-it/backup')

    const restored = importBackup(file)
    expect(restored.boards.map((x) => x.nodes.length)).toEqual([1, 2])
    expect(restored.boards[0].board.id).not.toBe(a.board.id)
    expect(restored.templates).toHaveLength(1)
    expect(restored.templates[0].name).toBe('틀')
    expect(restored.templates[0].id).not.toBe(template.id)
  })

  it('백업 복원은 보드 하나짜리 파일도 받고, 잘못된 보드가 섞이면 전체를 거부한다', () => {
    const a = build(['A'], [['a']])
    expect(importBackup(JSON.parse(JSON.stringify(exportBoard(a)))).boards).toHaveLength(1)
    const file = JSON.parse(JSON.stringify(exportBackup([a, a], [])))
    file.boards[1].nodes[0].laneId = 'nope'
    expect(() => importBackup(file)).toThrow(/가져올 수 없는/)
  })

  it('형식이 맞지 않으면 거부한다', () => {
    const d = build(['A'], [['a']])
    expect(() => importBoardData('문자열')).toThrow(/가져올 수 없는/)
    expect(() => importBoardData({ format: 'other', data: d })).toThrow(/뀨잇 보드 파일이 아닙니다/)
    expect(() => importBoardData({ board: { name: 'x' } })).toThrow(/보드 정보/)
    const broken = JSON.parse(JSON.stringify(d))
    broken.nodes[0].laneId = 'nope'
    expect(() => importBoardData(broken)).toThrow(/laneId가 lanes에 없습니다/)
  })
})

describe('JSON 편집 적용 검사', () => {
  const text = (v: unknown) => JSON.stringify(v, null, 2)

  it('내보낸 JSON을 고쳐 넣으면 지금 보드의 id를 유지한 채 바뀐 내용이 반영된다', () => {
    const d = build(['A', 'B'], [['a', 'b'], ['c']])
    const file = exportBoard(d)
    file.data.nodes.find((n) => n.id === 'a')!.name = '고친 이름'
    file.data.nodes.push({ ...file.data.nodes[0], id: '', name: '새 작업', slotId: d.board.slotOrder[1], laneId: d.lanes[1].id })
    const r = checkBoardJson(text(file), d)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    assertInvariants(r.data)
    expect(r.data.board.id).toBe(d.board.id)
    expect(r.data.board.createdAt).toBe(d.board.createdAt)
    expect(r.data.lanes.map((l) => l.id)).toEqual(d.lanes.map((l) => l.id))
    expect(r.data.nodes.find((n) => n.id === 'a')!.name).toBe('고친 이름')
    const added = r.data.nodes.find((n) => n.name === '새 작업')!
    expect(added.id).not.toBe('')
  })

  it('문법이 깨지면 줄 번호와 원문 이유를 돌려준다', () => {
    const d = build(['A'], [['a']])
    const r = checkBoardJson('{\n  "board": {\n    "name": "x",,\n  }\n}', d)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.line).toBe(3)
      expect(r.reason).not.toMatch(/\n/)
    }
  })

  it('규칙 위반도 문제가 있는 항목의 줄 번호를 알려 준다', () => {
    const d = build(['A'], [['a'], ['b']])
    const f = exportBoard(d)
    f.data.nodes[1].laneId = 'nope'
    const json = text(f)
    const r = checkBoardJson(json, d)
    expect(r.ok).toBe(false)
    if (r.ok) return
    const expected = json.split('\n').findIndex((l) => l.includes('"laneId": "nope"')) + 1
    expect(r.line).toBe(expected)
    expect(r.reason.startsWith(`${expected}번째 줄: `)).toBe(true)
  })

  it('규칙에 어긋나면 어느 항목이 왜 틀렸는지 알려 준다', () => {
    const d = build(['A'], [['a'], ['b']])
    const reason = (mutate: (f: ReturnType<typeof exportBoard>) => void) => {
      const f = exportBoard(structuredClone(d))
      mutate(f)
      const r = checkBoardJson(text(f), d)
      return r.ok ? '' : r.reason
    }
    expect(reason((f) => (f.data.nodes[1].laneId = 'nope'))).toMatch(/nodes\[1\] "b"의 laneId가 lanes에 없습니다/)
    expect(reason((f) => (f.data.nodes[1].slotId = f.data.nodes[0].slotId))).toMatch(/같은 칸/)
    expect(reason((f) => (f.data.nodes[1].id = f.data.nodes[0].id))).toMatch(/두 번/)
    expect(reason((f) => f.data.lanes.push({ ...f.data.lanes[0], id: 'L2' }))).toMatch(/카테고리 이름 "A"이 두 번/)
    expect(reason((f) => (f.data.nodes[0].tags = ['1', '2', '3', '4', '5', '6']))).toMatch(/태그가 5개를 넘습니다/)
  })
})
