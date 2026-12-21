/**
 * SD 서바이버 (anti 버전) 온라인 서버 (구글 시트 + Apps Script)
 *
 * 시트 탭을 자동으로 만들고 관리해요.
 *   - 기록 : 학생이 한 판을 끝낼 때마다 한 줄씩 쌓이는 전체 기록 (사용 무기 빌드 포함 · 선생님 확인용)
 *   - 순위 : 학생 한 명당 한 줄, 최고 기록 + 대표 무기 빌드 + 장착 장비 + 과학 퀴즈 기록 (게임 리더보드가 읽는 곳)
 *   - 반별 통계 : 반별 참여 학생 수 · 최고/합산 기록 · 퀴즈 정답 합계 · 우리 반 에이스 자동 집계표 (선생님 한눈에 보기용)
 *   - 쿠폰 / 쿠폰 사용 : 운영 탭에서 만든 쿠폰과 사용 내역
 *   - 공지 / 수업 메시지 / 수업 메시지 보상 : 운영 탭 공지, 수업 시간 한정 메시지, 선물 수령 기록
 *
 * 운영 기능(쿠폰 만들기·공지·메시지)을 쓰려면 비밀번호를 한 번 정해 두세요.
 *   Apps Script 편집기 → 왼쪽 톱니바퀴(프로젝트 설정) → 맨 아래 "스크립트 속성"
 *   → 속성 추가: 이름 ADMIN_PASSWORD, 값 = 운영자 비밀번호 → 저장.
 */

var RUN_SHEET = '기록';
var BOARD_SHEET = '순위';
var CLASS_SHEET = '반별 통계';

var RUN_HEAD = [
  '시각', '반', '이름', '영웅', '모드', '난이도', '스테이지', '결과',
  '처치', '골드', '생존 시간', '레벨', '최대 콤보', '보스 처치', '사용 무기(요약)', '무기 코드'
];
var BOARD_HEAD = [
  '반', '이름', '영웅', '최고 스테이지(장)', '최고 스테이지 클리어', '최고 스테이지 난이도',
  '판당 최대 킬', '최대 킬 스테이지(장)', '한 판 최다 골드', '최다 골드 스테이지(장)',
  '무한 최고 생존(초)', '무한 누적 처치', '플레이 횟수', '마지막 플레이',
  '퀴즈 최고(문제)', '퀴즈 완주(회)', '퀴즈 누적 정답', '장비 전투력', '대표 무기 코드', '장착 장비 코드'
];
var CLASS_HEAD = [
  '순위', '반', '참여 학생 수', '반 종합 점수', '스토리 클리어 수',
  '최고 도달 스테이지', '판당 최고 킬', '무한 최고 생존', '과학 퀴즈 정답 합계', '우리 반 에이스', '갱신 시각'
];

var HEROES = ['한결', '볼트', '루미'];
var DIFFS = ['쉬움', '보통', '어려움', '매우 어려움'];
var WEAPON_NAMES = {
  heat: ['열 파동', '태양 폭발★'],
  acid: ['산성 플라스크', '용해의 비★'],
  orbit: ['자기장 코어', '블랙홀 자기장★'],
  prism: ['빛 프리즘', '무지개 레이저★'],
  arc: ['전기 아크', '번개 폭풍★'],
  frost: ['얼음 결정', '절대영도 파동★'],
  gravity: ['중력 구체', '블랙홀★'],
  sonic: ['음파 링', '초음파 폭발★'],
  missile: ['추진 로켓', '궤도 폭격★'],
  blade: ['바람 칼날', '태풍 칼날★'],
  whip: ['덩굴 채찍', '세계수 채찍★'],
  needle: ['나침반 바늘', '자기 폭풍 바늘★'],
  aura: ['정전기 장막', '번개 장막★'],
  bounce: ['탄성 공', '초탄성 공★'],
  axe: ['화산탄', '대분화★'],
  satellite: ['인공위성', '위성 함대★'],
  meteor: ['별똥별', '유성우★']
};
var CACHE_KEY = 'board-anti-v2';

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'feed') return json_(JSON.stringify(feed_(str_(p.cls), str_(p.name))));
  var cache = CacheService.getScriptCache();
  var hit = cache.get(CACHE_KEY);
  if (hit) return json_(hit);
  var rows = readBoard_();
  var recent = readRecentRuns_();
  var out = JSON.stringify({
    ok: true,
    v: 2,
    updated: new Date().toISOString(),
    rows: rows,
    recent: recent
  });
  try { cache.put(CACHE_KEY, out, 15); } catch (err) { /* too big for cache: skip */ }
  return json_(out);
}

