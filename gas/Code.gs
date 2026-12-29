// ============================================================
// シャドバWB 2Pick 戦績＆デッキ記録ツール用 Google Apps Script
// 使い方: スプレッドシート > 拡張機能 > Apps Script に貼り付け
//         > デプロイ > 新しいデプロイ > ウェブアプリ
//         > アクセスできるユーザー: 全員
// ============================================================
const TOKEN = ''; // 公開リポジトリ上では空のまま。実運用するGAS側のみ設定

const SHEET_HEADERS = {
  Runs:    ['runId','date','season','className','wins','losses','status','offerQuality','initialOffers','skippedOffers','keyCards','deckRating','deckTags','deckUrl','hashFormat','hashClassId','deckCodes','suffixCodes','memo','updatedAt'],
  Matches: ['matchId','runId','matchNo','season','myClass','oppClass','turnOrder','result','reasonTags','memo','recordedAt'],
  Cards:   ['code','name','cost','classHint','note','updatedAt'],
  Seasons: ['seasonName','note','isDefault'],
};

// 数値や日付への自動変換を防ぎたい列（1始まりではなく列名で指定）
const TEXT_COLUMNS = {
  Runs:    ['runId','date','hashFormat','hashClassId','deckCodes','suffixCodes','memo','updatedAt'],
  Matches: ['matchId','runId','memo','recordedAt'],
  Cards:   ['code','name','cost','note','updatedAt'],
  Seasons: ['seasonName','note'],
};

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const headers = SHEET_HEADERS[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    sh.setFrozenRows(1);
  });
}

function checkToken(token) {
  if (!TOKEN) return true;
  return String(token || '') === TOKEN;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeRows(rows, width) {
  if (!Array.isArray(rows)) return [];
  return rows.map(r => {
    const out = new Array(width).fill('');
    if (Array.isArray(r)) {
      for (let i = 0; i < width && i < r.length; i++) {
        out[i] = r[i] == null ? '' : r[i];
      }
    }
    return out;
  });
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!checkToken(p.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  setupSheets();
  if (p.action === 'ping') return jsonOut({ ok: true, message: 'pong' });
  if (p.action === 'getAll') {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const read = name => {
      const sh = ss.getSheetByName(name);
      const lastRow = sh.getLastRow();
      const hdrLen = SHEET_HEADERS[name].length;
      if (lastRow <= 1) return [];
      const vals = sh.getRange(1, 1, lastRow, hdrLen).getValues();
      const hdr = vals[0];
      return vals.slice(1)
        .filter(row => row[0] !== '' && row[0] !== null)
        .map(row => {
          const o = {};
          hdr.forEach((h, i) => { o[h] = row[i]; });
          return o;
        });
    };
    return jsonOut({
      ok: true,
      data: {
        runs: read('Runs'),
        matches: read('Matches'),
        cards: read('Cards'),
        seasons: read('Seasons'),
      }
    });
  }
  return jsonOut({ ok: true, message: 'SVWB 2Pick Sync Ready' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!checkToken(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
    setupSheets();
    if (body.action === 'syncAll' && body.data) {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const write = (name, rawRows) => {
        const sh = ss.getSheetByName(name);
        const hdr = SHEET_HEADERS[name];
        const rows = normalizeRows(rawRows, hdr.length);

        // ヘッダーと右側列（集計式やメモ等）を壊さず対象データ領域だけクリア
        const lastRow = sh.getLastRow();
        if (lastRow > 1) {
          sh.getRange(2, 1, lastRow - 1, hdr.length).clearContent();
        }
        sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);

        if (rows.length) {
          const needRows = rows.length + 1;
          if (sh.getMaxRows() < needRows) {
            sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
          }
          // 値を入れる前にテキスト書式(@)を設定して0落ち・日付化を防ぐ
          (TEXT_COLUMNS[name] || []).forEach(colName => {
            const idx = hdr.indexOf(colName);
            if (idx !== -1) {
              sh.getRange(2, idx + 1, rows.length, 1).setNumberFormat('@');
            }
          });
          sh.getRange(2, 1, rows.length, hdr.length).setValues(rows);
        }
        sh.setFrozenRows(1);
      };
      write('Runs', body.data.runs || []);
      write('Matches', body.data.matches || []);
      write('Cards', body.data.cards || []);
      write('Seasons', body.data.seasons || []);
      return jsonOut({ ok: true, syncedAt: new Date().toISOString() });
    }
    return jsonOut({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}