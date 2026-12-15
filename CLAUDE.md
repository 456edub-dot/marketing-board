# 마케팅 현황판 — 운영 규칙 (Claude Code용)

456에듀 내신·선행팀의 유튜브 · 메타광고 · 인스타 릴스 콘텐츠 진행상황 현황판.
GitHub Pages로 공개되는 정적 사이트이고, 화면은 `index.html`, 데이터는 `data.json` 하나다.
페이지는 1분마다 `data.json`을 다시 읽으므로 **진행상황 반영은 data.json만 고쳐서 커밋·푸시**한다.
`index.html`은 디자인을 바꿔 달라고 할 때만 고친다.

## 트리거
사용자가 "마케팅 현황"으로 시작하거나, 팀원 이름 + 콘텐츠 줄임말 + 단계 + 상태로 말하면 이 데이터를 수정한다.
기본 공식: `[누가] [어떤 콘텐츠] [무슨 단계] [상태]` — 예) "선우 고1자퇴 대본 초안 완료"

## data.json 구조
- `meta`: teamStart, leader, stagesTemp(임시 단계 표시), members[{name,color,leader}],
  channels.{yt|meta|reels}.stages(단계 이름 배열), summary(비우면 자동 요약), events[{date,kind,text}], updatedAt
- `contents[]`: id, title, aliases(줄임말, [0]이 대표), channel(yt|meta|reels|none), owners[],
  stages{단계명:'done'|'doing'}(대기는 키 생략), status(active|hold|cancel|uploaded), reason(보류·취소 사유),
  start(착수일), due(업로드 목표일), dueKind('업로드'|'예약발행'), dueTime('오후 8시'), reserved(예약 완료),
  uploadedAt, link(https), metrics{조회수:1240,...}, metricsNote, order
- `log[]`: id, date(YYYY-MM-DD 한국 날짜), at('YYYY-MM-DDTHH:MM:SS+09:00' 한국시간 고정), who('선우'·'진성·현진'·'팀'), text, undone(bool)
- 날짜는 모두 YYYY-MM-DD.

## 처리 순서
1. 먼저 `git pull`로 최신 data.json을 받는다.
2. 누가 · 어떤 콘텐츠 · 무슨 단계 · 상태를 aliases로 매칭한다. 애매하면 **반영 전에 질문**한다
   (예: "진호 광고 완료" → 메타광고 4건 중 어느 건지).
3. 해당 contents 항목 수정 + log 맨 앞에 1건 추가 + meta.updatedAt 갱신.
4. `python3 -m json.tool data.json` 로 JSON 검사 → 커밋 → 푸시. 커밋 메시지는 로그 문장과 같게.
5. 채팅에 현재 현황표 + 사이트 주소를 보낸다. 반영은 푸시 후 1~2분 걸린다고 알린다.

## 상태 말
- 완료·끝·다 함 → 'done' / 진행 중·작성 중·하는 중·시작 → 'doing'
- 보류 → status 'hold' + reason / 취소 → status 'cancel' + reason (항목은 지우지 않음)
- 날짜를 안 쓰면 오늘. "어제", "12/16" 등은 그 날짜로 log.date 기록.
- 업로드 완료 + 링크 → 마지막 단계 done, status 'uploaded', uploadedAt, link.
- 예약 완료 → reserved true (+ dueTime). 일정 변경 → due 변경.
- 채널 정하기 → channel 변경(같은 이름의 단계 상태는 유지).
- 단계 목록 정하기 → meta.channels.*.stages 수정 + 각 contents.stages 키 이름 변경, stagesTemp false.
- 새 콘텐츠 → contents에 추가(id는 짧은 영문, aliases 함께 정함).
- 되돌리기("방금 ~ 취소해줘") → git 기록에서 이전 값을 찾아 복원하고, 해당 log에 undone:true.
- 로그는 지우지 않는다.

## 줄임말 (현재)
28입시변화·입시변화·유튜브1 / 티어리스트·유튜브2 / 수학내신·메타1 / 온오프선행·메타2 / 메타3 / 메타4 /
고1자퇴 / 수행평가 / 선행복습 / 선행N가지 — 최신 목록은 data.json의 aliases가 기준.