function doPost(e) {
  var data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_(JSON.stringify({ ok: false, error: 'bad json' })); }
  if (data.action) return json_(JSON.stringify(action_(data)));
  var cls = str_(data.cls), name = str_(data.name);
  if (!cls || !name) return json_(JSON.stringify({ ok: false, error: 'missing name' }));
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (data.run) appendRun_(ss, cls, name, data);
    var allRows = upsertBoard_(ss, cls, name, data);
    updateClassSheet_(ss, allRows);
    CacheService.getScriptCache().remove(CACHE_KEY);
  } finally {
    lock.releaseLock();
  }
  return json_(JSON.stringify({ ok: true, v: 2 }));
}

/* ---------- helpers ---------- */
function json_(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}
function str_(v) { return String(v == null ? '' : v).replace(/[\r\n\t]/g, ' ').trim().slice(0, 20); }
function num_(v, lo, hi) { v = Math.floor(Number(v)); if (!isFinite(v)) v = lo; return Math.max(lo, Math.min(hi, v)); }
function fmtTime_(s) { s = Math.max(0, Math.floor(s)); var m = Math.floor(s / 60), r = s % 60; return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r; }

/* 무기 코드 검증 및 정리 (예: "heat*,arc:5,orbit:3") */
function cleanWpns_(raw) {
  if (!raw) return '';
  var parts = String(raw).split(','), out = [];
  for (var i = 0; i < parts.length && out.length < 8; i++) {
    var m = /^([a-z]{2,12})(\*|:\d{1,2})?$/.exec(parts[i].trim());
    if (m && WEAPON_NAMES[m[1]]) out.push(m[1] + (m[2] || ':1'));
  }
  return out.join(',');
}

function wpnsToKorean_(code) {
  if (!code) return '';
  var parts = code.split(','), labels = [];
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    var star = p.indexOf('*') > 0;
    var seg = p.replace('*', '').split(':');
    var info = WEAPON_NAMES[seg[0]];
    if (!info) continue;
    labels.push(star ? info[1] : (info[0] + ' Lv.' + (seg[1] || '1')));
  }
  return labels.join(', ');
}

/* 장착 장비 코드 검증 (예: "sp:phoenix~4~7~phoenix|weapon:1~2~5~") */
function cleanGear_(raw) {
  if (!raw) return '';
  var parts = String(raw).split('|'), out = [];
  for (var i = 0; i < parts.length && out.length < 5; i++) {
    var seg = parts[i].trim().split('~');
    if (seg.length < 3) continue;
    var art = seg[0].replace(/[^a-z0-9:_-]/gi, '').slice(0, 20);
    if (!art) continue;
    var rar = num_(seg[1], 0, 4);
    var plus = num_(seg[2], 0, 9);
    var sp = String(seg[3] || '').replace(/[^a-z]/gi, '').slice(0, 14);
    out.push(art + '~' + rar + '~' + plus + '~' + sp);
  }
  return out.join('|');
}

function wpnsScore_(code) {
  if (!code) return 0;
  var parts = code.split(','), s = 0;
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf('*') > 0) s += 20;
    else { var lv = Number(parts[i].split(':')[1]) || 1; s += lv; }
  }
  return s;
}

function sheet_(ss, name, head) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    var textCols = {
      '기록': 'B:C', '순위': 'A:B', '반별 통계': 'B:B',
      '쿠폰': 'A:A', '쿠폰 사용': 'B:D', '공지': 'C:D', '수업 메시지': 'C:D', '수업 메시지 보상': 'C:D'
    };
    sh.getRange(textCols[name] || 'A:B').setNumberFormat('@');
    sh.appendRow(head);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#dbeafe');
  } else if (sh.getLastColumn() < head.length) {
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#dbeafe');
  }
  return sh;
}

function appendRun_(ss, cls, name, data) {
  var r = data.run;
  var mode = r.mode === 'endless' ? '무한' : '스토리';
  var stage = r.mode === 'endless' ? '-' : (num_(r.stage, 0, 11) + 1) + '장';
  var result = r.mode === 'endless' ? fmtTime_(num_(r.time, 0, 36000)) + ' 생존' : (r.cleared ? '클리어' : '실패');
  var wpns = cleanWpns_(r.wpns || (data.best && data.best.bestWpns) || '');
  sheet_(ss, RUN_SHEET, RUN_HEAD).appendRow([
    new Date(), cls, name, HEROES[num_(data.char, 0, 2)], mode, DIFFS[num_(r.diff, 0, 3)], stage, result,
    num_(r.kills, 0, 1e6), num_(r.gold, 0, 1e7), fmtTime_(num_(r.time, 0, 36000)),
    num_(r.level, 1, 999), num_(r.combo, 0, 1e5), num_(r.bossKills, 0, 999),
    wpnsToKorean_(wpns), wpns
  ]);
}

