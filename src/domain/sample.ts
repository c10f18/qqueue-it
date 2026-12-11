// 처음 접속한 사람에게 보여 줄 예시 보드. 주요 기능(카테고리 색, 슬롯 순서, 완료, 아이콘, 태그, 라벨)을 한눈에 볼 수 있게 채운다.

import { draft, insertSlotAfter } from './core'
import { createBoardData } from './board'
import { addLabelGroup, setNodeLabel, updateLabelGroup } from './labels'
import { addLane, renameLane, setLaneColor } from './lanes'
import { createNode, updateNode } from './nodes'
import type { BoardData } from './types'

export const SAMPLE_BOARD_NAME = '예시: 주말 공부·운동 계획'

/** 카테고리 이름과 색. 첫 번째는 새 보드의 기본 카테고리 이름을 바꿔 쓴다. */
const LANES = [
  { name: '공부', color: '#3b7dd8' },
  { name: '운동', color: '#35b37a' },
  { name: '휴식', color: '#e2703a' },
] as const
type LaneName = (typeof LANES)[number]['name']

interface SampleTask {
  lane: LaneName
  name: string
  icon: string
  /** 라벨 "소요 시간" */
  time: string
  done?: boolean
  tags?: string[]
}

/** 슬롯(위에서부터 순서) × 그 슬롯에 놓을 작업: 토요일 오전부터 일요일 오후까지 */
const SLOTS: SampleTask[][] = [
  [
    { lane: '공부', name: '영어 단어 30개', icon: '📚', time: '20분', done: true, tags: ['토요일'] },
    { lane: '운동', name: '아침 스트레칭', icon: '🌱', time: '15분', done: true, tags: ['토요일'] },
  ],
  [
    { lane: '공부', name: '알고리즘 2문제', icon: '💻', time: '1시간', done: true, tags: ['토요일'] },
    { lane: '휴식', name: '점심 산책', icon: '🚶', time: '40분', done: true, tags: ['토요일'] },
  ],
  [
    { lane: '공부', name: '강의 1편 듣기', icon: '🎧', time: '1시간', tags: ['토요일'] },
    { lane: '운동', name: '러닝 5km', icon: '🏃', time: '40분', tags: ['토요일'] },
  ],
  [
    { lane: '운동', name: '헬스 상체', icon: '🔥', time: '1시간', tags: ['일요일'] },
    { lane: '휴식', name: '브런치', icon: '☕', time: '1시간', tags: ['일요일'] },
  ],
  [{ lane: '공부', name: '주간 복습 정리', icon: '📝', time: '1시간 30분', tags: ['일요일'] }],
]

export function createSampleBoard(): BoardData {
  let d = createBoardData(SAMPLE_BOARD_NAME)

  // 카테고리: 기본 카테고리의 이름을 첫 카테고리로 바꾸고 나머지를 더한다.
  const laneIds = {} as Record<LaneName, string>
  LANES.forEach((lane, i) => {
    if (i === 0) {
      laneIds[lane.name] = d.lanes[0].id
      d = renameLane(d, d.lanes[0].id, lane.name).data
    } else {
      const r = addLane(d, lane.name)
      d = r.data
      laneIds[lane.name] = r.id!
    }
    d = setLaneColor(d, laneIds[lane.name], lane.color).data
  })

  // 라벨 그룹: 작업 위쪽에 "소요 시간"
  const label = addLabelGroup(d)
  d = updateLabelGroup(label.data, label.id!, { name: '소요 시간' }).data

  // 새 보드에 기본으로 들어 있는 빈 작업은 첫 슬롯의 첫 카테고리 칸에 있으므로, 그 칸의 작업으로 쓴다.
  const firstNodeId = d.nodes[0].id
  let lastSlotId = d.board.slotOrder[0]
  SLOTS.forEach((tasks, slotIndex) => {
    if (slotIndex > 0) {
      d = draft(d)
      lastSlotId = insertSlotAfter(d, lastSlotId)
    }
    for (const task of tasks) {
      let nodeId: string
      if (slotIndex === 0 && task.lane === LANES[0].name) nodeId = firstNodeId
      else {
        const r = createNode(d, lastSlotId, laneIds[task.lane])
        d = r.data
        nodeId = r.id!
      }
      d = updateNode(d, nodeId, {
        name: task.name,
        icon: task.icon,
        tags: task.tags ?? [],
        progress: task.done ? 100 : 0,
      }).data
      d = setNodeLabel(d, nodeId, label.id!, task.time).data
    }
  })
  return d
}
