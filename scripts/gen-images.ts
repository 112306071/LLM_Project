/**
 * 精選案件的現場圖與嫌疑人頭像事先畫好（SPEC 6.7），玩家開局時直接顯示、不必等也不花錢。
 *
 *   npm run gen:images                 # 補畫所有精選案件還沒有的圖
 *   npm run gen:images -- --case easy-01 --case hard-02
 *   npm run gen:images -- --force      # 已有的也重畫
 *   npm run gen:images -- --dry-run    # 只列出要畫哪些，不呼叫 API
 *
 * 只用 OpenAI（不讓備援服務的低品質圖混進來）。圖片存在 public/cases/<caseId>/，
 * 最後依實際存在的檔案重寫 data/cases/images.json。頭像用 macOS 的 sips 縮成 256×256。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openaiImage } from '@/lib/ai/image';
import { buildImagePrompt, type ImageKind } from '@/lib/ai/imageStyle';
import { allCuratedCases } from '@/lib/case/catalog';
import { type ImageManifest, ImageManifestSchema } from '@/lib/case/curatedImages';
import type { CaseFile } from '@/lib/case/types';
import { forEachLimited } from '@/lib/game/portraits';

const ROOT = process.cwd();
const CONCURRENCY = 3;
const ATTEMPTS = 3;
/** 離線生圖不趕時間，等久一點 */
const TIMEOUT_MS = 180_000;
const PORTRAIT_PX = 256;

interface Task {
  caseFile: CaseFile;
  kind: ImageKind;
  suspectId?: string;
}

const webPath = (caseId: string, kind: ImageKind, suspectId?: string) =>
  `/cases/${caseId}/${kind === 'scene' ? 'scene' : `portrait-${suspectId}`}.jpg`;
const diskPath = (path: string) => join(ROOT, 'public', path);
const label = ({ caseFile, kind, suspectId }: Task) =>
  `${caseFile.id} ${kind === 'scene' ? '現場圖' : `頭像 ${suspectId}`}`;

function tasksFor(caseFile: CaseFile): Task[] {
  return [
    { caseFile, kind: 'scene' },
    ...caseFile.suspects.map((s) => ({ caseFile, kind: 'portrait' as const, suspectId: s.id })),
  ];
}

function promptFor({ caseFile, kind, suspectId }: Task): string {
  const description =
    kind === 'scene'
      ? caseFile.imagePrompts.scene
      : caseFile.imagePrompts.portraits[suspectId ?? ''];
  if (!description) throw new Error(`${caseFile.id} 缺少 ${suspectId} 的肖像描述`);
  return buildImagePrompt(kind, description);
}

async function draw(task: Task): Promise<boolean> {
  const path = webPath(task.caseFile.id, task.kind, task.suspectId);
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const started = Date.now();
    try {
      const image = await openaiImage(
        { kind: task.kind, prompt: promptFor(task), seed: 0 },
        fetch,
        TIMEOUT_MS,
      );
      if (!image) throw new Error('OpenAI 沒有回傳圖片（看上面的 [image] 訊息）');
      const file = diskPath(path);
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, Buffer.from(image.split(',')[1], 'base64'));
      if (task.kind === 'portrait') shrink(file);
      const sec = ((Date.now() - started) / 1000).toFixed(0);
      console.log(`  ✓ ${label(task)}（${sec} 秒）`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`  ✗ ${label(task)} 第 ${attempt} 次失敗：${message}`);
    }
  }
  return false;
}

/** 頭像只當小圖用，縮小省流量；沒有 sips（非 macOS）就保留原圖 */
function shrink(file: string) {
  try {
    execFileSync('sips', ['-Z', String(PORTRAIT_PX), file], { stdio: 'ignore' });
  } catch {
    console.log(`  （沒有 sips，${file} 保留原尺寸）`);
  }
}

/** 依實際存在的檔案重寫對照表；人工標好的調查點位置（spots）原樣保留 */
function writeManifest(cases: CaseFile[], redrawnScenes: Set<string>) {
  const previous = ImageManifestSchema.parse(
    JSON.parse(readFileSync(join(ROOT, 'data/cases/images.json'), 'utf8')),
  );
  const manifest: ImageManifest = {};
  for (const c of cases) {
    const scene = webPath(c.id, 'scene');
    const portraits = Object.fromEntries(
      c.suspects
        .map((s) => [s.id, webPath(c.id, 'portrait', s.id)] as const)
        .filter(([, path]) => existsSync(diskPath(path))),
    );
    const hasScene = existsSync(diskPath(scene));
    if (!hasScene && Object.keys(portraits).length === 0) continue;
    const spots = previous[c.id]?.spots;
    manifest[c.id] = { ...(hasScene ? { scene } : {}), portraits, ...(spots ? { spots } : {}) };
    if (spots && redrawnScenes.has(c.id)) {
      console.log(`  ⚠ ${c.id} 的現場圖重畫了，調查點位置（images.json 的 spots）要重新對照檢查`);
    }
  }
  writeFileSync(join(ROOT, 'data/cases/images.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

async function main() {
  const { values } = parseArgs({
    options: {
      case: { type: 'string', multiple: true },
      force: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const all = allCuratedCases();
  const wanted = values.case?.length ? all.filter((c) => values.case?.includes(c.id)) : all;
  const unknown = (values.case ?? []).filter((id) => !all.some((c) => c.id === id));
  if (unknown.length) throw new Error(`找不到精選案件：${unknown.join('、')}`);

  const tasks = wanted
    .flatMap(tasksFor)
    .filter(
      (t) => values.force || !existsSync(diskPath(webPath(t.caseFile.id, t.kind, t.suspectId))),
    );
  const scenes = tasks.filter((t) => t.kind === 'scene').length;
  console.log(
    `要畫 ${tasks.length} 張（現場圖 ${scenes}、頭像 ${tasks.length - scenes}），案件 ${wanted.length} 份`,
  );
  if (values['dry-run']) {
    for (const t of tasks) console.log(`  · ${label(t)}`);
    return;
  }
  if (!process.env.OPENAI_API_KEY?.trim() || !process.env.OPENAI_IMAGE_MODEL?.trim()) {
    throw new Error('需要在 .env.local 設定 OPENAI_API_KEY 與 OPENAI_IMAGE_MODEL');
  }

  const failed: string[] = [];
  await forEachLimited(tasks, CONCURRENCY, async (task) => {
    if (!(await draw(task))) failed.push(label(task));
  });
  const redrawn = new Set(tasks.filter((t) => t.kind === 'scene').map((t) => t.caseFile.id));
  const manifest = writeManifest(all, redrawn);
  console.log(`\n對照表已更新：${Object.keys(manifest).length} 份案件有圖`);
  if (failed.length) {
    console.log(`失敗 ${failed.length} 張（再跑一次會只補畫這些）：\n  ${failed.join('\n  ')}`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
