import { DIFFICULTY_CONFIG, requiredSecretHolders } from '../difficulty';
import type { CaseFile, StructuralResult, TimelineEvent } from '../types';

const MINUTES_PER_DAY = 24 * 60;

/** 解析 'HH:MM'（也接受 'H:MM'），失敗回傳 null。 */
export function parseClock(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * 檢查 timeline 是否依時間排序。
 * 命案常跨過午夜，所以允許「一次」從晚上（≥18:00）跳到隔天上午（<12:00）；
 * 跨過午夜之後的事件都必須在隔天中午之前。
 */
export function checkTimeline(timeline: TimelineEvent[]): string[] {
  const errors: string[] = [];
  let previousRaw: number | null = null;
  let previousAbs = -1;
  let dayOffset = 0;

  timeline.forEach((entry, index) => {
    const raw = parseClock(entry.time);
    if (raw === null) {
      errors.push(`timeline 第 ${index + 1} 筆的時間「${entry.time}」不是 HH:MM 格式`);
      return;
    }
    let abs = raw + dayOffset;
    if (dayOffset > 0 && raw >= 12 * 60) {
      errors.push(`timeline 沒有依時間排序：第 ${index + 1} 筆（${entry.time}）出現在跨過午夜之後`);
    } else if (previousRaw !== null && abs < previousAbs) {
      const crossesMidnight = dayOffset === 0 && previousRaw >= 18 * 60 && raw < 12 * 60;
      if (crossesMidnight) {
        dayOffset = MINUTES_PER_DAY;
        abs = raw + dayOffset;
      } else {
        errors.push(
          `timeline 沒有依時間排序：第 ${index + 1} 筆（${entry.time}）排在前一筆之後卻比較早`,
        );
      }
    }
    previousRaw = raw;
    previousAbs = Math.max(previousAbs, abs);
  });

  return errors;
}

function findDuplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates];
}

/**
 * 簡報與其他公開資訊要一致：每位嫌疑人的姓名都要照名單寫出（模型常改用英文名或只寫姓），
 * 「發現經過」裡的時間也要出現在簡報中（避免簡報與發現經過的時間對不上），
 * 而且簡報不可透露有沒有共犯。
 */
export function checkBriefing(
  publicInfo: { briefing: string; discovery: string },
  suspectNames: string[],
): string[] {
  const errors: string[] = [];
  const missing = suspectNames.filter((name) => !publicInfo.briefing.includes(name));
  if (missing.length > 0) {
    errors.push(`簡報要照嫌疑人名單寫出每個人的全名，缺少：${missing.join('、')}`);
  }
  const times = publicInfo.discovery.match(/\d{1,2}:\d{2}/g) ?? [];
  const absent = times.filter((t) => !publicInfo.briefing.includes(t));
  if (absent.length > 0) {
    errors.push(`簡報裡發現屍體的時間要和「發現經過」一致，應寫出 ${absent.join('、')}`);
  }
  // 困難版共犯選填，玩家結案時要自己判斷有沒有共犯，簡報不可先說出來（SPEC 6.9）
  if (publicInfo.briefing.includes('共犯')) {
    errors.push('簡報不可提到共犯：玩家要自己判斷這一案有沒有共犯');
  }
  return errors;
}

/**
 * 結構檢查（純程式，不呼叫 LLM）。SPEC 6.3 第 1 步。
 * 錯誤訊息以繁體中文寫成，會直接當作 feedback 交給下一輪生成。
 */
