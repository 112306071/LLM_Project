/**
 * 對已存的案件跑驗證（SPEC 6.3），並把結果寫回檔案的 meta.verification。
 *
 *   npm run verify:case -- data/cases/easy/easy-01.json
 *   npm run verify:case -- --all                      # 全部精選案件（data/cases/*）
 *   npm run verify:case -- --all --structural-only    # 只跑結構檢查，不花 AI 額度，不寫回
 *   npm run verify:case -- <案件檔> --provider gemini  # 優先用 Gemini
 *
 * 只跑結構檢查時不寫回檔案（meta.verification 需要三項檢查都有結果）。
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { onLlmUsage, type LlmUsage } from '@/lib/ai/groq';
import { providerOrder } from '@/lib/ai/llm';
import { isProvider, setDefaultProvider } from '@/lib/ai/providers';
import { checkStructure } from '@/lib/case/pipeline/structural';
import { verifyCase } from '@/lib/case/pipeline/verify';
import { CaseFileSchema } from '@/lib/case/schemas';
import { AppError } from '@/lib/errors';
import { printUsage, printVerification, withRateLimitWait } from './cli-shared';

const CURATED_DIR = path.join(process.cwd(), 'data', 'cases');

async function curatedFiles(): Promise<string[]> {
  const files: string[] = [];
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const dir = path.join(CURATED_DIR, difficulty);
    const names = await readdir(dir).catch(() => [] as string[]);
    files.push(
      ...names
        .filter((n) => n.endsWith('.json'))
        .sort()
        .map((n) => path.join(dir, n)),
    );
  }
  return files;
}

async function verifyFile(file: string, structuralOnly: boolean): Promise<boolean> {
  const rel = path.relative(process.cwd(), file);
  const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
  const parsed = CaseFileSchema.safeParse(raw);
  if (!parsed.success) {
    console.log(`\n✗ ${rel}：格式不符\n${parsed.error.message}`);
    return false;
  }
  const caseFile = parsed.data;
  console.log(`\n══ ${rel}｜${caseFile.publicInfo.title}（${caseFile.difficulty}）`);

  if (structuralOnly) {
    const result = checkStructure(caseFile);
    console.log(`  結構：${result.passed ? '通過' : '失敗'}`);
    for (const e of result.errors) console.log(`    - ${e}`);
    return result.passed;
  }

  const outcome = await withRateLimitWait('驗證', () =>
    verifyCase(caseFile, (step) => console.log(`  ▶ ${step}…`)),
  );
  caseFile.meta.verification = outcome.verification;
  await writeFile(file, `${JSON.stringify(caseFile, null, 2)}\n`, 'utf8');
  printVerification(caseFile);
  if (!outcome.passed) {
    console.log('  回饋：');
    for (const f of outcome.feedback) console.log(`    - ${f}`);
  }
  console.log(`  ${outcome.passed ? '✓ 通過' : '✗ 未通過'}（結果已寫回 meta.verification）`);
  return outcome.passed;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      all: { type: 'boolean', default: false },
      'structural-only': { type: 'boolean', default: false },
      provider: { type: 'string' },
    },
  });

  if (values.provider) {
    if (!isProvider(values.provider)) {
      console.error('--provider 只能是 groq、gemini 或 openai');
      process.exit(1);
    }
    setDefaultProvider(values.provider);
  }

  const files = values.all ? await curatedFiles() : positionals.map((p) => path.resolve(p));
  if (files.length === 0) {
    console.error(
      '用法：npm run verify:case -- <案件檔…>｜--all [--structural-only] [--provider groq|gemini|openai]',
    );
    process.exit(1);
  }

  const structuralOnly = values['structural-only'];
  if (!structuralOnly) console.log(`接力順序：${providerOrder().join(' → ')}`);
  const usages: LlmUsage[] = [];
  onLlmUsage((u) => usages.push(u));

  const failed: string[] = [];
  for (const file of files) {
    const rel = path.relative(process.cwd(), file);
    try {
      if (!(await verifyFile(file, structuralOnly))) failed.push(rel);
    } catch (error) {
      // 一份出錯（逾時、額度用完）不影響其他份
      const message = error instanceof AppError ? `${error.code}：${error.message}` : String(error);
      console.log(`  ✗ ${rel} 發生錯誤，跳過：${message}`);
      failed.push(rel);
    }
  }

  if (usages.length > 0) printUsage(usages);
  console.log(`\n共 ${files.length} 份，通過 ${files.length - failed.length} 份`);
  for (const f of failed) console.log(`  ✗ ${f}`);
  process.exit(failed.length === 0 ? 0 : 2);
}

main().catch((error: unknown) => {
  if (error instanceof AppError) {
    console.error(`\n✗ ${error.code}：${error.message}`);
    if (error.cause) console.error(error.cause);
  } else {
    console.error('\n✗', error);
  }
  process.exit(1);
});
