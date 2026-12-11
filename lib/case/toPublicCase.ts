import type { CaseFile, PublicCase } from './types';

/**
 * 產生前端可見的案件資料。
 * 一律逐欄挑選（白名單），不要用展開運算子，避免日後新增欄位時不小心外洩。
 */
export function toPublicCase(caseFile: CaseFile): PublicCase {
  const { publicInfo } = caseFile;
  return {
    id: caseFile.id,
    difficulty: caseFile.difficulty,
    publicInfo: {
      title: publicInfo.title,
      setting: publicInfo.setting,
      victim: {
        name: publicInfo.victim.name,
        age: publicInfo.victim.age,
        description: publicInfo.victim.description,
      },
      discovery: publicInfo.discovery,
      causeOfDeath: publicInfo.causeOfDeath,
      briefing: publicInfo.briefing,
    },
    suspects: caseFile.suspects.map((s) => ({
      id: s.id,
      name: s.name,
      age: s.age,
      occupation: s.occupation,
      relationToVictim: s.relationToVictim,
    })),
    initialClues: caseFile.clues
      .filter((c) => c.initiallyAvailable)
      .map((c) => ({ id: c.id, name: c.name, description: c.description })),
    // 調查點只給名稱：描述與藏了什麼證物要調查時才由後端回傳
    spots: (caseFile.spots ?? []).map((s) => ({ id: s.id, name: s.name })),
    hasAccomplice: Boolean(caseFile.truth.accompliceId),
    ...(caseFile.stars !== undefined ? { stars: caseFile.stars } : {}),
  };
}