export function checkStructure(caseFile: CaseFile): StructuralResult {
  const errors: string[] = [];
  const config = DIFFICULTY_CONFIG[caseFile.difficulty];
  const { truth, suspects, clues } = caseFile;

  const suspectIds = new Set(suspects.map((s) => s.id));
  const clueIds = new Set(clues.map((c) => c.id));
  const suspectExists = (id: string) => suspectIds.has(id);
  const clueExists = (id: string) => clueIds.has(id);

  // --- ID 唯一 ---
  for (const dup of findDuplicates(suspects.map((s) => s.id))) {
    errors.push(`嫌疑人 id「${dup}」重複`);
  }
  for (const dup of findDuplicates(clues.map((c) => c.id))) {
    errors.push(`證物 id「${dup}」重複`);
  }
  for (const dup of findDuplicates(truth.keyContradictions.map((k) => k.id))) {
    errors.push(`關鍵矛盾 id「${dup}」重複`);
  }

  // --- 數量符合難度設定 ---
  if (suspects.length !== config.suspectCount) {
    errors.push(`嫌疑人應為 ${config.suspectCount} 人，實際 ${suspects.length} 人`);
  }
  if (truth.keyContradictions.length !== config.keyContradictions) {
    errors.push(
      `關鍵矛盾應為 ${config.keyContradictions} 個，實際 ${truth.keyContradictions.length} 個`,
    );
  }
  const redHerrings = clues.filter((c) => c.isRedHerring);
  if (redHerrings.length !== config.redHerrings) {
    errors.push(`誤導線索應為 ${config.redHerrings} 個，實際 ${redHerrings.length} 個`);
  }

  // --- 兇手與共犯 ---
  if (!suspectExists(truth.culpritId)) {
    errors.push(`truth.culpritId「${truth.culpritId}」不是任何嫌疑人`);
  }
  const flaggedCulprits = suspects.filter((s) => s.isCulprit);
  if (flaggedCulprits.length !== 1 || flaggedCulprits[0].id !== truth.culpritId) {
    errors.push('isCulprit=true 的嫌疑人必須剛好 1 位，且與 truth.culpritId 一致');
  }

  const flaggedAccomplices = suspects.filter((s) => s.isAccomplice);
  const accompliceOptional = config.accompliceOptional && !truth.accompliceId;
  if (accompliceOptional) {
    if (flaggedAccomplices.length > 0) {
      errors.push('沒有設定 truth.accompliceId，就不應有 isAccomplice=true 的嫌疑人');
    }
  } else if (config.hasAccomplice) {
    if (!truth.accompliceId) {
      errors.push('此難度必須設定共犯 truth.accompliceId');
    } else {
      if (!suspectExists(truth.accompliceId)) {
        errors.push(`truth.accompliceId「${truth.accompliceId}」不是任何嫌疑人`);
      }
      if (truth.accompliceId === truth.culpritId) {
        errors.push('共犯不能和兇手是同一人');
      }
    }
    if (flaggedAccomplices.length !== 1 || flaggedAccomplices[0].id !== truth.accompliceId) {
      errors.push('isAccomplice=true 的嫌疑人必須剛好 1 位，且與 truth.accompliceId 一致');
    }
  } else {
    if (truth.accompliceId) {
      errors.push('此難度不應有共犯，請移除 truth.accompliceId');
    }
    if (flaggedAccomplices.length > 0) {
      errors.push('此難度不應有 isAccomplice=true 的嫌疑人');
    }
  }

  const isInnocent = (id: string) => id !== truth.culpritId && id !== truth.accompliceId;

  // --- 星等與懷疑名單（SPEC 6.9） ---
  if (caseFile.stars !== undefined) {
    const [min, max] = config.stars;
    if (caseFile.stars < min || caseFile.stars > max) {
      errors.push(`此難度的星等要在 ${min}～${max}，現在是 ${caseFile.stars}`);
    }
  }
  for (const s of suspects) {
    for (const suspicion of s.suspicions ?? []) {
      if (suspicion.targetId === s.id) errors.push(`${s.id} 不能懷疑自己`);
      else if (!suspectExists(suspicion.targetId)) {
        errors.push(`${s.id} 懷疑的「${suspicion.targetId}」不是任何嫌疑人`);
      } else if (!isInnocent(s.id) && !isInnocent(suspicion.targetId)) {
        errors.push(`兇手與共犯不能懷疑彼此（${s.id} → ${suspicion.targetId}）`);
      }
    }
  }

  // --- 有秘密的無辜者人數 ---
  const secretHolders = suspects.filter((s) => isInnocent(s.id) && s.secret);
  const requiredSecrets = requiredSecretHolders(config);
  if (secretHolders.length !== requiredSecrets) {
    errors.push(`有秘密的無辜者應為 ${requiredSecrets} 人，實際 ${secretHolders.length} 人`);
  }

  // --- 兇手的謊言 ---
  const culprit = suspects.find((s) => s.id === truth.culpritId);
  if (culprit) {
    if (culprit.lies.length === 0) {
      errors.push('兇手至少要有 1 條 lies');
    }
    culprit.lies.forEach((lie, index) => {
      if (lie.breaksOnClueIds.length === 0) {
        errors.push(`兇手的第 ${index + 1} 條謊言沒有設定 breaksOnClueIds（無法被證物戳破）`);
      }
    });
  }

  // --- 關鍵矛盾 ---
  for (const k of truth.keyContradictions) {
    if (!suspectExists(k.suspectId)) {
      errors.push(`關鍵矛盾 ${k.id} 的 suspectId「${k.suspectId}」不存在`);
    }
    if (k.clueIds.length === 0) {
      errors.push(`關鍵矛盾 ${k.id} 沒有對應的證物 clueIds`);
    }
    for (const clueId of k.clueIds) {
      if (!clueExists(clueId)) {
        errors.push(`關鍵矛盾 ${k.id} 引用的證物「${clueId}」不存在`);
      }
    }
  }
  for (const k of truth.keyContradictions) {
    const liar = suspects.find((s) => s.id === k.suspectId);
    // 無辜者的小謊由秘密處理；關鍵矛盾若指向無辜者，會和誤導線索疊加，把偵探推向錯的人
    if (liar && isInnocent(liar.id)) {
      errors.push(
        `關鍵矛盾 ${k.id} 的說謊者 ${k.suspectId} 是無辜者，關鍵矛盾只能是兇手或共犯的謊言`,
      );
    }
    if (
      liar &&
      !liar.lies.some((lie) => lie.breaksOnClueIds.some((id) => k.clueIds.includes(id)))
    ) {
      errors.push(
        `關鍵矛盾 ${k.id} 沒有對應的謊言：${k.suspectId} 的 lies 要有一條能被 ${k.clueIds.join('、')} 戳破`,
      );
    }
    for (const clueId of k.clueIds) {
      const clue = clues.find((c) => c.id === clueId);
      if (clue?.isRedHerring) errors.push(`關鍵矛盾 ${k.id} 的證物 ${clueId} 不能是誤導線索`);
      if (clue?.unlock && !isInnocent(clue.unlock.suspectId)) {
        errors.push(`關鍵證物 ${clueId} 不能由兇手或共犯透露`);
      }
    }
  }
  if (config.contradictionsSpread && truth.accompliceId) {
    const liars = new Set(truth.keyContradictions.map((k) => k.suspectId));
    if (liars.size < 2) {
      errors.push('此難度的關鍵矛盾要分散在至少 2 位不同嫌疑人的證詞');
    }
  }

  // --- 證物 ---
  const spots = caseFile.spots ?? [];
  const inScene = new Set(spots.flatMap((s) => (s.clueId ? [s.clueId] : [])));
  for (const clue of clues) {
    if (!clue.initiallyAvailable) {
      if (!clue.unlock) {
        if (!inScene.has(clue.id)) {
          errors.push(
            `證物 ${clue.id}「${clue.name}」不是初始公開，卻沒有設定 unlock，也沒有放在調查點`,
          );
        }
      } else if (!suspectExists(clue.unlock.suspectId)) {
        errors.push(`證物 ${clue.id} 的 unlock.suspectId「${clue.unlock.suspectId}」不存在`);
      }
    }
    if (clue.unlock?.whenCracked) {
      const giver = suspects.find((s) => s.id === clue.unlock?.suspectId);
      if (giver && !giver.isAccomplice) {
        errors.push(`共犯的供詞 ${clue.id} 只能由共犯透露（unlock.suspectId 要是共犯）`);
      }
      if (clue.isRedHerring) errors.push(`共犯的供詞 ${clue.id} 不能是誤導線索`);
      if (clue.initiallyAvailable || inScene.has(clue.id)) {
        errors.push(`共犯的供詞 ${clue.id} 只能在共犯動搖後拿到，不能初始公開或放在調查點`);
      }
      const culprit = suspects.find((s) => s.isCulprit);
      if (culprit && clue.description.includes(culprit.name)) {
        errors.push(`共犯的供詞 ${clue.id} 不能寫出兇手的名字`);
      }
    }
    if (clue.pointsToSuspectId && !suspectExists(clue.pointsToSuspectId)) {
      errors.push(`證物 ${clue.id} 的 pointsToSuspectId「${clue.pointsToSuspectId}」不存在`);
    }
    if (clue.isRedHerring && clue.pointsToSuspectId && !isInnocent(clue.pointsToSuspectId)) {
      errors.push(`誤導線索 ${clue.id} 必須指向無辜者，不能指向兇手或共犯`);
    }
    if (!clue.initiallyAvailable && caseFile.publicInfo.briefing.includes(clue.name)) {
      errors.push(`簡報不可提到需要審問才能取得的證物「${clue.name}」`);
    }
  }
  errors.push(
    ...checkBriefing(
      caseFile.publicInfo,
      suspects.map((s) => s.name),
    ),
  );
  if (clues.filter((c) => c.unlock?.whenCracked).length > 1) {
    errors.push('共犯的供詞最多 1 項');
  }
  if (clues.every((c) => c.initiallyAvailable)) {
    errors.push('至少要有 1 項證物需要審問才能取得（initiallyAvailable=false）');
  }
  if (config.redHerringsSameTarget && redHerrings.length > 0) {
    const targets = new Set(redHerrings.map((c) => c.pointsToSuspectId));
    const [target] = [...targets];
    if (targets.size !== 1 || !target) {
      errors.push('此難度的誤導線索必須全部設定 pointsToSuspectId，且指向同一位嫌疑人');
    } else if (!isInnocent(target)) {
      errors.push('誤導線索必須指向無辜者，不能指向兇手或共犯');
    }
  }

  // --- 調查現場（v1.11；有調查點時才檢查） ---
  if (caseFile.spots) errors.push(...checkSpots(caseFile));

  // --- 嫌疑人內部引用 ---
  for (const suspect of suspects) {
    suspect.lies.forEach((lie, index) => {
      for (const clueId of lie.breaksOnClueIds) {
        if (!clueExists(clueId)) {
          errors.push(`${suspect.id} 的第 ${index + 1} 條謊言引用的證物「${clueId}」不存在`);
        }
      }
    });
  }

  // --- timeline ---
  truth.timeline.forEach((entry, index) => {
    for (const actorId of entry.actorIds) {
      if (!suspectExists(actorId)) {
        errors.push(`timeline 第 ${index + 1} 筆的 actorIds 含不存在的嫌疑人「${actorId}」`);
      }
    }
  });
  errors.push(...checkTimeline(truth.timeline));

  // --- 生圖 prompt ---
  for (const portraitId of Object.keys(caseFile.imagePrompts.portraits)) {
    if (!suspectExists(portraitId)) {
      errors.push(`imagePrompts.portraits 含不存在的嫌疑人「${portraitId}」`);
    }
  }

  return { passed: errors.length === 0, errors };
}

