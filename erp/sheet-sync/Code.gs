/**
 * 아일항공여행사 예약관리 → 구글 시트 '프로그램_자동' 탭 자동 입력
 * 프로그램(Supabase)이 예약을 저장할 때마다 이 주소로 예약 한 줄을 보내 줍니다.
 * 같은 예약은 같은 줄을 고쳐 쓰고, 새 예약은 맨 아래에 붙입니다.
 * ※ 기존 시트에 붙은 스크립트와 섞이지 않도록 '따로 만든 Apps Script 프로젝트'에 넣으세요.
 * ※ 이 탭은 '보기용'입니다. 여기서 고쳐도 프로그램에는 반영되지 않고, 다음 저장 때 덮어써집니다.
 */
const SECRET = 'CHANGE_ME_SECRET';
const SPREADSHEET_ID = '11IKY1rAqAfDydiuISbHguFR0TND_JCJDgSmd1N63B4Y'; // 2026년 예약 현황
const SHEET_NAME = '프로그램_자동';

// [시트 제목, 보내온 값 이름, 종류]
const COLUMNS = [
  ['예약코드', 'code'], ['구분', 'product'], ['상태', 'status'], ['경로', 'route'],
  ['협력사', 'partner'], ['여행지역', 'region'], ['상품명', 'title'], ['여행기간', 'period'],
  ['출발일', 'depart', 'date'], ['도착일', 'return', 'date'], ['담당자', 'manager'],
  ['신랑/대표자', 'name1'], ['신부/동행', 'name2'], ['연락처1', 'phone1', 'text'], ['연락처2', 'phone2', 'text'],
  ['인원', 'pax'], ['계약일', 'contracted', 'date'], ['1인 금액', 'price_pp', 'won'],
  ['취소마감', 'cancel_deadline', 'date'], ['추가금액', 'extra', 'won'], ['환율변동액', 'fx', 'won'],
  ['총결제액', 'sale', 'won'], ['입금합계', 'paid', 'won'], ['받을 돈', 'receivable', 'won'],
  ['총 지출', 'spent', 'won'], ['순이익', 'profit', 'won'], ['국제항공 PNR', 'pnr', 'text'], ['비고', 'memo'],
  ['자동입력 시각', '_at'], ['_id', 'id', 'text'], ['_ver', 'ver']
];
const ID_COL = COLUMNS.length - 1;   // _id 칸 번호(1부터)
const VER_COL = COLUMNS.length;      // _ver 칸 번호

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return reply({ ok: false, error: 'bad json' }); }
  if (!body || body.secret !== SECRET) return reply({ ok: false, error: 'wrong secret' });
  const rows = body.rows || [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const n = writeRows(rows);
    return reply({ ok: true, written: n });
  } finally {
    lock.releaseLock();
  }
}

function writeRows(rows) {
  const sh = getSheet();
  const last = sh.getLastRow();
  const where = {};   // 예약 id → 줄 번호
  const vers = {};
  if (last > 1) {
    const keys = sh.getRange(2, ID_COL, last - 1, 2).getValues();
    keys.forEach((k, i) => { if (k[0]) { where[k[0]] = i + 2; vers[k[0]] = Number(k[1]) || 0; } });
  }
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  const appends = [];
  let count = 0;
  rows.forEach(r => {
    if (!r || !r.id) return;
    const at = where[r.id];
    if (r.deleted) {            // 프로그램에서 완전히 지워진 예약 → 상태만 '삭제됨'
      if (at) sh.getRange(at, 3).setValue('삭제됨');
      count++;
      return;
    }
    if (at && vers[r.id] > Number(r.ver)) return;   // 더 늦게 도착한 옛날 내용은 무시
    r._at = now;
    const values = COLUMNS.map(c => toCell(r[c[1]], c[2]));
    if (at) sh.getRange(at, 1, 1, values.length).setValues([values]);
    else appends.push(values);
    count++;
  });
  if (appends.length) sh.getRange(sh.getLastRow() + 1, 1, appends.length, COLUMNS.length).setValues(appends);
  return count;
}

function toCell(v, kind) {
  if (v === null || v === undefined || v === '') return '';
  if (kind === 'date') { const p = String(v).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  if (kind === 'won') return Number(v);
  if (kind === 'text') return String(v);
  return v;
}

function getSheet() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getRange(1, 1).getValue() !== '예약코드') setupSheet(sh);
  return sh;
}

// 탭 모양 만들기 (제목줄·칸 서식). 처음 한 번 자동으로 실행됨
function setupSheet(sh) {
    sh.getRange(1, 1, 1, COLUMNS.length).setValues([COLUMNS.map(c => c[0])])
    .setFontWeight('bold').setBackground('#1f3b5b').setFontColor('#ffffff').setHorizontalAlignment('center');
  sh.setFrozenRows(1);
  sh.setFrozenColumns(1);
  COLUMNS.forEach((c, i) => {
    const col = sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1);
    if (c[2] === 'date') col.setNumberFormat('yyyy-mm-dd');
    if (c[2] === 'won') col.setNumberFormat('₩#,##0;-₩#,##0');
    if (c[2] === 'text') col.setNumberFormat('@');
  });
  sh.hideColumns(ID_COL, 2);
}

// 직접 실행해 보기: 위쪽 함수 고르는 칸에서 testSetup 선택 → 실행 (권한 승인 + 탭이 만들어짐)
function testSetup() {
  const sh = getSheet();
  Logger.log('준비됨: ' + sh.getName() + ' 탭, ' + sh.getLastRow() + '줄');
}

// 연결 시험용: 주소를 브라우저로 열면 '연결됨'이 보임
function doGet() {
  return reply({ ok: true, message: '연결됨', sheet: SHEET_NAME });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
