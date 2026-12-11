/**
 * 在終端機生成一份案件：outline → suspects → clues → verify；驗證不通過就帶著 feedback
 * 重新生成，最多 3 次（SPEC 6.2）。
 *
 *   npm run gen:case -- --difficulty easy
 *   npm run gen:case -- --difficulty hard --theme "1930 年代上海法租界的洋房"
 *   npm run gen:case -- --resume tmp/cases/<id>.draft.json   # 從中斷處繼續
 *   npm run gen:case -- --show tmp/cases/easy-<id>.json        # 印出已存的案件與檢查結果
 *   npm run gen:case -- --difficulty easy --provider gemini    # 優先用 Gemini
 *   npm run gen:case -- --difficulty easy --skip-verify        # 不跑 AI 驗證（省額度）
 *   npm run gen:case -- --difficulty hard --type route --stars 9  # 指定推理類型與星等
 *
 * 沒指定 --type、--stars 時，和網頁的「AI 隨機生成」一樣由程式隨機抽（SPEC 6.9）。
 *
 * Groq 每日額度用完時，lib/ai/llm.ts 會自動改用 Gemini 接力。
 *
 * 遇到 Groq 429 時，CLI 會依 retry-after 等待後重試（每步最多 5 次）；
 * 這是 CLI 自己的行為，lib/ai/groq.ts 本身仍然只丟出 RATE_LIMITED。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { onLlmUsage, type LlmUsage } from '@/lib/ai/groq';
import { activeModels, providerOrder } from '@/lib/ai/llm';
import { getDefaultProvider, isProvider, setDefaultProvider } from '@/lib/ai/providers';
import { DIFFICULTIES } from '@/lib/case/difficulty';
import { runClues } from '@/lib/case/pipeline/clues';
import {
  assembleCaseFile,
  CaseDraftSchema,
  nextPendingSuspectId,
  type CaseDraft,
} from '@/lib/case/pipeline/draft';
import { runOutline } from '@/lib/case/pipeline/outline';
import { buildPuzzleSpec, PUZZLE_TYPE_LABEL, type PuzzleSpec } from '@/lib/case/puzzleTypes';
import { runSuspect } from '@/lib/case/pipeline/suspects';
import { verifyCase, type VerifyStep } from '@/lib/case/pipeline/verify';
import { CaseFileSchema, PUZZLE_TYPES } from '@/lib/case/schemas';
import type { CaseFile, Difficulty } from '@/lib/case/types';
import { getModels } from '@/lib/env';
import { AppError } from '@/lib/errors';
import {
  printCase,
  printChecks,
  printUsage,
  printVerification,
  withRateLimitWait,
} from './cli-shared';

const OUT_DIR = path.join(process.cwd(), 'tmp', 'cases');
async function saveDraft(draft: CaseDraft): Promise<string> {
  const file = path.join(OUT_DIR, `${draft.id}.draft.json`);
  await writeFile(file, JSON.stringify(draft, null, 2), 'utf8');
  return file;
}

async function saveCase(caseFile: CaseFile, prefix: string): Promise<string> {
  const file = path.join(OUT_DIR, `${prefix}${caseFile.difficulty}-${caseFile.id}.json`);
  await writeFile(file, JSON.stringify(caseFile, null, 2), 'utf8');
  return path.relative(process.cwd(), file);
}

const MAX_ATTEMPTS = 3;

/** 補齊草稿：剩下的嫌疑人與證物。 */
async function completeDraft(initial: CaseDraft): Promise<CaseDraft> {
  let draft = initial;
  for (let id = nextPendingSuspectId(draft); id; id = nextPendingSuspectId(draft)) {
    const suspectId = id;
    console.log(`▶ 嫌疑人 ${suspectId}…`);
    draft = await withRateLimitWait(`嫌疑人 ${suspectId}`, () => runSuspect(draft, suspectId));
    await saveDraft(draft);
    console.log('  ✓');
  }
  if (!draft.clues) {
    console.log('▶ 證物…');
    draft = await withRateLimitWait('證物', () => runClues(draft));
    await saveDraft(draft);
    console.log('  ✓');
  }
  return draft;
}

async function newOutline(
  difficulty: Difficulty,
  theme: string | undefined,
  attempt: number,
  feedback?: string[],
  wanted: Parameters<typeof buildPuzzleSpec>[1] = {},
): Promise<CaseDraft> {
  const spec: PuzzleSpec = buildPuzzleSpec(difficulty, wanted);
  console.log(
    `▶ 大綱（${difficulty}${theme ? `，主題：${theme}` : '，隨機主題'}，第 ${attempt} 次嘗試）…`,
  );
  console.log(
    `  推理類型：${PUZZLE_TYPE_LABEL[spec.puzzleType]}｜${spec.stars} 星｜${spec.hasAccomplice ? '有共犯' : '無共犯'}｜動機方向：${spec.motive ?? '不指定'}`,
  );
  try {
    const draft = await withRateLimitWait('大綱', () =>
      runOutline({ difficulty, theme, feedback, attempt, spec }),
    );
    console.log(`  ✓ ${draft.outline.publicInfo.title}｜草稿：${await saveDraft(draft)}`);
    return draft;
  } catch (error) {
    // 大綱格式連錯兩次也算一次失敗的嘗試，還有次數就換一份新大綱
    if (!(error instanceof AppError) || error.code !== 'LLM_INVALID_OUTPUT') throw error;
    if (attempt >= MAX_ATTEMPTS) throw error;
    console.log(`  ✗ 大綱格式不符，算作第 ${attempt} 次失敗：${error.message}`);
    return newOutline(difficulty, theme, attempt + 1, feedback, wanted);
  }
}