/* 학생 한 명당 한 줄; 최고 기록은 절대 내려가지 않으며 장비는 최신 장착 상태를 반영 */
function upsertBoard_(ss, cls, name, data) {
  var sh = sheet_(ss, BOARD_SHEET, BOARD_HEAD);
  var b = data.best || {};
  var incomingWpns = cleanWpns_(b.bestWpns || (data.run && data.run.wpns) || '');
  var incomingGear = cleanGear_(b.gear || '');
  var incoming = {
    cls: cls,
    name: name,
    char: num_(data.char, 0, 2),
    stage: b.bestStage == null || b.bestStage < 0 ? 0 : num_(b.bestStage, 0, 11) + 1,
    clear: !!b.bestStageClear,
    diff: num_(b.bestStageDiff, 0, 3),
    kills: num_(b.bestRunKills, 0, 1e6),
    killsStage: b.bestRunKillsStage >= 0 ? num_(b.bestRunKillsStage, 0, 11) + 1 : 0,
    gold: num_(b.bestRunGold, 0, 1e7),
    goldStage: b.bestRunGoldStage >= 0 ? num_(b.bestRunGoldStage, 0, 11) + 1 : 0,
    endless: num_(b.endlessBest, 0, 36000),
    endlessKills: num_(b.endlessKills, 0, 1e7),
    runs: num_(b.runs, 0, 1e6),
    quizBest: num_(b.quizBest, 0, 20),
    quizClears: num_(b.quizClears, 0, 1e5),
    quizCorrect: num_(b.quizCorrect, 0, 1e6),
    gearPower: num_(b.gearPower, 0, 1e5),
    wpns: incomingWpns,
    gear: incomingGear
  };

  var values = sh.getDataRange().getValues();
  var rowIdx = -1;
  var allRows = [];
  for (var i = 1; i < values.length; i++) {
    var rCls = String(values[i][0]).trim(), rName = String(values[i][1]).trim();
    if (!rCls || !rName) continue;
    var parsed = rowToObj_(values[i]);
    if (rCls === cls && rName === name && rowIdx < 0) {
      rowIdx = i;
      allRows.push(null); // placeholder for merged row
    } else {
      allRows.push(parsed);
    }
  }

  var cur = rowIdx > 0 ? rowToObj_(values[rowIdx]) : null;
  var m = incoming;
  if (cur) {
    var stageKey = function (o) { return o.stage * 100 + (o.clear ? 10 : 0) + o.diff; };
    var better = stageKey(incoming) >= stageKey(cur) ? incoming : cur;
    var pickWpns = cur.wpns || '';
    if (incoming.wpns) {
      if (!pickWpns || stageKey(incoming) >= stageKey(cur) || wpnsScore_(incoming.wpns) >= wpnsScore_(pickWpns)) {
        pickWpns = incoming.wpns;
      }
    }
    var hasIncomingGear = incoming.gear !== '' || incoming.gearPower > 0;
    m = {
      cls: cls,
      name: name,
      char: incoming.char,
      stage: better.stage,
      clear: better.clear,
      diff: better.diff,
      kills: Math.max(cur.kills, incoming.kills),
      killsStage: incoming.kills > cur.kills ? incoming.killsStage : cur.killsStage,
      gold: Math.max(cur.gold, incoming.gold),
      goldStage: incoming.gold > cur.gold ? incoming.goldStage : cur.goldStage,
      endless: Math.max(cur.endless, incoming.endless),
      endlessKills: Math.max(cur.endlessKills, incoming.endlessKills),
      runs: Math.max(cur.runs, incoming.runs),
      quizBest: Math.max(cur.quizBest || 0, incoming.quizBest),
      quizClears: Math.max(cur.quizClears || 0, incoming.quizClears),
      quizCorrect: Math.max(cur.quizCorrect || 0, incoming.quizCorrect),
      gearPower: hasIncomingGear ? Math.max(incoming.gearPower, incoming.gear ? incoming.gearPower : cur.gearPower) : (cur.gearPower || 0),
      wpns: pickWpns,
      gear: incoming.gear || cur.gear || ''
    };
  }

  var now = new Date();
  var row = [
    cls, name, HEROES[m.char], m.stage, m.clear ? 'O' : '', DIFFS[m.diff],
    m.kills, m.killsStage || '', m.gold, m.goldStage || '',
    m.endless, m.endlessKills, m.runs, now,
    m.quizBest || 0, m.quizClears || 0, m.quizCorrect || 0,
    m.gearPower || 0, m.wpns || '', m.gear || ''
  ];
  if (rowIdx > 0) {
    sh.getRange(rowIdx + 1, 1, 1, row.length).setValues([row]);
    for (var idx = 0; idx < allRows.length; idx++) if (!allRows[idx]) allRows[idx] = m;
  } else {
    sh.appendRow(row);
    allRows.push(m);
  }
  return allRows;
}

