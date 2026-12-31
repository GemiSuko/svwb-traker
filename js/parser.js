/**
 * Shadowverse: Worlds Beyond デッキポータルURL解析モジュール
 * - 独自64進数(0-9A-Za-z-_) 4文字 <-> 8桁 card_id 変換
 *   検算:
 *     gdaE -> 11172110 (氷塊の人形師 / ネメシス)
 *     gds- -> 11173310 (イノセントショッピング / ネメシス)
 *     fPCm -> 10851120 (キュートな悪魔・リリム / ナイトメア)
 */
const SvwbDeckParser = (() => {
  const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const CARD_DETAIL_BASE = 'https://shadowverse-wb.com/ja/deck/cardslist/card/?card_id=';

  const FORMAT_MAP = {
    '1': 'ローテーション',
    '6': '2Pick',
  };

  // 5(ナイトメア)・7(ネメシス)は確認済み。1〜4・6は E,R,W,D,Ni,B,Nm 順による仮割り当て
  const CLASS_CODE_TO_APP_ID = {
    '1': 'elf',       // 仮
    '2': 'royal',     // 仮
    '3': 'witch',     // 仮
    '4': 'dragon',    // 仮
    '5': 'nightmare', // 確認済み（10851120 キュートな悪魔・リリム）
    '6': 'bishop',    // 仮
    '7': 'nemesis',   // 確認済み
  };

  const CLASS_CODE_TO_LABEL = {
    '0': 'ニュートラル', // 確認済み
    '1': 'エルフ',       // 仮
    '2': 'ロイヤル',     // 仮
    '3': 'ウィッチ',     // 仮
    '4': 'ドラゴン',     // 仮
    '5': 'ナイトメア',   // 確認済み（10851120 キュートな悪魔・リリム）
    '6': 'ビショップ',   // 仮
    '7': 'ネメシス',     // 確認済み
  };

  const RARITY_MAP = {
    '1': 'ブロンズ',
    '2': 'シルバー',
    '3': 'ゴールド',
    '4': 'レジェンド',
  };

  const CARD_TYPE_MAP = {
    '1': 'フォロワー',
    // '2' はアミュレット候補（実カード確認後に追加）
    '3': 'スペル',
  };

  function validateUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { valid: true, empty: true, url: '' };
    if (!/^https?:\/\//i.test(trimmed)) {
      return { valid: false, empty: false, url: '', msg: 'http:// または https:// で始まるURLのみ許可されます' };
    }
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { valid: false, empty: false, url: '', msg: '許可されていないURLスキームです' };
      }
      return {
        valid: true,
        empty: false,
        url: trimmed,
        isPortal: u.hostname.includes('shadowverse-wb.com') && u.pathname.includes('/deck/detail'),
      };
    } catch {
      return { valid: false, empty: false, url: '', msg: 'URL形式が不正です' };
    }
  }

  function decodeCardCode(code) {
    if (typeof code !== 'string' || code.length !== 4) return null;
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const idx = ALPHABET.indexOf(code[i]);
      if (idx === -1) return null;
      value = value * 64 + idx;
    }
    if (value < 0 || value > 99999999) return null;
    return String(value).padStart(8, '0');
  }

  function encodeCardId(cardId) {
    let num = Number(cardId);
    if (!Number.isInteger(num) || num < 0 || num >= 64 ** 4) return null;
    let out = '';
    for (let i = 0; i < 4; i++) {
      out = ALPHABET[num % 64] + out;
      num = Math.floor(num / 64);
    }
    return out;
  }

  function parseCardIdMeta(cardId) {
    const id = String(cardId ?? '').padStart(8, '0');
    if (!/^\d{8}$/.test(id)) return null;
    const packCode = id.slice(0, 3);
    const classCode = id[3];
    const rarityCode = id[4];
    const typeCode = id[5];
    const serial = id.slice(6, 8);
    return {
      packCode,
      classCode,
      className: CLASS_CODE_TO_LABEL[classCode] || `C${classCode}`,
      rarityCode,
      rarityName: RARITY_MAP[rarityCode] || `R${rarityCode}`,
      typeCode,
      typeName: CARD_TYPE_MAP[typeCode] || `T${typeCode}`,
      serial,
    };
  }

  function buildCardDetailUrl(cardId) {
    if (!cardId) return '';
    return `${CARD_DETAIL_BASE}${encodeURIComponent(String(cardId).padStart(8, '0'))}`;
  }

  function tokenizeCodes(segment) {
    const out = [];
    if (!segment) return out;
    segment.split('.').filter(Boolean).forEach(part => {
      if (part.length === 4) {
        out.push(part);
      } else if (part.length > 4 && part.length % 4 === 0) {
        out.push(...part.match(/.{4}/g));
      } else {
        out.push(part);
      }
    });
    return out;
  }

  function parseDeckUrl(raw) {
    const check = validateUrl(raw);
    if (!check.valid || check.empty) return { ok: false, check };

    const m = check.url.match(/[?&]hash=([^&#]+)/);
    if (!m) return { ok: false, check, noHash: true };

    const hashRaw = m[1].replace(/%7C/gi, '|');
    const [leftPart = '', rightPart = ''] = hashRaw.split('|');
    const leftTokens = leftPart.split('.').filter(Boolean);
    const hashFormat = leftTokens[0] || '';
    const hashClassId = leftTokens[1] || '';
    const deckCodes = tokenizeCodes(leftTokens.slice(2).join('.'));
    const suffixCodes = tokenizeCodes(rightPart);

    const counts = {};
    deckCodes.forEach(c => { counts[c] = (counts[c] || 0) + 1; });

    const toEntry = (code, count) => {
      const cardId = decodeCardCode(code);
      return {
        code,
        count,
        cardId,
        detailUrl: cardId ? buildCardDetailUrl(cardId) : '',
        meta: cardId ? parseCardIdMeta(cardId) : null,
      };
    };

    const entries = Object.entries(counts).map(([c, n]) => toEntry(c, n));
    const suffixEntries = suffixCodes.map(c => toEntry(c, 1));

    return {
      ok: true,
      check,
      hashRaw,
      hashFormat,
      formatName: FORMAT_MAP[hashFormat] || (hashFormat ? `フォーマット(${hashFormat})` : ''),
      hashClassId,
      classId: CLASS_CODE_TO_APP_ID[hashClassId] || '',
      className: CLASS_CODE_TO_LABEL[hashClassId] || (hashClassId ? `クラス(${hashClassId})` : ''),
      deckCodes,
      totalCards: deckCodes.length,
      uniqueCount: entries.length,
      counts,
      entries,
      suffixCodes,
      suffixEntries,
    };
  }

  return {
    ALPHABET,
    FORMAT_MAP,
    CLASS_CODE_TO_APP_ID,
    CLASS_CODE_TO_LABEL,
    RARITY_MAP,
    CARD_TYPE_MAP,
    validateUrl,
    decodeCardCode,
    encodeCardId,
    parseCardIdMeta,
    buildCardDetailUrl,
    parseDeckUrl,
  };
})();

if (typeof window !== 'undefined') {
  window.SvwbDeckParser = SvwbDeckParser;
}