const STEP_LABEL: Record<VerifyStep, string> = {
  structural: '結構檢查',
  solvable: '有解檢查（AI 扮演偵探）',
  notTrivial: '不太簡單檢查（AI 只看初始資料猜兇手）',
};

async function main() {
  const { values } = parseArgs({
    options: {
      difficulty: { type: 'string', short: 'd' },
      theme: { type: 'string' },
      resume: { type: 'string' },
      show: { type: 'string' },
      provider: { type: 'string' },
      'skip-verify': { type: 'boolean', default: false },
      type: { type: 'string' },
      stars: { type: 'string' },
    },
  });

  if (values.show) {
    const caseFile = CaseFileSchema.parse(JSON.parse(await readFile(values.show, 'utf8')));
    printCase(caseFile);
    const ok = printChecks(caseFile);
    process.exit(ok ? 0 : 2);
  }

  if (values.provider) {
    if (!isProvider(values.provider)) {
      console.error('--provider 只能是 groq、gemini 或 openai');
      process.exit(1);
    }
    setDefaultProvider(values.provider);
  }
  console.log(
    `優先使用 ${getDefaultProvider()}（大模型：${getModels().big}）；接力順序：${providerOrder().join(' → ')}`,
  );

  await mkdir(OUT_DIR, { recursive: true });
  const usages: LlmUsage[] = [];
  onLlmUsage((u) => usages.push(u));
  const startedAt = Date.now();
  const elapsed = () => `${Math.round((Date.now() - startedAt) / 1000)} 秒`;

  const wanted: Parameters<typeof buildPuzzleSpec>[1] = {};
  if (values.type) {
    const type = PUZZLE_TYPES.find((t) => t === values.type);
    if (!type) {
      console.error(`--type 只能是：${PUZZLE_TYPES.join('、')}`);
      process.exit(1);
    }
    wanted.puzzleType = type;
  }
  if (values.stars) wanted.stars = Number(values.stars);

  let draft: CaseDraft;
  let difficulty: Difficulty;
  if (values.resume) {
    draft = CaseDraftSchema.parse(JSON.parse(await readFile(values.resume, 'utf8')));
    difficulty = draft.difficulty;
    console.log(`↻ 從草稿 ${values.resume} 繼續（${difficulty}，第 ${draft.attempts} 次嘗試）`);
  } else {
    const d = values.difficulty as Difficulty | undefined;
    if (!d || !DIFFICULTIES.includes(d)) {
      console.error(
        '用法：npm run gen:case -- --difficulty easy|normal|hard [--theme 主題] [--type 推理類型] [--stars 星等] [--provider groq|gemini|openai] [--skip-verify]｜--resume 草稿檔｜--show 案件檔',
      );
      process.exit(1);
    }
    difficulty = d;
    try {
      buildPuzzleSpec(difficulty, wanted); // 先檢查 --type、--stars 合不合這個難度
    } catch (error) {
      console.error((error as Error).message);
      process.exit(1);
    }
    draft = await newOutline(difficulty, values.theme, 1, undefined, wanted);
  }

  for (;;) {
    draft = await completeDraft(draft);
    const caseFile = assembleCaseFile(draft, activeModels());

    if (values['skip-verify']) {
      const outFile = await saveCase(caseFile, '');
      printCase(caseFile);
      printUsage(usages);
      const ok = printChecks(caseFile);
      console.log(`\n（略過 AI 驗證）案件已存到 ${outFile}（耗時 ${elapsed()}）`);
      process.exit(ok ? 0 : 2);
    }

    const outcome = await withRateLimitWait('驗證', () =>
      verifyCase(caseFile, (step) => console.log(`▶ ${STEP_LABEL[step]}…`)),
    );
    caseFile.meta.verification = outcome.verification;

    if (outcome.passed) {
      const outFile = await saveCase(caseFile, '');
      printCase(caseFile);
      printVerification(caseFile);
      printUsage(usages);
      console.log(
        `\n✓ 通過驗證，案件已存到 ${outFile}（第 ${draft.attempts} 次嘗試，耗時 ${elapsed()}）`,
      );
      process.exit(0);
    }

    const rejected = await saveCase(caseFile, 'rejected-');
    console.log(`  ✗ 驗證未通過（已存到 ${rejected}）：`);
    for (const f of outcome.feedback) console.log(`    - ${f}`);
    if (draft.attempts >= MAX_ATTEMPTS) {
      printUsage(usages);
      console.log(`\n✗ ${MAX_ATTEMPTS} 次嘗試都沒有通過驗證（耗時 ${elapsed()}）`);
      process.exit(2);
    }
    draft = await newOutline(
      difficulty,
      values.theme,
      draft.attempts + 1,
      outcome.feedback,
      wanted,
    );
  }
}

main().catch((error: unknown) => {
  if (error instanceof AppError) {
    console.error(`\n✗ ${error.code}：${error.message}`);
    if (error.code === 'RATE_LIMITED') {
      console.error('  可能是每日額度用完了；草稿已存在 tmp/cases/，之後用 --resume 繼續。');
    }
    if (error.cause) console.error(error.cause);
  } else {
    console.error('\n✗', error);
  }
  process.exit(1);
});