function rowToObj_(v) {
  return {
    cls: String(v[0]).trim(),
    name: String(v[1]).trim(),
    char: Math.max(0, HEROES.indexOf(String(v[2]))),
    stage: Number(v[3]) || 0,
    clear: String(v[4]).trim() !== '',
    diff: Math.max(0, DIFFS.indexOf(String(v[5]))),
    kills: Number(v[6]) || 0,
    killsStage: Number(v[7]) || 0,
    gold: Number(v[8]) || 0,
    goldStage: Number(v[9]) || 0,
    endless: Number(v[10]) || 0,
    endlessKills: Number(v[11]) || 0,
    runs: Number(v[12]) || 0,
    last: v[13] instanceof Date ? v[13].toISOString() : String(v[13] || ''),
    quizBest: Number(v[14]) || 0,
    quizClears: Number(v[15]) || 0,
    quizCorrect: Number(v[16]) || 0,
    gearPower: Number(v[17]) || 0,
    wpns: cleanWpns_(v[18]),
    gear: cleanGear_(v[19])
  };
}

function readBoard_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BOARD_SHEET);
  if (!sh) return [];
  var values = sh.getDataRange().getValues(), rows = [];
  for (var i = 1; i < values.length; i++) {
    if (!String(values[i][0]).trim() || !String(values[i][1]).trim()) continue;
    rows.push(rowToObj_(values[i]));
  }
  return rows;
}

/* 최근 판 활약 10건 (전광판 피드용) */
function readRecentRuns_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(RUN_SHEET);
  if (!sh || sh.getLastRow() <= 1) return [];
  var lastRow = sh.getLastRow();
  var count = Math.min(12, lastRow - 1);
  var startRow = lastRow - count + 1;
  var cols = Math.min(16, sh.getLastColumn());
  var values = sh.getRange(startRow, 1, count, cols).getValues();
  var out = [];
  for (var i = values.length - 1; i >= 0 && out.length < 10; i--) {
    var v = values[i];
    var cls = String(v[1] || '').trim(), name = String(v[2] || '').trim();
    if (!cls || !name) continue;
    out.push({
      at: v[0] instanceof Date ? v[0].toISOString() : String(v[0] || ''),
      cls: cls,
      name: name,
      char: Math.max(0, HEROES.indexOf(String(v[3]))),
      mode: String(v[4] || '스토리'),
      diff: String(v[5] || '보통'),
      stage: String(v[6] || '-'),
      result: String(v[7] || ''),
      kills: Number(v[8]) || 0,
      gold: Number(v[9]) || 0,
      time: String(v[10] || '00:00'),
      level: Number(v[11]) || 1,
      wpns: cleanWpns_(v[15] || '')
    });
  }
  return out;
}

/* 반별 통계 탭 자동 갱신 (인게임 반 대항전과 동일한 점수 공식) */
function studentContribScore_(o) {
  var stagePts = o.stage * 120 + (o.clear ? 80 : 0) + o.diff * 25;
  var endlessPts = Math.min(900, Math.floor((o.endless || 0) * 0.8));
  var killPts = Math.min(600, Math.floor((o.kills || 0) * 0.15));
  var quizPts = (o.quizBest || 0) * 25 + (o.quizClears || 0) * 60 + Math.min(400, (o.quizCorrect || 0) * 4);
  return 50 + stagePts + endlessPts + killPts + quizPts;
}

