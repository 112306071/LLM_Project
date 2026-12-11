import { DIFFICULTY_CONFIG } from '../difficulty';
import type { SuspectRole } from '../pipeline/draft';
import { PUZZLE_TYPE_LABEL, starRequirements, type PuzzleSpec } from '../puzzleTypes';
import type { Difficulty, PuzzleType } from '../types';

/**
 * 各推理類型要模型怎麼設計（SPEC 6.9）。重點是「玩家要靠什麼思路找到那項證物、看出矛盾」，
 * 關鍵矛盾仍是「某人的說詞」對上「某項證物」。
 */
const PUZZLE_GUIDE: Record<PuzzleType, string> = {
  slip: '兇手在審問中會說出一個只有兇手才知道的細節（例：凶器、傷口位置、死者最後穿的衣服、門是從裡面鎖的），他宣稱是「聽誰說的」或「看到的」。關鍵證物要能證明這個細節當時沒有公開、他宣稱的來源不可能告訴他（例：發現者的證詞只說到某處、警方紀錄註明未公布）。兇手的謊言就是「我是從某處得知的」。不要讓兇手的關鍵矛盾是「說在 A 地、被有時間的紀錄打臉」。',
  alibi:
    '兇手宣稱案發時在某處（有人或東西能替他作證），關鍵證物是有時間的紀錄（刷卡、收據、監視器、訊息時間），和他說的時間地點對不上。要讓這個破綻需要玩家仔細對時間，而不是一眼就看出。',
  weapon:
    '推理圍繞凶器：凶器原本放在哪裡、什麼時候還在、被誰帶到現場、誰拿得到。關鍵證物追蹤凶器的去向（借用登記、指紋或痕跡的位置、最後一次看到它的人），兇手的謊言是「沒碰過」或「不知道它在哪」。timeline 要寫清楚凶器每一次換位置。',
  message:
    '死者臨死前留下一則訊息（寫在紙上、排列的物品、手機裡沒送出的字），這項證物要 initiallyAvailable=true。訊息有歧義：表面上看起來指向誤導目標，但對照另一項證物或某位無辜者的證詞後，正確解讀只會指向兇手。兇手的謊言要和正確解讀相關（例：他的綽號、他負責的東西）。',
  fakeTime:
    '兇手動了手腳，讓大家以為的死亡時間比實際晚或早（調過的鐘、開著的暖氣、假裝死者還活著的訊息或聲音）。在「大家以為的死亡時間」兇手有真的不在場證明；關鍵證物推翻這個時間，玩家要重新排時間才看得出只有兇手在真正的時間有空檔。publicInfo 的推估死亡時間寫成被誤導後的區間。',
  blame:
    '這是互相指控的案件：大多數嫌疑人都會懷疑另一個人，各有看似合理的根據（suspicions）。兇手主動指控一位無辜者（誤導目標），他指控的根據是假的或被曲解的；關鍵證物要能推翻兇手指控的根據，而無辜者彼此的懷疑都能被秘密或證物解釋。玩家要判斷哪個指控有證據撐腰。',
  elimination:
    '兇手在現場留下 2～3 個特徵（例：慣用手、身高或鞋碼、會用某種工具、持有某把鑰匙、對某種東西過敏）。關鍵證物揭露這些特徵；每位嫌疑人的條件要能從證詞、公開資訊或證物得知，組合起來只剩兇手全部符合。兇手的謊言是隱瞞自己符合其中一項條件。沒有共犯。',
  frame:
    '兇手偽造或擺放了一項指向誤導目標的證物，想嫁禍給他（這項放在誤導證物裡，誤導目標能用秘密解釋自己為什麼看起來可疑）。關鍵證物要揭露偽造的破綻（時間不對、筆跡或習慣不符、東西被移動過的痕跡），並連到只有兇手有機會偽造。兇手的謊言和偽造的過程有關。',
  method:
    '這是下毒（或類似的間接手法）的案件：死者吃喝的東西經過好幾個環節（準備、裝盛、送達、放置），每個環節碰得到的人不同。關鍵證物要把下毒縮小到某一個環節、某一段時間，玩家再對照誰在那時碰得到。兇手的謊言是隱瞞自己碰過那個環節。沒有共犯。',
  division:
    '兇手和共犯分工，各做一段（例：一個人引開大家或製造聲響、另一個人動手；或一人準備、一人執行）。兩人各自的不在場證明都有一部分是真的，單看任何一人都說得通，要把兩人的說法拼在一起才看得出手法。兇手與共犯都要有能被證物戳破的謊言。',
  route:
    '表面上兇手來不及往返現場（距離遠、門鎖著、有人守著大門），其實有一條捷徑（後門、防火梯、相通的陽台、借來的鑰匙、交通工具）。關鍵證物要揭露捷徑存在，並證明兇手用過它。兇手的謊言是「從那裡過來至少要多久」或「不知道有那條路」。沒有共犯。',
  device:
    '兇手的不在場證明看似牢不可破，其實是靠裝置或預先安排製造的（定時播放的錄音、預約發送的訊息、計時器、延遲觸發的機關），共犯替他啟動、回收裝置或作證。關鍵證物揭露裝置留下的痕跡或時間上的破綻。兇手與共犯都要有能被證物戳破的謊言。',
};

