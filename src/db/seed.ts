// 처음 접속했을 때 예시 보드를 한 번만 넣는다.
// 한 번 넣었거나(또는 이미 보드가 있는 사람이면) 표시를 남겨, 보드를 모두 지워도 다시 생기지 않게 한다.

import { createSampleBoard } from '../domain'
import type { BoardRepo } from './repo'

/** "예시 보드를 이미 넣었는지"를 기억하는 곳 */
export interface SeedFlag {
  isDone(): boolean
  markDone(): void
}

/** 예시 보드를 넣었으면 true */
export async function seedSampleOnce(repo: BoardRepo, flag: SeedFlag): Promise<boolean> {
  if (flag.isDone()) return false
  const empty = (await repo.listBoards()).length === 0
  if (empty) await repo.saveBoard(createSampleBoard())
  flag.markDone()
  return empty
}

const FLAG_KEY = 'qqueue.sampleSeeded'

/** 브라우저 저장소에 표시를 남긴다. 저장소를 못 쓰면 넣지 않은 것으로 치지 않고, 넣은 것으로 친다(되풀이해 생기지 않게). */
export const browserSeedFlag: SeedFlag = {
  isDone() {
    try {
      return localStorage.getItem(FLAG_KEY) === '1'
    } catch {
      return true
    }
  },
  markDone() {
    try {
      localStorage.setItem(FLAG_KEY, '1')
    } catch {
      // 기억하지 못해도 보드는 이미 들어갔다.
    }
  },
}
