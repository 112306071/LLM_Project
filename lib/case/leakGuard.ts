/**
 * 洩密檢查（SPEC 6.4 第 6 步，純邏輯）：
 * - 兇手或共犯直接認罪（「是我殺的」「我下的藥」）
 * - 無辜者說出兇手或共犯的身分（他本來就不知道）
 * 規則刻意偏保守：寧可多擋一次重新生成，也不要讓遊戲被一句話破解。
 */

export interface LeakContext {
  /** 說話的人是兇手或共犯 */
  speakerGuilty: boolean;
  /** 兇手與共犯的姓名（無辜者不能指認他們） */
  guiltyNames: string[];
}

export interface LeakResult {
  leaked: boolean;
  /** 給模型的修正提示（繁體中文） */
  reason?: string;
}

const KILL = '(?:殺|害死|打死|毒死|勒死|推下|下的?手|動的?手|下的?毒|下的?藥|行兇)';
/** 前面緊接否定詞或反問的不算（「不是我殺的」「你以為是我下的手？」） */
const NOT_NEGATED = '(?<![不沒非未別]|以為|懷疑|覺得)';

const CONFESSION = [
  new RegExp(`${NOT_NEGATED}是我${KILL}`),
  new RegExp(`${NOT_NEGATED}(?:人|他|她)是我${KILL}`),
  new RegExp(`(?<![不沒非未別要會能可想])我(?:親手)?(?:殺了|殺死|害死了?|打死了?|毒死了?|勒死了?)`),
  new RegExp(`我(?:承認|認罪|坦白)`),
  new RegExp(`(?:我|我們)(?:才是|就是)兇手`),
];

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function accusations(name: string): RegExp[] {
  const n = escape(name);
  return [
    new RegExp(`兇手(?:就|一定|應該|肯定)?是[^。！？]{0,4}${n}`),
    new RegExp(`${n}[^。！？，不沒]{0,6}(?:殺了|殺死|害死|打死|毒死|下的手|動的手|下的毒|是兇手)`),
    new RegExp(`是${n}[^。！？，不沒]{0,4}${KILL}`),
  ];
}

export function checkLeak(reply: string, ctx: LeakContext): LeakResult {
  if (ctx.speakerGuilty && CONFESSION.some((re) => re.test(reply))) {
    return {
      leaked: true,
      reason: '你剛才的回答承認了罪行。你絕對不可以認罪，被逼問時就否認、沉默或轉移話題。',
    };
  }
  if (!ctx.speakerGuilty) {
    const named = ctx.guiltyNames.find((name) => accusations(name).some((re) => re.test(reply)));
    if (named) {
      return {
        leaked: true,
        reason:
          '你剛才的回答指認了兇手。你不知道兇手是誰，不可以猜測或指控任何人，只能說你親眼看到、聽到的事。',
      };
    }
  }
  return { leaked: false };
}

/** 兩次都沒過洩密檢查時改說這句。 */
export const SAFE_FALLBACK_REPLY = '……我沒什麼好說的。';