export const MIN_SPOTS = 4;
export const MAX_SPOTS = 7;

/** 調查點：數量、id、證物引用，以及不必審問就拿得到的關鍵證物數（DifficultyConfig.freeKeyClues）。 */
export function checkSpots(caseFile: CaseFile): string[] {
  const errors: string[] = [];
  const spots = caseFile.spots ?? [];
  const config = DIFFICULTY_CONFIG[caseFile.difficulty];
  if (spots.length < MIN_SPOTS || spots.length > MAX_SPOTS) {
    errors.push(`調查點要有 ${MIN_SPOTS}～${MAX_SPOTS} 個（現在 ${spots.length} 個）`);
  }
  const duplicateIds = findDuplicates(spots.map((s) => s.id));
  if (duplicateIds.length > 0) errors.push(`調查點 id 重複：${duplicateIds.join('、')}`);

  const clueById = new Map(caseFile.clues.map((c) => [c.id, c]));
  const placed = spots.flatMap((s) => (s.clueId ? [s.clueId] : []));
  for (const spot of spots) {
    if (!spot.clueId) continue;
    const clue = clueById.get(spot.clueId);
    if (!clue) errors.push(`調查點 ${spot.id} 的證物「${spot.clueId}」不存在`);
    else if (clue.initiallyAvailable) {
      errors.push(`調查點 ${spot.id} 放的證物 ${clue.id} 已經是初始公開，不必再藏在現場`);
    }
  }
  const duplicateClues = findDuplicates(placed);
  if (duplicateClues.length > 0) {
    errors.push(`同一項證物放在多個調查點：${duplicateClues.join('、')}`);
  }

  const free = new Set([
    ...caseFile.clues.filter((c) => c.initiallyAvailable).map((c) => c.id),
    ...placed,
  ]);
  const keyClueIds = [...new Set(caseFile.truth.keyContradictions.flatMap((k) => k.clueIds))];
  const count = keyClueIds.filter((id) => free.has(id)).length;
  if (count < config.freeKeyClues) {
    errors.push(
      `此難度至少要有 ${config.freeKeyClues} 項關鍵證物不必審問就拿得到（初始公開或放在調查點），現在 ${count} 項`,
    );
  }
  if (config.supportCluesInScene) {
    const needed = caseFile.clues.filter(
      (c) =>
        !c.isRedHerring && !c.unlock?.whenCracked && !keyClueIds.includes(c.id) && !free.has(c.id),
    );
    if (needed.length > 0) {
      errors.push(
        `此難度的動機等補充證物都要在現場找得到：${needed.map((c) => c.id).join('、')} 還需要審問`,
      );
    }
  }
  return errors;
}
