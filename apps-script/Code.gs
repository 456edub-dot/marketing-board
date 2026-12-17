/** @OnlyCurrentDoc */
// 마케팅 현황판 — 데이터 창구 (구글 시트 "마케팅 현황판 데이터"에 붙이는 앱스 스크립트)
// 현황판 사이트가 이 주소로 데이터를 읽고, 팀원이 누른 체크·제목·담당·일정·추가를 저장합니다.

// ▼▼▼ 팀 코드: 아래 줄의 따옴표 안만 지금 쓰는 팀 코드로 바꾸세요 (예: '4567') ▼▼▼
const TEAM_CODE = '여기에-팀코드';
// ▲▲▲ 이 아래로는 고칠 필요 없습니다 ▲▲▲

const VERSION = 2;
const TZ = 'Asia/Seoul';
const JSON_COLS = ['aliases', 'owners', 'stages', 'metrics', 'doneAt', 'data'];
const CH_ORDER = ['yt', 'meta', 'reels'];
const CH_NAME = { yt: '유튜브', meta: '메타광고', reels: '인스타 릴스' };
const WD = '일월화수목금토';

function doGet() {
  const ss = SpreadsheetApp.getActive();
  if (needFreeze_(ss)) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(10000)) {
      try { freeze_(ss); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
    }
  }
  return out_({ ok: true, v: VERSION, data: readAll_() });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, v: VERSION, error: 'bad_request' }); }
  const codeOk = TEAM_CODE !== '여기에-팀코드' && String(b.code || '') === TEAM_CODE;
  if (b.action === 'check') return out_({ ok: codeOk, v: VERSION, error: codeOk ? '' : 'bad_code' });
  if (!codeOk) return fail_('bad_code');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return fail_('busy');
  try {
    const ss = SpreadsheetApp.getActive();
    freeze_(ss);  // 주가 바뀌었으면 지난주 기록부터 고정
    const sh = ss.getSheetByName('contents');
    const rows = sh.getDataRange().getValues();
    const H = rows[0].map(function (h) { return String(h).trim(); });
    const col = function (n) {
      let i = H.indexOf(n);
      if (i < 0) { i = H.length; H.push(n); setText_(sh.getRange(1, i + 1), n); }
      return i;
    };
    const now = new Date();
    const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
    const stamp = Utilities.formatDate(now, TZ, "yyyy-MM-dd'T'HH:mm:ss") + '+09:00';
    const channels = parse_(metaValue_(ss, 'channels'), {}) || {};
    const memberNames = (parse_(metaValue_(ss, 'members'), []) || []).map(function (m) { return m && m.name; });
    const cleanOwners = function (a) {
      a = Array.isArray(a) ? a.map(String) : [];
      return memberNames.filter(function (n) { return a.indexOf(n) >= 0; });
    };
    const cleanTitle = function (t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80); };
    let text;

    if (b.action === 'add') {
      const ch = String(b.channel || '');
      if (!channels[ch] || CH_ORDER.indexOf(ch) < 0) return fail_('bad_request');
      const t = cleanTitle(b.title);
      if (!t) return fail_('empty');
      const ow = cleanOwners(b.owners);
      let id = String(b.id || '');
      const ids = rows.slice(1).map(function (x) { return String(x[col('id')]).trim(); });
      if (!/^[a-z0-9]{4,24}$/.test(id) || ids.indexOf(id) >= 0) id = 'n' + now.getTime().toString(36);
      let ord = 0;
      rows.slice(1).forEach(function (x) {
        if (String(x[col('channel')]).trim() === ch) ord = Math.max(ord, Number(x[col('order')]) || 0);
      });
      const v = { id: id, title: t, aliases: JSON.stringify([t.replace(/\s+/g, '')]), channel: ch, owners: JSON.stringify(ow),
        status: 'active', start: today, order: String(ord + 1), stages: '{}', doneAt: '{}' };
      Object.keys(v).forEach(col);
      const line = H.map(function (h) { return v[h] === undefined ? '' : safe_(v[h]); });
      const rg = sh.getRange(sh.getLastRow() + 1, 1, 1, H.length);
      rg.setNumberFormat('@');
      rg.setValues([line]);
      text = CH_NAME[ch] + ' 새 콘텐츠 추가: ' + t + (ow.length ? ' (담당 ' + ow.join('·') + ')' : '');
    } else {
      const r = rows.findIndex(function (x, i) { return i > 0 && String(x[col('id')]).trim() === String(b.id); });
      if (r < 1) return fail_('not_found');
      const get = function (n) { const i = col(n); return i < rows[r].length ? cell_(rows[r][i]) : ''; };
      const set = function (n, v) { setText_(sh.getRange(r + 1, col(n) + 1), v); };
      const title = String(get('title'));

      if (b.action === 'toggle') {
        const stage = String(b.stage || '').slice(0, 40);
        if (!stage) return fail_('bad_request');
        const st = parse_(get('stages'), {}) || {};
        const at = parse_(get('doneAt'), {}) || {};
        const wasDone = st[stage] === 'done';
        if (wasDone) { delete st[stage]; delete at[stage]; } else { st[stage] = 'done'; at[stage] = stamp; }
        set('stages', JSON.stringify(st));
        set('doneAt', JSON.stringify(at));
        text = title + ' — ' + stage + (wasDone ? ' 체크 해제' : ' 완료 ✓');
        // 모든 단계가 체크되면 완료(uploaded), 하나라도 풀리면 다시 진행(active)
        const list = channels[String(get('channel'))] && channels[String(get('channel'))].stages;
        const status = String(get('status'));
        if (Array.isArray(list) && list.length && status !== 'cancel') {
          const all = list.every(function (k) { return st[k] === 'done'; });
          if (all && status !== 'uploaded') {
            set('status', 'uploaded'); set('uploadedAt', today);
            text += ' · 모든 단계 완료 → 완료 페이지로 이동';
          } else if (!all && status === 'uploaded') {
            set('status', 'active'); set('uploadedAt', '');
            text += ' · 진행 매트릭스로 되돌림';
          }
        }
      } else if (b.action === 'title') {
        const t = cleanTitle(b.title);
        if (!t) return fail_('empty');
        if (t === title) return out_({ ok: true, v: VERSION, data: readAll_() });
        set('title', t);
        text = '제목 변경: ' + title + ' → ' + t;
      } else if (b.action === 'owners') {
        const before = parse_(get('owners'), []) || [];
        const ow = cleanOwners(b.owners);
        if (ow.join('|') === before.join('|')) return out_({ ok: true, v: VERSION, data: readAll_() });
        set('owners', JSON.stringify(ow));
        text = title + ' — 담당 변경: ' + (before.join('·') || '없음') + ' → ' + (ow.join('·') || '없음');
      } else if (b.action === 'due') {
        const due = String(b.due || '');
        if (due && !isDate_(due)) return fail_('bad_request');
        const before = String(get('due'));
        if (due === before) return out_({ ok: true, v: VERSION, data: readAll_() });
        set('due', due);
        if (due && !String(get('dueKind'))) set('dueKind', '업로드');
        text = title + ' — 일정 ' + (!due ? '삭제 (' + md_(before) + ')' : before ? '변경: ' + md_(before) + ' → ' + md_(due) : '지정: ' + md_(due));
      } else {
        return fail_('bad_action');
      }
    }

    const who = memberNames.indexOf(b.who) >= 0 ? b.who : '현황판';
    const log = ss.getSheetByName('log');
    const rg = log.getRange(log.getLastRow() + 1, 1, 1, 5);
    rg.setNumberFormat('@');
    rg.setValues([[today, Utilities.formatDate(now, TZ, "yyyy-MM-dd'T'HH:mm:ss.SSS") + '+09:00', who, safe_(text), '']]);
    setMeta_(ss, 'updatedAt', stamp);
    SpreadsheetApp.flush();
    return out_({ ok: true, v: VERSION, data: readAll_() });
  } finally {
    lock.releaseLock();
  }
}