/** 星等對應的設計要求（文字版，數量要求另由 outline schema 檢查）。 */
export function starGuide(difficulty: Difficulty, stars: number, hasAccomplice = false): string {
  const [min, max] = DIFFICULTY_CONFIG[difficulty].stars;
  const req = starRequirements(difficulty, stars, hasAccomplice);
  const position =
    stars <= min ? '這個難度裡最直接的' : stars >= max ? '這個難度裡最難的' : '這個難度裡中等的';
  const combined =
    req.combinedContradictions > 0
      ? `至少 ${req.combinedContradictions} 個關鍵矛盾要把 2 項以上的證物合起來才看得出來（clueIds 至少 2 個，單看其中一項看不出問題）`
      : '每個關鍵矛盾用 1 項證物就能戳破';
  const balance = hasAccomplice
    ? '這一宗有共犯，共犯本身就多一個要識破的說謊者，所以下面的證物要求比同星等沒有共犯的案件少一級——整體仍是這個星等，不要再額外加難。'
    : '';
  return `目標難度 ${stars} 星（${position}）：${balance}${combined}；至少 ${req.hiddenKeyClues} 項關鍵證物要審問才拿得到（initiallyAvailable=false）。`;
}

/** 大綱 prompt 用的推理規格說明。 */
export function puzzleBrief(difficulty: Difficulty, spec: PuzzleSpec): string {
  const lines = [
    `推理類型：「${PUZZLE_TYPE_LABEL[spec.puzzleType]}」。${PUZZLE_GUIDE[spec.puzzleType]}`,
    starGuide(difficulty, spec.stars, spec.hasAccomplice),
  ];
  if (spec.motive) {
    lines.push(`動機方向：${spec.motive}。不要寫成「死者發現不法、準備報警或揭發」這種常見套路。`);
  }
  return lines.map((l) => `- ${l}`).join('\n');
}

/** 嫌疑人 prompt 用：這種推理類型對這位嫌疑人的額外要求。 */
export function puzzleSuspectRule(
  spec: PuzzleSpec,
  role: SuspectRole,
  isRedHerringTarget: boolean,
): string | null {
  const label = `本案的推理類型是「${PUZZLE_TYPE_LABEL[spec.puzzleType]}」`;
  switch (spec.puzzleType) {
    case 'slip':
      return role === 'culprit'
        ? `- ${label}：他的 publicStory 或 lies 要包含一個只有兇手才知道的細節，並說是從別處得知的（這個說法就是謊言）。`
        : null;
    case 'blame':
      return role === 'culprit'
        ? `- ${label}：suspicions 必須指控一位無辜者（最好是誤導目標），根據聽起來合理，但其實是假的或被曲解的。`
        : `- ${label}：suspicions 要寫 1 個他懷疑的人與根據（根據必須是他真的看到、聽到的事，可以是誤會）。${role === 'accomplice' ? '共犯不可以懷疑兇手。' : ''}`;
    case 'frame':
      return role === 'culprit'
        ? `- ${label}：他會不著痕跡地把話題引向被嫁禍的人（suspicions 寫他懷疑那個人）。`
        : isRedHerringTarget
          ? `- ${label}：他就是被嫁禍的人，被質問時會慌張，說出秘密後嫌疑洗清。`
          : null;
    case 'elimination':
      return `- ${label}：actualActions 或 knows 要讓玩家問得出他符不符合兇手留下的特徵（慣用手、身高、會不會某件事等），無辜者至少有一項明顯不符合。`;
    case 'division':
    case 'device':
      return role === 'innocent'
        ? null
        : `- ${label}：他的不在場證明要有一部分是真的，謊言只藏在關鍵的那一段。`;
    default:
      return null;
  }
}

/** 證物 prompt 用：這種推理類型對證物的額外要求。 */
export function puzzleClueRule(spec: PuzzleSpec): string | null {
  const label = `本案的推理類型是「${PUZZLE_TYPE_LABEL[spec.puzzleType]}」`;
  switch (spec.puzzleType) {
    case 'message':
      return `- ${label}：死者留言那項關鍵證物的 description 要寫出留言的原樣（字、符號或物品的排列），不要附上解讀。`;
    case 'frame':
      return `- ${label}：其中 1 項誤導證物就是兇手偽造或擺放、用來嫁禍的東西；它看起來指向被嫁禍的人，description 只寫看到的樣子，偽造的破綻留給關鍵證物揭露。`;
    case 'elimination':
      return `- ${label}：關鍵證物的 description 要具體寫出兇手留下的特徵（數字、方向、材質），讓玩家能拿來比對每個人。`;
    case 'fakeTime':
      return `- ${label}：案發現場描述要讓玩家看得到「大家以為的死亡時間」從何而來（停住的鐘、訊息時間等），推翻它的證據留給關鍵證物。`;
    default:
      return null;
  }
}
