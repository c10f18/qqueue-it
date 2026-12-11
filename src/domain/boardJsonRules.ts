// 설정의 JSON 탭에서 보여 주고 복사하는 규칙 설명. AI에게 그대로 붙여 넣어도 알아듣도록 쓴다.
// 검사 규칙 자체는 transfer.ts의 readBoard에 있다. 규칙을 바꾸면 이 글도 같이 고친다.

export const BOARD_JSON_RULES = `뀨잇(QQueue It) 보드 JSON 규칙

[전체 구조]
{ "format": "qqueue-it/board", "version": 1, "data": { "board": {...}, "lanes": [...], "slots": [...], "nodes": [...] } }
- data 안의 내용만 줘도 된다. slots는 board.slotOrder로 다시 만들므로 무시된다.

[board]
- name: 보드 이름
- slotOrder: 슬롯 id 배열. 이 순서가 곧 진행 순서다(위에서 아래로). 1개 이상, 같은 id 두 번 불가.
- settings: 그래프·리스트 표시 설정. 모르면 그대로 둔다.
  - settings.percent가 true면 진행도를 %로 쓴다. 아니면 진행도는 0(미완료) 또는 100(완료)만 쓴다.
  - settings.graph.labelGroups: 노드 둘레에 표시할 라벨 그룹 목록 { id, name, ... }. 첫 그룹("name")은 작업 이름이다.

[lanes] 카테고리(열). 1~5개.
- { "id", "name", "order", "active", "color"? }
- name은 비우거나 겹치면 안 된다. order는 왼쪽부터의 순서(0부터). active가 false면 숨긴 카테고리.
- color는 "#rrggbb" 형식.

[nodes] 작업. 한 칸(같은 slotId + 같은 laneId)에는 작업 하나만 둘 수 있다.
- { "id", "slotId", "laneId", "name", "description"?, "icon"?, "color"?, "tags", "labels"?, "progress", "visible", "deadline"?, "linkFilter" }
- slotId는 board.slotOrder에 있는 id, laneId는 lanes에 있는 id여야 한다.
- icon: 이모지 하나(선택).
- tags: 문자열 배열, 최대 5개.
- labels: { "라벨그룹id": "표시할 글자" }. 예: 소요 시간 그룹이면 "30분".
- progress: 0~100. 100이면 완료.
- visible: false면 보기 모드에서 숨긴다.
- deadline: 마감일(epoch 밀리초, 선택).
- linkFilter: 다음 작업과 잇는 방식.
  - { "touched": false, "excludedLaneIds": [] }면 다음 슬롯의 모든 작업과 잇는다(기본).
  - touched가 true면 카테고리마다 가장 가까운 다음 작업과 잇고, excludedLaneIds에 든 카테고리는 잇지 않는다.

[id 규칙]
- 이미 있는 카테고리·슬롯·작업의 id는 바꾸지 않는다.
- 새로 추가하는 카테고리·슬롯은 겹치지 않는 아무 문자열이나 id로 쓴다(예: "slot-new-1").
- 새 작업은 id를 빼도 된다(자동으로 만든다).
- 그래프의 좌표나 화살표는 따로 저장하지 않는다. slotOrder 순서와 카테고리, linkFilter로 정해진다.
`
