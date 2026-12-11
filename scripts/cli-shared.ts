/** CLI 共用的工具（gen-case、verify-case）：列印案件、檢查結果、等待每分鐘額度。 */
import type { LlmUsage } from '@/lib/ai/groq';
import { checkStructure } from '@/lib/case/pipeline/structural';
import { CaseFileSchema } from '@/lib/case/schemas';
import type { CaseFile } from '@/lib/case/types';
import { AppError } from '@/lib/errors';
import { PUZZLE_TYPE_LABEL } from '@/lib/case/puzzleTypes';

const MAX_RATE_LIMIT_WAITS = 5;
/** 超過這個秒數多半是每日額度用完，不要傻等；草稿已存，改天用 --resume 繼續。 */
const MAX_WAIT_SEC = 120;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRateLimitWait<T>(label: string, fn: () => Promise<T>): Promise<T> {
  for (let wait = 0; ; wait++) {
    try {
      return await fn();
    } catch (error) {
      if (
        error instanceof AppError &&
        error.code === 'RATE_LIMITED' &&
        wait < MAX_RATE_LIMIT_WAITS &&
        (error.retryAfterSec ?? 30) <= MAX_WAIT_SEC
      ) {
        const seconds = (error.retryAfterSec ?? 30) + 1;
        console.log(`  ⏳ ${label}：觸發每分鐘額度上限，等待 ${seconds} 秒後重試…`);
        await sleep(seconds * 1000);
        continue;
      }
      throw error;
    }
  }
}

export function printCase(c: CaseFile) {
  const name = (id: string) => c.suspects.find((s) => s.id === id)?.name ?? id;
  console.log(`\n══════ ${c.publicInfo.title}（${c.difficulty}）══════`);
  console.log(`主題：${c.theme}`);
  if (c.puzzleType || c.stars) {
    console.log(
      `推理類型：${c.puzzleType ? PUZZLE_TYPE_LABEL[c.puzzleType] : '—'}｜${c.stars ?? '—'} 星`,
    );
  }
  console.log(`死者：${c.publicInfo.victim.name}，${c.publicInfo.causeOfDeath}`);
  console.log(`\n【簡報】\n${c.publicInfo.briefing}`);
  console.log('\n【嫌疑人】');
  for (const s of c.suspects) {
    const tag = s.isCulprit ? '★兇手' : s.isAccomplice ? '☆共犯' : '';
    console.log(`- ${s.name}（${s.id}，${s.occupation}）${tag}`);
    console.log(`  說法：${s.publicStory}`);
    for (const lie of s.lies)
      console.log(`  謊言：${lie.claim} → 戳破：${lie.breaksOnClueIds.join(',') || '—'}`);
    if (s.secret) console.log(`  秘密：${s.secret.content}`);
    for (const q of s.suspicions ?? []) console.log(`  懷疑 ${name(q.targetId)}：${q.reason}`);
  }
  console.log('\n【真相】');
  console.log(
    `兇手：${name(c.truth.culpritId)}${c.truth.accompliceId ? `；共犯：${name(c.truth.accompliceId)}` : ''}`,
  );
  console.log(`動機：${c.truth.motive}`);
  console.log(`手法：${c.truth.method}`);
  for (const t of c.truth.timeline) console.log(`  ${t.time} ${t.event}`);
  console.log('\n【關鍵矛盾】');
  for (const k of c.truth.keyContradictions)
    console.log(`- ${k.id}：${k.description}（${k.clueIds.join(',')}）`);
  console.log('\n【證物】');
  for (const clue of c.clues) {
    const how = clue.initiallyAvailable
      ? '初始公開'
      : `問 ${name(clue.unlock?.suspectId ?? '')}：${clue.unlock?.condition}`;
    console.log(
      `- ${clue.id} ${clue.name}${clue.isRedHerring ? '（誤導）' : ''}［${how}］\n  ${clue.description}`,
    );
  }
}

export function printUsage(usages: LlmUsage[]) {
  console.log('\n【Token 用量】');
  let prompt = 0;
  let completion = 0;
  for (const u of usages) {
    prompt += u.promptTokens;
    completion += u.completionTokens;
    console.log(
      `  ${u.label.padEnd(24)} prompt ${String(u.promptTokens).padStart(5)}  completion ${String(u.completionTokens).padStart(5)}`,
    );
  }
  console.log(
    `  ${'合計'.padEnd(22)} prompt ${String(prompt).padStart(5)}  completion ${String(completion).padStart(5)}  total ${prompt + completion}（${usages.length} 次呼叫）`,
  );
}

export function printVerification(caseFile: CaseFile) {
  const v = caseFile.meta.verification;
  if (!v) return;
  const name = (id: string) => caseFile.suspects.find((s) => s.id === id)?.name ?? (id || '—');
  console.log('\n【驗證】');
  console.log(`  結構：${v.structural.passed ? '通過' : '失敗'}`);
  for (const e of v.structural.errors) console.log(`    - ${e}`);
  console.log(`  有解：${v.solvable.passed ? '通過' : '失敗'}｜${v.solvable.answer}`);
  if (v.solvable.reasoning) console.log(`    推理：${v.solvable.reasoning}`);
  console.log(
    `  不太簡單：${v.notTrivial.passed ? '通過' : '失敗'}｜初始資料猜：${name(v.notTrivial.guessedCulpritId)}，信心 ${v.notTrivial.confidence}`,
  );
}

export function printChecks(caseFile: CaseFile): boolean {
  const zod = CaseFileSchema.safeParse(caseFile);
  const structural = checkStructure(caseFile);
  console.log('\n【檢查】');
  console.log(`  Zod：${zod.success ? '通過' : `失敗\n${zod.error.message}`}`);
  console.log(`  結構：${structural.passed ? '通過' : '失敗'}`);
  for (const e of structural.errors) console.log(`    - ${e}`);
  return zod.success && structural.passed;
}