// ── 주간 기록: 월~일을 1주로 보고, 주가 끝나면 그 주의 담당자별 현황을 weekly 탭에 고정 저장 ──
function lastWeek_(ss) {
  const sh = ss.getSheetByName('weekly');
  let last = '';
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
      const w = String(cell_(r[0]));
      if (isDate_(w) && w > last) last = w;
    });
  }
  return last;
}

function nextFreeze_(ss) {
  const thisW = monday_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'));
  const last = lastWeek_(ss);
  const from = String(metaValue_(ss, 'weeklyFrom') || '');
  const w = last ? addDays_(last, 7) : (isDate_(from) ? monday_(from) : thisW);
  return w < thisW ? w : '';
}

function needFreeze_(ss) { return nextFreeze_(ss) !== ''; }

function freeze_(ss) {
  let w = nextFreeze_(ss);
  if (!w) return;
  const thisW = monday_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'));
  let sh = ss.getSheetByName('weekly');
  if (!sh) {
    sh = ss.insertSheet('weekly');
    const h = sh.getRange(1, 1, 1, 5);
    h.setNumberFormat('@');
    h.setValues([['week', 'from', 'to', 'savedAt', 'data']]);
  }
  const all = readAll_();
  const saved = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss") + '+09:00';
  for (let i = 0; i < 26 && w < thisW; i++, w = addDays_(w, 7)) {
    const to = addDays_(w, 6);
    const rg = sh.getRange(sh.getLastRow() + 1, 1, 1, 5);
    rg.setNumberFormat('@');
    rg.setValues([[w, w, to, saved, JSON.stringify(weekSum_(w, to, all.contents, all.meta))]]);
  }
}

