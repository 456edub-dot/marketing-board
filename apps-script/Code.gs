/** @OnlyCurrentDoc */
// 마케팅 현황판 — 데이터 창구 (구글 시트 "마케팅 현황판 데이터"에 붙이는 앱스 스크립트)
// 현황판 사이트가 이 주소로 데이터를 읽고, 팀원이 누른 체크·제목 수정을 저장합니다.

// ▼ 팀 코드: 따옴표 안을 팀원끼리 쓸 코드로 바꾸세요 (예: '4567')
const TEAM_CODE = '여기에-팀코드';

const TZ = 'Asia/Seoul';
const JSON_COLS = ['aliases', 'owners', 'stages', 'metrics'];

function doGet() {
  return out_({ ok: true, data: readAll_() });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad_request' }); }
  const codeOk = TEAM_CODE !== '여기에-팀코드' && String(b.code || '') === TEAM_CODE;
  if (b.action === 'check') return out_({ ok: codeOk, error: codeOk ? '' : 'bad_code' });
  if (!codeOk) return out_({ ok: false, error: 'bad_code' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return out_({ ok: false, error: 'busy' });
  try {
    const ss = SpreadsheetApp.getActive();
    const sh = ss.getSheetByName('contents');
    const rows = sh.getDataRange().getValues();
    const H = rows[0].map(function (h) { return String(h).trim(); });
    const col = function (n) { return H.indexOf(n); };
    const r = rows.findIndex(function (x, i) { return i > 0 && String(x[col('id')]).trim() === String(b.id); });
    if (r < 1) return out_({ ok: false, error: 'not_found' });
    const title = String(rows[r][col('title')]);
    let text;

    if (b.action === 'toggle') {
      const stage = String(b.stage || '').slice(0, 40);
      if (!stage) return out_({ ok: false, error: 'bad_request' });
      const st = parse_(cell_(rows[r][col('stages')]), {}) || {};
      const wasDone = st[stage] === 'done';
      if (wasDone) delete st[stage]; else st[stage] = 'done';
      setText_(sh.getRange(r + 1, col('stages') + 1), JSON.stringify(st));
      text = title + ' — ' + stage + (wasDone ? ' 체크 해제' : ' 완료 ✓');
    } else if (b.action === 'title') {
      if (!/미정/.test(title)) return out_({ ok: false, error: 'locked' });  // 정해진 제목은 잠금
      const t = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!t) return out_({ ok: false, error: 'empty' });
      if (t === title) return out_({ ok: true, data: readAll_() });
      setText_(sh.getRange(r + 1, col('title') + 1), t);
      text = '제목 변경: ' + title + ' → ' + t;
    } else {
      return out_({ ok: false, error: 'bad_action' });
    }

    const now = new Date();
    const members = (parse_(metaValue_(ss, 'members'), []) || []).map(function (m) { return m && m.name; });
    const who = members.indexOf(b.who) >= 0 ? b.who : '현황판';
    const log = ss.getSheetByName('log');
    const rg = log.getRange(log.getLastRow() + 1, 1, 1, 5);
    rg.setNumberFormat('@');
    rg.setValues([[
      Utilities.formatDate(now, TZ, 'yyyy-MM-dd'),
      Utilities.formatDate(now, TZ, "yyyy-MM-dd'T'HH:mm:ss.SSS") + '+09:00',
      who, safe_(text), ''
    ]]);
    setMeta_(ss, 'updatedAt', Utilities.formatDate(now, TZ, "yyyy-MM-dd'T'HH:mm:ss") + '+09:00');
    SpreadsheetApp.flush();
    return out_({ ok: true, data: readAll_() });
  } finally {
    lock.releaseLock();
  }
}

function readAll_() {
  const ss = SpreadsheetApp.getActive();
  const meta = {};
  ss.getSheetByName('meta').getDataRange().getValues().forEach(function (r, i) {
    const k = String(r[0] || '').trim();
    if (i === 0 || !k) return;
    const v = cell_(r[1]);
    meta[k] = parse_(v, v);
  });
  return { meta: meta, contents: table_(ss.getSheetByName('contents')), log: table_(ss.getSheetByName('log')) };
}

function table_(sh) {
  const v = sh.getDataRange().getValues();
  const H = v[0].map(function (h) { return String(h).trim(); });
  return v.slice(1).filter(function (r) { return String(r[0]).trim() !== ''; }).map(function (r) {
    const o = {};
    H.forEach(function (h, i) {
      if (!h) return;
      let x = cell_(r[i]);
      if (x === '') return;
      if (JSON_COLS.indexOf(h) >= 0) { x = parse_(x, null); if (x === null) return; }
      else if (h === 'reserved' || h === 'undone') x = (x === true || String(x).toUpperCase() === 'TRUE');
      else if (h === 'order') x = Number(x);
      o[h] = x;
    });
    return o;
  });
}

function metaValue_(ss, key) {
  const v = ss.getSheetByName('meta').getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]).trim() === key) return cell_(v[i][1]);
  return '';
}

function setMeta_(ss, key, value) {
  const sh = ss.getSheetByName('meta');
  const v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]).trim() === key) { setText_(sh.getRange(i + 1, 2), value); return; }
  }
  const rg = sh.getRange(sh.getLastRow() + 1, 1, 1, 2);
  rg.setNumberFormat('@');
  rg.setValues([[key, safe_(value)]]);
}

function setText_(range, value) {
  range.setNumberFormat('@');
  range.setValue(safe_(value));
}

// = + - @ 로 시작하는 글자가 수식으로 바뀌지 않게 막음
function safe_(s) {
  s = String(s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function cell_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, TZ, 'yyyy-MM-dd');
  return typeof x === 'string' ? x.trim() : x;
}

function parse_(s, fallback) {
  if (typeof s !== 'string') return s === '' ? fallback : s;
  if (s === '') return fallback;
  try { return JSON.parse(s); } catch (e) { return fallback; }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