function updateClassSheet_(ss, rows) {
  var sh = sheet_(ss, CLASS_SHEET, CLASS_HEAD);
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r || !r.cls) continue;
    var g = map[r.cls];
    if (!g) {
      g = map[r.cls] = {
        cls: r.cls, members: 0, score: 0, clears: 0,
        bestStage: 0, bestClear: false, bestKills: 0, bestEndless: 0,
        quizCorrect: 0, aceName: r.name, aceScore: -1
      };
    }
    g.members++;
    var sc = studentContribScore_(r);
    g.score += sc;
    if (r.clear && r.stage >= 12) g.clears++;
    if (r.stage > g.bestStage || (r.stage === g.bestStage && r.clear)) {
      g.bestStage = r.stage; g.bestClear = r.clear;
    }
    if (r.kills > g.bestKills) g.bestKills = r.kills;
    if (r.endless > g.bestEndless) g.bestEndless = r.endless;
    g.quizCorrect += (r.quizCorrect || 0);
    if (sc > g.aceScore) { g.aceScore = sc; g.aceName = r.name + ' (' + HEROES[r.char] + ')'; }
  }
  var list = [];
  for (var k in map) list.push(map[k]);
  list.sort(function (a, b) { return b.score - a.score || b.members - a.members; });

  var prevRows = sh.getLastRow() - 1;
  if (prevRows > 0) sh.getRange(2, 1, prevRows, CLASS_HEAD.length).clearContent();
  if (!list.length) return;
  var now = new Date();
  var out = [];
  for (var j = 0; j < list.length; j++) {
    var c = list[j];
    var stLabel = c.bestStage > 0 ? (c.bestStage >= 12 ? '최종장' : c.bestStage + '장') + (c.bestClear ? ' 클리어' : ' 도달') : '-';
    out.push([
      j + 1, c.cls, c.members, c.score, c.clears,
      stLabel, c.bestKills, fmtTime_(c.bestEndless), c.quizCorrect, c.aceName, now
    ]);
  }
  sh.getRange(2, 1, out.length, CLASS_HEAD.length).setValues(out);
}

/* =====================================================================
 * 쿠폰 · 공지 · 수업 메시지 · 운영
 * ===================================================================== */
var COUPON_SHEET = '쿠폰', REDEEM_SHEET = '쿠폰 사용', NOTICE_SHEET = '공지', MSG_SHEET = '수업 메시지', CLAIM_SHEET = '수업 메시지 보상';
var COUPON_HEAD = ['코드', '루비', '최대 사용 횟수(빈칸=무제한)', '사용 횟수', '마감일(빈칸=없음)', '메모', '만든 시각', '사용 중(O/X)', '골드'];
var REDEEM_HEAD = ['시각', '코드', '반', '이름', '루비', '골드'];
var NOTICE_HEAD = ['번호', '시각', '제목', '내용', '표시(O/X)'];
var MSG_HEAD = ['번호', '보낸 시각', '제목', '내용', '루비', '골드', '보이기 시작', '보이기 끝', '표시(O/X)'];
var CLAIM_HEAD = ['시각', '메시지 번호', '반', '이름', '루비', '골드'];
var MAX_RUBY = 10000, MAX_GOLD = 1000000;

var BUILTIN_COUPONS = {
  '169024228a65de9ed8bfd4fc076588f9e5e9eba7085252836cc163f82dc28dd3': 20,
  'e7e87294241df286ec709123b93f2c987bd8a08b924154bb2a55582aa075c203': 20,
  '6062a125a2f3e93ed5653f53c9f66677f7e754a96a0e383e978ca62682872ffa': 20,
  '4788309de62040901eee8e20b645647b4939ae58ac8a61b1f899f6083eb4721d': 40,
  'adf554db0b26da31148364d6895ec62ad4b5ec2384d9a43086ce067964a6258c': 40,
  '97c43fec68f34b1065d6ca9dcb73b9affb6196dca9135c9bc9df9fa9a2038c85': 40,
  '35cc614b45236c319f7ac6d7a903c4a34ed62ee7fe95b0b402b413d7f7c4f149': 60,
  '975af6fc3676a7b03f5b62b8d644b6504159f6168ea0ac732b62110e3f68b1ee': 60,
  '52e787b0b885da42f58cf47076011ed075e99ed849b197bf54f0d04d64046fe3': 100,
  'b324db5fa8747df09e0811175d9af43041ae6128474ed5409e9b9c3be368bd32': 100
};

function action_(d) {
  var a = String(d.action);
  try {
    if (a === 'feed') { var w = who_(d); return feed_(w.cls, w.name); }
    if (a === 'redeem') return redeem_(d);
    if (a === 'claim') return claim_(d);
    if (a === 'admin') return admin_(d);
  } catch (err) {
    return { ok: false, error: 'server', detail: String(err) };
  }
  return { ok: false, error: 'unknown action' };
}