// 사이트(index.html)의 weekSum과 같은 계산 — 한쪽을 고치면 다른 쪽도 같이 고칠 것
function weekSum_(from, to, contents, meta) {
  const chs = (meta && meta.channels) || {};
  const ms = Array.isArray(meta && meta.members) ? meta.members : [];
  const inW = function (s) { s = String(s || '').slice(0, 10); return s >= from && s <= to; };
  const list = contents.filter(function (c) { return CH_ORDER.indexOf(c.channel) >= 0 && c.status !== 'cancel'; })
    .sort(function (a, b) { return CH_ORDER.indexOf(a.channel) - CH_ORDER.indexOf(b.channel) || (a.order || 99) - (b.order || 99); });
  return { from: from, to: to, members: ms.map(function (m) {
    const items = [], idle = [];
    let n = 0;
    list.forEach(function (c) {
      const stg = chs[c.channel] && chs[c.channel].stages;
      if (!Array.isArray(stg) || !stg.length) return;
      if ((Array.isArray(c.owners) ? c.owners : []).indexOf(m.name) < 0) return;
      const st = c.stages || {}, at = c.doneAt || {};
      const did = stg.filter(function (k) { return st[k] === 'done' && inW(at[k]); });
      const cnt = stg.filter(function (k) { return st[k] === 'done'; }).length;
      const all = cnt === stg.length;
      if (did.length) { n += did.length; items.push({ title: c.title, ch: c.channel, stages: did, p: [cnt, stg.length], done: all }); }
      else if (!all && c.status !== 'hold') idle.push(c.title);
    });
    return { name: m.name, color: m.color, leader: !!m.leader, n: n, items: items, idle: idle };
  }) };
}

function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)); }
function addDays_(s, n) { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function monday_(s) { const d = new Date(s + 'T00:00:00Z'); return addDays_(s, -((d.getUTCDay() + 6) % 7)); }
function md_(s) {
  if (!isDate_(s)) return String(s);
  const d = new Date(s + 'T00:00:00Z');
  return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + WD[d.getUTCDay()] + ')';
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
  const wk = ss.getSheetByName('weekly');
  return { meta: meta, contents: table_(ss.getSheetByName('contents')), log: table_(ss.getSheetByName('log')), weekly: wk ? table_(wk) : [] };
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

function fail_(error) { return out_({ ok: false, v: VERSION, error: error }); }

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
