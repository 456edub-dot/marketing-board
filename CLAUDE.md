# 마케팅 현황판 — 운영 규칙 (Claude Code용)

456에듀 내신·선행팀의 유튜브 · 메타광고 · 인스타 릴스 콘텐츠 진행상황 현황판.
- 사이트: https://456edub-dot.github.io/marketing-board/ (GitHub Pages, 화면은 `index.html`)
- **데이터: 구글 시트 "마케팅 현황판 데이터"** (spreadsheetId `16KWEbBruPLFv2WufoKFGilM276NuT1h4GNv4DTyQkRs`)
  탭 `contents`(콘텐츠 1행씩) · `log`(활동 로그, 아래로 쌓임) · `meta`(key | value)
- 사이트는 시트에 붙은 앱스 스크립트(`apps-script/Code.gs`, 웹 앱 https://script.google.com/macros/s/AKfycbwfVx83KRvMiffyzxEfgLM-eeLp63aB9dp7rgdTMlJrpVxPW3_fYxv7O1duDCuA-Mk/exec)로 데이터를 읽고, 팀원이 누른
  단계 체크/해제·제목 수정을 저장한다(팀 코드 필요). 1분마다 자동 갱신.
- **진행상황 반영은 Google Sheets 커넥터로 시트를 직접 고친다.** 저장소 커밋은 필요 없다.
  `index.html`·`Code.gs`는 디자인/기능을 바꿔 달라고 할 때만 고친다. `data.json`은 앱스 스크립트 연결 전 임시 데이터(이제 안 씀).
- 팀 코드는 앱스 스크립트 안에만 있다. 저장소에 실제 코드를 넣지 말 것.
- 사이트에서 제목은 '미정'이 들어간 것(예: 신규 광고 A (주제 미정))만 바꿀 수 있고, 정해진 제목은 잠긴다. 채팅 요청으로는 어떤 제목이든 바꿀 수 있다.

## 트리거
사용자가 "마케팅 현황"으로 시작하거나, 팀원 이름 + 콘텐츠 줄임말 + 단계 + 상태로 말하면 이 데이터를 수정한다.
기본 공식: `[누가] [어떤 콘텐츠] [무슨 단계] [상태]` — 예) "선우 고1자퇴 대본 초안 완료"

## 시트 구조 (모든 칸은 일반 텍스트)
- `contents` 열: id | title | aliases | channel | owners | status | reason | start | due | dueKind | dueTime |
  reserved | uploadedAt | link | metrics | metricsNote | order | stages
  - aliases·owners: JSON 배열 `["28입시변화","입시변화"]` (aliases[0]이 대표 줄임말)
  - stages: JSON `{"기획":"done","편집":"done"}` — 값은 'done'(체크)뿐, 안 한 단계는 키 없음. 'doing'(진행 중)은 쓰지 않는다 · metrics: JSON `{"조회수":1240}`
  - channel: yt|meta|reels|none · status: active|hold|cancel|uploaded · reserved: TRUE 또는 빈칸
  - 날짜는 모두 YYYY-MM-DD 텍스트, dueKind: 업로드|예약발행, dueTime 예: 오후 8시
- `log` 열: date | at | who | text | undone — at은 'YYYY-MM-DDTHH:MM:SS.mmm+09:00'(한국시간). 새 줄은 맨 아래에 추가.
  who: '선우'·'진성·현진'·'팀'·'Claude'(채팅 반영) 등. 사이트에서 누른 건 누른 사람 이름.
- `meta` key: channels(JSON, 채널별 단계 이름) · members(JSON) · leader · teamStart · stagesTemp(true/false) ·
  summary(비우면 자동 요약) · events(JSON [{date,kind,text}]) · updatedAt · teamName

## 처리 순서
1. `get_values`로 `contents!A1:R`·`meta!A1:B`를 읽어 최신 상태를 확인한다(팀원이 사이트에서 바꿨을 수 있음).
2. 누가 · 어떤 콘텐츠 · 무슨 단계 · 상태를 aliases로 매칭한다. 애매하면 **반영 전에 질문**한다
   (예: "진호 광고 완료" → 메타광고 4건 중 어느 건지).
3. 해당 행의 칸만 `update_values`로 고친다(stages는 읽은 JSON에 한 단계만 바꿔 다시 씀).
   `log`에 1줄 `append_values`, `meta`의 updatedAt 갱신. 숫자·날짜도 문자열로 보낸다.
4. 다시 읽어 확인한 뒤, 채팅에 현재 현황표 + 사이트 주소를 보낸다(사이트는 1분 안에 반영).

## 상태 말
- 완료·끝·다 함 → 'done'(체크) / 체크 해제·안 됨 → 해당 키 삭제
- 진행 중·작성 중·시작 같은 말은 단계 체크를 바꾸지 않는다(체크만 사용). 필요하면 log에만 기록
- 보류 → status 'hold' + reason / 취소 → status 'cancel' + reason (항목은 지우지 않음)
- 날짜를 안 쓰면 오늘. "어제", "12/16" 등은 그 날짜로 log.date 기록.
- 업로드 완료 + 링크 → 마지막 단계 done, status 'uploaded', uploadedAt, link.
- 예약 완료 → reserved true (+ dueTime). 일정 변경 → due 변경.
- 채널 정하기 → channel 변경(같은 이름의 단계 상태는 유지).
- 단계 목록 정하기 → meta.channels.*.stages 수정 + 각 contents.stages 키 이름 변경, stagesTemp false.
- 새 콘텐츠 → contents 맨 아래 행 추가(id는 짧은 영문, aliases 함께 정함, stages는 `{}`).
- 되돌리기("방금 ~ 취소해줘") → 해당 log 문장을 보고 이전 값으로 복원하고, 그 log 행의 undone을 TRUE로.
- 로그는 지우지 않는다.

## 현재 단계 목록 (meta.channels)
- 유튜브: 기획 · 대본 초안 · 최종 대본 · 인트로 · 촬영·녹음 · 편집 · 썸네일 · 업로드
- 메타광고: 기획 · 카피·대본 · 촬영 · 편집 · 광고 등록
- 인스타 릴스: 기획 · 대본 · 촬영 · 편집 · 업로드

## 줄임말 (현재)
28입시변화·입시변화·유튜브1 / 티어리스트·유튜브2 / 수학내신·메타1 / 온오프선행·메타2 / 메타3 / 메타4 /
고1자퇴 / 수행평가 / 선행복습 / 선행N가지 — 최신 목록은 시트 contents의 aliases가 기준.

## 앱스 스크립트를 고칠 때
`apps-script/Code.gs`를 고친 뒤 사용자에게: 시트 → 확장 프로그램 → Apps Script에 붙여넣기(팀 코드 줄은 유지) →
배포 → 배포 관리 → 연필(수정) → 버전 "새 버전" → 배포. 웹 앱 주소는 그대로 유지된다.