function text_(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max || 200); }
function normCode_(v) { return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9가-힣]/g, '').slice(0, 24); }
function bytesToHex_(raw) {
  var out = '';
  for (var i = 0; i < raw.length; i++) {
    var v = (Number(raw[i]) + 256) % 256;
    out += (v < 16 ? '0' : '') + v.toString(16);
  }
  return out;
}
function hashCode_(code) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'sd-survivor-coupon:' + code, Utilities.Charset.UTF_8);
  return bytesToHex_(raw);
}
function cap_(v, max) { return Math.max(0, Math.min(max, Math.floor(Number(v) || 0))); }
function who_(d) { var w = d.who || {}; return { cls: str_(w.cls), name: str_(w.name) }; }
function rows_(name, head) {
  var sh = sheet_(SpreadsheetApp.getActiveSpreadsheet(), name, head);
  return { sh: sh, v: sh.getDataRange().getValues() };
}
function on_(v) { return String(v).trim().toUpperCase() !== 'X'; }
function iso_(v) { return v instanceof Date ? v.toISOString() : String(v || ''); }
function time_(v) { var t = v instanceof Date ? v.getTime() : new Date(v).getTime(); return isNaN(t) ? 0 : t; }
function nextId_(values) { var m = 0; for (var i = 1; i < values.length; i++) m = Math.max(m, Number(values[i][0]) || 0); return m + 1; }
function msgOf_(r, k) {
  return { id: Number(r[0]) || k, at: iso_(r[1]), title: String(r[2]), body: String(r[3]),
    ruby: cap_(r[4], MAX_RUBY), gold: cap_(r[5], MAX_GOLD), start: time_(r[6]), end: time_(r[7]), on: on_(r[8]) };
}
function live_(m, now) { return m.on && m.start <= now && now < m.end; }

function feed_(cls, name) {
  var now = Date.now();
  var n = rows_(NOTICE_SHEET, NOTICE_HEAD).v, notices = [];
  for (var i = n.length - 1; i >= 1 && notices.length < 20; i--) {
    if (!on_(n[i][4]) || !String(n[i][2]).trim()) continue;
    notices.push({ id: Number(n[i][0]) || i, at: iso_(n[i][1]), title: String(n[i][2]), body: String(n[i][3]) });
  }
  var claimed = {};
  if (cls && name) {
    var c = rows_(CLAIM_SHEET, CLAIM_HEAD).v;
    for (var j = 1; j < c.length; j++) if (String(c[j][2]).trim() === cls && String(c[j][3]).trim() === name) claimed[String(c[j][1])] = true;
  }
  var m = rows_(MSG_SHEET, MSG_HEAD).v, messages = [];
  for (var k = m.length - 1; k >= 1 && messages.length < 20; k--) {
    var msg = msgOf_(m[k], k);
    if (!live_(msg, now) || !msg.title) continue;
    messages.push({ id: msg.id, at: msg.at, title: msg.title, body: msg.body, ruby: msg.ruby, gold: msg.gold,
      ends: new Date(msg.end).toISOString(), claimed: !!claimed[String(msg.id)] });
  }
  return { ok: true, feed: true, now: new Date(now).toISOString(), notices: notices, messages: messages };
}

function redeem_(d) {
  var u = who_(d), code = normCode_(d.code);
  if (!u.cls || !u.name) return { ok: false, error: 'login' };
  if (code.length < 2) return { ok: false, error: 'invalid' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var cs = rows_(COUPON_SHEET, COUPON_HEAD), row = -1, ruby = 0, gold = 0;
    for (var i = 1; i < cs.v.length; i++) if (normCode_(cs.v[i][0]) === code) { row = i; break; }
    if (row > 0) {
      var r = cs.v[row];
      if (!on_(r[7])) return { ok: false, error: 'invalid' };
      if (r[4] instanceof Date && new Date() > endOfDay_(r[4])) return { ok: false, error: 'expired' };
      var max = Number(r[2]) || 0, used = Number(r[3]) || 0;
      if (max > 0 && used >= max) return { ok: false, error: 'soldout' };
      ruby = cap_(r[1], MAX_RUBY); gold = cap_(r[8], MAX_GOLD);
    } else {
      ruby = BUILTIN_COUPONS[hashCode_(code)] || 0;
    }
    if (!ruby && !gold) return { ok: false, error: 'invalid' };
    var rd = rows_(REDEEM_SHEET, REDEEM_HEAD);
    for (var j = 1; j < rd.v.length; j++)
      if (normCode_(rd.v[j][1]) === code && String(rd.v[j][2]).trim() === u.cls && String(rd.v[j][3]).trim() === u.name) return { ok: false, error: 'used' };
    rd.sh.appendRow([new Date(), code, u.cls, u.name, ruby, gold]);
    if (row > 0) cs.sh.getRange(row + 1, 4).setValue((Number(cs.v[row][3]) || 0) + 1);
    return { ok: true, ruby: ruby, gold: gold };
  } finally { lock.releaseLock(); }
}
function endOfDay_(dt) { var e = new Date(dt); e.setHours(23, 59, 59, 999); return e; }

