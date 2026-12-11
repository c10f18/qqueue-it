import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createBoardData, createSampleBoard, isCompleted, labelGroupsOf, SAMPLE_BOARD_NAME } from '../domain'
import { assertInvariants } from '../domain/testUtils'
import { QQueueDB } from './db'
import { createDexieRepo } from './repo'
import { seedSampleOnce, type SeedFlag } from './seed'

function memoryFlag(): SeedFlag {
  let done = false
  return { isDone: () => done, markDone: () => (done = true) }
}
const freshRepo = () => createDexieRepo(new QQueueDB(`seed-${crypto.randomUUID()}`))

describe('예시 보드', () => {
  it('보드 규칙을 지키고, 카테고리 3개·완료한 작업·라벨이 들어 있다', () => {
    const d = createSampleBoard()
    assertInvariants(d)
    expect(d.board.name).toBe(SAMPLE_BOARD_NAME)
    expect(d.lanes.map((l) => l.name)).toEqual(['공부', '운동', '휴식'])
    expect(d.board.slotOrder).toHaveLength(5)
    expect(d.nodes).toHaveLength(9)
    expect(d.nodes.filter(isCompleted)).toHaveLength(4)
    const timeGroup = labelGroupsOf(d).find((g) => g.name === '소요 시간')!
    expect(d.nodes.every((n) => n.labels?.[timeGroup.id])).toBe(true)
  })

  it('처음 접속하면 한 번만 넣고, 보드를 모두 지워도 다시 넣지 않는다', async () => {
    const repo = freshRepo()
    const flag = memoryFlag()
    expect(await seedSampleOnce(repo, flag)).toBe(true)
    const [board] = await repo.listBoards()
    expect(board.name).toBe(SAMPLE_BOARD_NAME)

    expect(await seedSampleOnce(repo, flag)).toBe(false)
    expect(await repo.listBoards()).toHaveLength(1)

    await repo.deleteBoard(board.id)
    expect(await seedSampleOnce(repo, flag)).toBe(false)
    expect(await repo.listBoards()).toHaveLength(0)
  })

  it('이미 보드가 있는 사람에게는 넣지 않는다', async () => {
    const repo = freshRepo()
    await repo.saveBoard(createBoardData('내 보드'))
    const flag = memoryFlag()
    expect(await seedSampleOnce(repo, flag)).toBe(false)
    expect((await repo.listBoards()).map((b) => b.name)).toEqual(['내 보드'])
    expect(flag.isDone()).toBe(true)
  })
})
