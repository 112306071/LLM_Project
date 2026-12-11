/**
 * 推理回顧（SPEC 6.6，純函式，不花 AI 額度）：比對真相與玩家的審問紀錄，
 * 列出每個關鍵矛盾的進度、漏掉的證物、誤導線索的真相與建議的破案順序。
 * 需要完整真相，只在後端（/api/accuse）呼叫。
 */
import { accompliceAllowed } from '@/lib/case/puzzleTypes';
import type { AccuseProgress, CaseFile, CaseReview, Clue, SceneSpot } from '@/lib/case/types';

function nameOf(caseFile: CaseFile, suspectId: string | undefined): string {
  return caseFile.suspects.find((s) => s.id === suspectId)?.name ?? '某人';
}

/** 藏著這項證物的調查點 */
export function spotOf(caseFile: CaseFile, clue: Clue): SceneSpot | undefined {
  return caseFile.spots?.find((s) => s.clueId === clue.id);
}

export function howToGet(caseFile: CaseFile, clue: Clue): string {
  if (clue.initiallyAvailable) return '開場就有的現場證物';
  const spot = spotOf(caseFile, clue);
  const ask = clue.unlock
    ? `問${nameOf(caseFile, clue.unlock.suspectId)}：${clue.unlock.condition}`
    : undefined;
  if (spot) return `調查現場的「${spot.name}」${ask ? `（或${ask}）` : ''}`;
  return ask ?? '開場就有的現場證物';
}

export function buildReview(caseFile: CaseFile, progress: AccuseProgress): CaseReview {
  const { truth, clues } = caseFile;
  const found = new Set([
    ...progress.unlockedClueIds,
    ...clues.filter((c) => c.initiallyAvailable).map((c) => c.id),
  ]);
  const clueById = new Map(clues.map((c) => [c.id, c]));

  const contradictions = truth.keyContradictions.map((k) => {
    const shown = progress.presentations.filter(
      (p) => p.suspectId === k.suspectId && k.clueIds.includes(p.clueId),
    );
    return {
      id: k.id,
      description: k.description,
      liarId: k.suspectId,
      clueFound: k.clueIds.some((id) => found.has(id)),
      presentedToLiar: shown.length > 0,
      lieBroken: shown.some((p) => p.brokeLie),
    };
  });

  const missedClues = clues
    .filter((c) => !found.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, howToGet: howToGet(caseFile, c) }));

  const explained = new Set<string>();
  const redHerrings = clues
    .filter((c) => c.isRedHerring)
    .map((c) => {
      const target = caseFile.suspects.find((s) => s.id === c.pointsToSuspectId);
      // 困難版的誤導線索都指向同一人，秘密只說一次
      const repeated = target !== undefined && explained.has(target.id);
      if (target) explained.add(target.id);
      const explanation = repeated
        ? `它也指向${target.name}，原因同上。`
        : target?.secret
          ? `它指向${target.name}，但跟命案無關——${target.name}隱瞞的是：${target.secret.content}`
          : `它指向${target?.name ?? '某人'}，但跟命案無關。`;
      return {
        id: c.id,
        name: c.name,
        targetId: target?.id ?? '',
        explanation,
        questionsSpentOnTarget: target ? (progress.questionsBySuspect[target.id] ?? 0) : 0,
      };
    });

  const idealPath: string[] = [];
  for (const k of truth.keyContradictions) {
    const keyClues = k.clueIds.map((id) => clueById.get(id)).filter((c) => c !== undefined);
    for (const clue of keyClues) {
      if (!clue.initiallyAvailable && (clue.unlock || spotOf(caseFile, clue))) {
        const step = `${howToGet(caseFile, clue)} → 取得「${clue.name}」`;
        if (!idealPath.includes(step)) idealPath.push(step);
      }
    }
    const liar = caseFile.suspects.find((s) => s.id === k.suspectId);
    const lie = liar?.lies.find((l) => l.breaksOnClueIds.some((id) => k.clueIds.includes(id)));
    const names = keyClues.map((c) => `「${c.name}」`).join('、');
    idealPath.push(
      lie
        ? `把${names}拿給${liar?.name}看，戳破「${lie.claim}」`
        : `把${names}拿給${nameOf(caseFile, k.suspectId)}看，對照他的說法`,
    );
  }
  idealPath.push(
    truth.accompliceId
      ? `指認兇手${nameOf(caseFile, truth.culpritId)}與共犯${nameOf(caseFile, truth.accompliceId)}`
      : accompliceAllowed(caseFile.difficulty)
        ? `指認兇手${nameOf(caseFile, truth.culpritId)}，共犯選「無」`
        : `指認兇手${nameOf(caseFile, truth.culpritId)}`,
  );

  return { contradictions, missedClues, redHerrings, idealPath };
}