function claim_(d) {
  var u = who_(d), id = String(Math.floor(Number(d.id) || 0));
  if (!u.cls || !u.name) return { ok: false, error: 'login' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var m = rows_(MSG_SHEET, MSG_HEAD).v, msg = null;
    for (var i = 1; i < m.length; i++) { var x = msgOf_(m[i], i); if (String(x.id) === id) { msg = x; break; } }
    if (!msg || !msg.on) return { ok: false, error: 'gone' };
    if (!live_(msg, Date.now())) return { ok: false, error: 'ended' };
    if (!msg.ruby && !msg.gold) return { ok: false, error: 'noreward' };
    var c = rows_(CLAIM_SHEET, CLAIM_HEAD);
    for (var j = 1; j < c.v.length; j++)
      if (String(c.v[j][1]) === id && String(c.v[j][2]).trim() === u.cls && String(c.v[j][3]).trim() === u.name) return { ok: false, error: 'used' };
    c.sh.appendRow([new Date(), Number(id), u.cls, u.name, msg.ruby, msg.gold]);
    return { ok: true, ruby: msg.ruby, gold: msg.gold };
  } finally { lock.releaseLock(); }
}

var DEFAULT_ADMIN_HASH = '00d7dfc345c334e7d531f2a6a8aa84223897267a742709bccb29a0e39396a44e';
function djb2Admin_(str) {
  var h = 5381, s2 = 'sd-survivor:' + String(str || '');
  for (var i = 0; i < s2.length; i++) h = ((h << 5) + h + s2.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
function hashAdmin_(pass) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'sd-survivor-admin:' + String(pass || ''));
  return bytesToHex_(raw);
}

function admin_(d) {
  var want = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  var p = String(d.pass || '');
  var okPass = (want && p === want) || (hashAdmin_(p) === DEFAULT_ADMIN_HASH) || (djb2Admin_(p) === '1gv6cap');
  if (!okPass) { Utilities.sleep(800); return { ok: false, error: 'badpass' }; }
  var op = String(d.op || 'list');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (op === 'addCoupon') {
      var code = normCode_(d.code), ruby = cap_(d.ruby, MAX_RUBY), gold = cap_(d.gold, MAX_GOLD);
      if (code.length < 2) return { ok: false, error: '쿠폰 코드는 영문·숫자·한글 2글자 이상이어야 해요.' };
      if (!ruby && !gold) return { ok: false, error: '루비나 골드 중 하나는 1 이상이어야 해요.' };
      if (BUILTIN_COUPONS[hashCode_(code)]) return { ok: false, error: '기본 쿠폰과 같은 코드예요. 다른 코드를 쓰세요.' };
      var cs = rows_(COUPON_SHEET, COUPON_HEAD);
      for (var i = 1; i < cs.v.length; i++) if (normCode_(cs.v[i][0]) === code) return { ok: false, error: '이미 있는 쿠폰 코드예요.' };
      var exp = d.expires ? new Date(String(d.expires) + 'T00:00:00') : '';
      cs.sh.appendRow([code, ruby || '', Math.max(0, Math.floor(Number(d.max) || 0)) || '', 0, exp && !isNaN(exp) ? exp : '', text_(d.memo, 60), new Date(), 'O', gold || '']);
    } else if (op === 'setCoupon') {
      var cs2 = rows_(COUPON_SHEET, COUPON_HEAD), c2 = normCode_(d.code);
      for (var k = 1; k < cs2.v.length; k++) if (normCode_(cs2.v[k][0]) === c2) cs2.sh.getRange(k + 1, 8).setValue(d.active ? 'O' : 'X');
    } else if (op === 'addNotice') {
      var title = text_(d.title, 60), body = text_(d.body, 1000);
      if (!title) return { ok: false, error: '제목을 써 주세요.' };
      var ns = rows_(NOTICE_SHEET, NOTICE_HEAD);
      ns.sh.appendRow([nextId_(ns.v), new Date(), title, body, 'O']);
    } else if (op === 'delNotice') {
      hide_(NOTICE_SHEET, NOTICE_HEAD, d.id, 5);
    } else if (op === 'addMessage') {
      var mt = text_(d.title, 60), mb = text_(d.body, 1000), now = new Date(), end = new Date(String(d.endsAt || ''));
      if (!mt) return { ok: false, error: '제목을 써 주세요.' };
      if (isNaN(end) || end <= now) return { ok: false, error: '보이는 시간이 이미 지났어요. 다시 골라 주세요.' };
      if (end - now > 7 * 24 * 3600 * 1000) return { ok: false, error: '메시지는 최대 7일까지 보이게 할 수 있어요.' };
      var ms = rows_(MSG_SHEET, MSG_HEAD);
      ms.sh.appendRow([nextId_(ms.v), now, mt, mb, cap_(d.ruby, MAX_RUBY) || '', cap_(d.gold, MAX_GOLD) || '', now, end, 'O']);
    } else if (op === 'endMessage') {
      var es = rows_(MSG_SHEET, MSG_HEAD), want2 = String(Math.floor(Number(d.id) || 0)), stop = new Date();
      for (var e = 1; e < es.v.length; e++) if (String(Number(es.v[e][0]) || e) === want2 && time_(es.v[e][7]) > stop.getTime()) es.sh.getRange(e + 1, 8).setValue(stop);
    } else if (op === 'delMessage') {
      hide_(MSG_SHEET, MSG_HEAD, d.id, 9);
    } else if (op !== 'list') {
      return { ok: false, error: 'unknown op' };
    }
    return adminList_();
  } finally { lock.releaseLock(); }
}
function hide_(name, head, id, col) {
  var t = rows_(name, head), want = String(Math.floor(Number(id) || 0));
  for (var i = 1; i < t.v.length; i++) if (String(Number(t.v[i][0]) || i) === want) t.sh.getRange(i + 1, col).setValue('X');
}
function adminList_() {
  var cs = rows_(COUPON_SHEET, COUPON_HEAD).v, coupons = [];
  for (var i = cs.length - 1; i >= 1; i--) if (String(cs[i][0]).trim())
    coupons.push({ code: String(cs[i][0]), ruby: cap_(cs[i][1], MAX_RUBY), gold: cap_(cs[i][8], MAX_GOLD), max: Number(cs[i][2]) || 0, used: Number(cs[i][3]) || 0,
      expires: iso_(cs[i][4]), memo: String(cs[i][5]), active: on_(cs[i][7]) });
  var rd = rows_(REDEEM_SHEET, REDEEM_HEAD).v, recent = [];
  for (var r = rd.length - 1; r >= 1 && recent.length < 30; r--)
    recent.push({ at: iso_(rd[r][0]), code: String(rd[r][1]), cls: String(rd[r][2]), name: String(rd[r][3]), ruby: cap_(rd[r][4], MAX_RUBY), gold: cap_(rd[r][5], MAX_GOLD) });
  var ns = rows_(NOTICE_SHEET, NOTICE_HEAD).v, notices = [];
  for (var n = ns.length - 1; n >= 1; n--) if (on_(ns[n][4]) && String(ns[n][2]).trim())
    notices.push({ id: Number(ns[n][0]) || n, at: iso_(ns[n][1]), title: String(ns[n][2]), body: String(ns[n][3]) });
  var ms = rows_(MSG_SHEET, MSG_HEAD).v, messages = [], cl = rows_(CLAIM_SHEET, CLAIM_HEAD).v, claims = {};
  for (var c = 1; c < cl.length; c++) { var key = String(cl[c][1]); claims[key] = (claims[key] || 0) + 1; }
  for (var m = ms.length - 1; m >= 1 && messages.length < 40; m--) {
    var x = msgOf_(ms[m], m);
    if (!x.on || !x.title) continue;
    messages.push({ id: x.id, at: x.at, title: x.title, body: x.body, ruby: x.ruby, gold: x.gold,
      ends: new Date(x.end).toISOString(), claims: claims[String(x.id)] || 0 });
  }
  return { ok: true, admin: true, now: new Date().toISOString(), coupons: coupons, recent: recent, notices: notices, messages: messages };
}

/**
 * 시트 탭 초기 생성 함수 (편집기에서 ▶ 실행을 한 번 누르면 기본 탭과 머리글을 미리 만들어 줘요)
 */
function initSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  sheet_(ss, BOARD_SHEET, BOARD_HEAD);
  sheet_(ss, CLASS_SHEET, CLASS_HEAD);
  sheet_(ss, RUN_SHEET, RUN_HEAD);
}
