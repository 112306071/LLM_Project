import { describe, expect, it } from 'vitest';
import { checkStructure, checkTimeline, parseClock } from '@/lib/case/pipeline/structural';
import type { CaseFile } from '@/lib/case/types';
import { easyCase } from './fixtures/easyCase';

function clone(): CaseFile {
  return structuredClone(easyCase);
}

function expectError(caseFile: CaseFile, pattern: RegExp) {
  const result = checkStructure(caseFile);
  expect(result.passed).toBe(false);
  expect(
    result.errors.some((e) => pattern.test(e)),
    result.errors.join('\n'),
  ).toBe(true);
}

/** 由 easy 範例改造出一份符合 hard 規則的案件。 */
function buildHardCase(): CaseFile {
  const c = clone();
  c.difficulty = 'hard';
  c.truth.accompliceId = 'driver';
  c.suspects.push({
    id: 'driver',
    name: '黃阿財',
    age: 40,
    occupation: '司機',
    relationToVictim: '林家的司機',
    personality: '寡言',
    speechStyle: '簡短',
    publicStory: '整晚和周管家在廚房喝茶聊天。',
    actualActions: ['21:05 在後院替周德明把風。'],
    knows: [],
    lies: [
      {
        claim: '我整晚都和周管家在廚房。',
        truth: '他在後院把風。',
        breaksOnClueIds: ['c5'],
        reactionWhenBroken: '改口說只離開一下。',
      },
    ],
    isCulprit: false,
    isAccomplice: true,
  });
  c.clues.push(
    {
      id: 'c5',
      name: '後院泥腳印',
      description: '後院古井旁有新鮮的泥腳印。',
      initiallyAvailable: true,
      isRedHerring: false,
    },
    {
      id: 'c6',
      name: '當票',
      description: '一張玉鐲的當票。',
      initiallyAvailable: true,
      isRedHerring: true,
      pointsToSuspectId: 'nephew',
    },
    {
      id: 'c7',
      name: '賭場火柴盒',
      description: '一盒地下賭場的火柴。',
      initiallyAvailable: true,
      isRedHerring: true,
      pointsToSuspectId: 'nephew',
    },
  );
  c.truth.keyContradictions.push(
    {
      id: 'k2',
      description: '司機說整晚在廚房，但後院有他的腳印。',
      suspectId: 'driver',
      clueIds: ['c5'],
    },
    { id: 'k3', description: '帳本顯示管家挪用貨款。', suspectId: 'butler', clueIds: ['c4'] },
  );
  c.suspects
    .find((s) => s.id === 'butler')!
    .lies.push({
      claim: '茶行的帳我從來沒經手過。',
      truth: '他經手並挪用了多筆貨款。',
      breaksOnClueIds: ['c4'],
      reactionWhenBroken: '說那是老爺交代的，不肯多說。',
    });
  const maid = c.suspects.find((s) => s.id === 'maid')!;
  maid.secret = { content: '偷偷交了男朋友', revealWhen: '被問到晚上是否見過誰' };
  const wife = c.suspects.find((s) => s.id === 'wife')!;
  wife.secret = { content: '私下替娘家還債', revealWhen: '被問到家裡的錢' };
  c.publicInfo.briefing += '當晚司機黃阿財也在洋樓裡。';
  return c;
}

describe('checkStructure', () => {
  it('手寫的 easy 範例案件通過', () => {
    const result = checkStructure(easyCase);
    expect(result.errors).toEqual([]);
    expect(result.passed).toBe(true);
  });

  it('符合規則的 hard 案件通過', () => {
    const result = checkStructure(buildHardCase());
    expect(result.errors).toEqual([]);
    expect(result.passed).toBe(true);
  });

  describe('數量符合難度設定', () => {
    it('嫌疑人數不符', () => {
      const c = clone();
      c.suspects = c.suspects.filter((s) => s.id !== 'wife');
      expectError(c, /嫌疑人應為 4 人，實際 3 人/);
    });

    it('關鍵矛盾數不符', () => {
      const c = clone();
      c.truth.keyContradictions.push({
        id: 'k2',
        description: 'x',
        suspectId: 'butler',
        clueIds: ['c2'],
      });
      expectError(c, /關鍵矛盾應為 1 個，實際 2 個/);
    });

    it('誤導線索數不符', () => {
      const c = clone();
      c.clues[2].isRedHerring = false;
      expectError(c, /誤導線索應為 1 個，實際 0 個/);
    });

    it('有秘密的無辜者人數不符', () => {
      const c = clone();
      c.suspects.find((s) => s.id === 'maid')!.secret = { content: 'x', revealWhen: 'y' };
      expectError(c, /有秘密的無辜者應為 1 人，實際 2 人/);
    });

    it('兇手的秘密不算在無辜者秘密裡', () => {
      const c = clone();
      c.suspects.find((s) => s.id === 'butler')!.secret = { content: 'x', revealWhen: 'y' };
      expect(checkStructure(c).passed).toBe(true);
    });
  });

  describe('引用必須指向存在的項目', () => {
    it('culpritId 不存在', () => {
      const c = clone();
      c.truth.culpritId = 'ghost';
      expectError(c, /culpritId「ghost」不是任何嫌疑人/);
    });

    it('isCulprit 與 culpritId 不一致', () => {
      const c = clone();
      c.truth.culpritId = 'maid';
      expectError(c, /isCulprit=true 的嫌疑人必須剛好 1 位/);
    });

    it('關鍵矛盾的 suspectId 或 clueIds 不存在', () => {
      const c = clone();
      c.truth.keyContradictions[0].suspectId = 'ghost';
      c.truth.keyContradictions[0].clueIds = ['c99'];
      expectError(c, /關鍵矛盾 k1 的 suspectId「ghost」不存在/);
      expectError(c, /關鍵矛盾 k1 引用的證物「c99」不存在/);
    });

    it('關鍵矛盾沒有證物', () => {
      const c = clone();
      c.truth.keyContradictions[0].clueIds = [];
      expectError(c, /關鍵矛盾 k1 沒有對應的證物/);
    });

    it('謊言引用不存在的證物', () => {
      const c = clone();
      c.suspects[0].lies[0].breaksOnClueIds = ['c1', 'c42'];
      expectError(c, /butler 的第 1 條謊言引用的證物「c42」不存在/);
    });

    it('誤導線索指向不存在的人', () => {
      const c = clone();
      c.clues[2].pointsToSuspectId = 'ghost';
      expectError(c, /pointsToSuspectId「ghost」不存在/);
    });

    it('timeline 的 actorIds 含不存在的人', () => {
      const c = clone();
      c.truth.timeline[1].actorIds = ['ghost'];
      expectError(c, /actorIds 含不存在的嫌疑人「ghost」/);
    });

    it('id 重複', () => {
      const c = clone();
      c.clues[3].id = 'c1';
      expectError(c, /證物 id「c1」重複/);
    });
  });

  describe('關鍵矛盾與證物的品質規則', () => {
    it('說謊者沒有能被該矛盾證物戳破的謊言', () => {
      const c = clone();
      c.suspects[0].lies[0].breaksOnClueIds = ['c2'];
      expectError(c, /關鍵矛盾 k1 沒有對應的謊言/);
    });

    it('關鍵矛盾的證物不能是誤導線索', () => {
      const c = clone();
      c.truth.keyContradictions[0].clueIds = ['c1', 'c3'];
      expectError(c, /關鍵矛盾 k1 的證物 c3 不能是誤導線索/);
    });

    it('關鍵證物不能由兇手透露', () => {
      const c = clone();
      c.clues[0].unlock = { suspectId: 'butler', condition: 'x' };
      expectError(c, /關鍵證物 c1 不能由兇手或共犯透露/);
    });

    it('誤導線索不能指向兇手', () => {
      const c = clone();
      c.clues[2].pointsToSuspectId = 'butler';
      expectError(c, /誤導線索 c3 必須指向無辜者/);
    });

    it('簡報不能提到需要審問才能取得的證物', () => {
      const c = clone();
      c.publicInfo.briefing += '配電箱紀錄也很可疑。';
      expectError(c, /簡報不可提到需要審問才能取得的證物「配電箱紀錄」/);
    });

    it('至少要有一項證物需要審問才能取得', () => {
      const c = clone();
      for (const clue of c.clues) {
        clue.initiallyAvailable = true;
        delete clue.unlock;
      }
      expectError(c, /至少要有 1 項證物需要審問才能取得/);
    });
  });

  describe('證物解鎖', () => {
    it('未初始公開的證物沒有 unlock', () => {
      const c = clone();
      delete c.clues[0].unlock;
      expectError(c, /證物 c1「配電箱紀錄」不是初始公開，卻沒有設定 unlock/);
    });

    it('unlock.suspectId 不存在', () => {
      const c = clone();
      c.clues[0].unlock = { suspectId: 'ghost', condition: 'x' };
      expectError(c, /c1 的 unlock.suspectId「ghost」不存在/);
    });
  });

  describe('共犯的供詞（whenCracked，SPEC 6.4.1）', () => {
    function withConfession(overrides: Partial<CaseFile['clues'][number]> = {}): CaseFile {
      const c = buildHardCase();
      c.clues.push({
        id: 'c9',
        name: '黃阿財的供詞',
        description: '黃阿財承認替「那個人」在後院把風。',
        initiallyAvailable: false,
        unlock: { suspectId: 'driver', condition: '謊言全被戳破後', whenCracked: true },
        isRedHerring: false,
        ...overrides,
      });
      return c;
    }

    it('由共犯透露、不寫兇手名字 → 通過', () => {
      expect(checkStructure(withConfession()).errors).toEqual([]);
    });

    it('只能由共犯透露', () => {
      const c = withConfession({
        unlock: { suspectId: 'maid', condition: 'x', whenCracked: true },
      });
      expectError(c, /共犯的供詞 c9 只能由共犯透露/);
    });

    it('不能寫出兇手的名字', () => {
      expectError(withConfession({ description: '是周德明叫我把風的。' }), /不能寫出兇手的名字/);
    });

    it('不能初始公開', () => {
      expectError(withConfession({ initiallyAvailable: true }), /不能初始公開或放在調查點/);
    });

    it('最多 1 項', () => {
      const c = withConfession();
      c.clues.push({ ...c.clues.at(-1)!, id: 'c10' });
      expectError(c, /共犯的供詞最多 1 項/);
    });
  });

  describe('兇手的謊言', () => {
    it('兇手沒有任何 lies', () => {
      const c = clone();
      c.suspects[0].lies = [];
      expectError(c, /兇手至少要有 1 條 lies/);
    });

    it('兇手的謊言無法被任何證物戳破', () => {
      const c = clone();
      c.suspects[0].lies[0].breaksOnClueIds = [];
      expectError(c, /兇手的第 1 條謊言沒有設定 breaksOnClueIds/);
    });

    it('無辜者的謊言可以沒有 breaksOnClueIds', () => {
      expect(easyCase.suspects.find((s) => s.id === 'nephew')!.lies[0].breaksOnClueIds).toEqual([]);
      expect(checkStructure(easyCase).passed).toBe(true);
    });
  });

  describe('timeline', () => {
    it('沒有依時間排序', () => {
      const c = clone();
      [c.truth.timeline[3], c.truth.timeline[9]] = [c.truth.timeline[9], c.truth.timeline[3]];
      expectError(c, /timeline 沒有依時間排序/);
    });

    it('時間格式錯誤', () => {
      const c = clone();
      c.truth.timeline[0].time = '晚上七點半';
      expectError(c, /不是 HH:MM 格式/);
    });
  });

  describe('共犯（只有 hard）', () => {
    it('easy 不可有共犯', () => {
      const c = clone();
      c.truth.accompliceId = 'maid';
      c.suspects.find((s) => s.id === 'maid')!.isAccomplice = true;
      expectError(c, /此難度不應有共犯/);
      expectError(c, /此難度不應有 isAccomplice=true/);
    });

    it('hard 共犯選填：沒有共犯也通過（v1.17）；但有人標成共犯卻沒設定 accompliceId 要擋', () => {
      const c = buildHardCase();
      delete c.truth.accompliceId;
      for (const s of c.suspects) s.isAccomplice = false;
      expect(checkStructure(c).errors.filter((e) => /設定共犯|accompliceId/.test(e))).toEqual([]);
      const flagged = buildHardCase();
      delete flagged.truth.accompliceId;
      expectError(flagged, /沒有設定 truth.accompliceId，就不應有 isAccomplice=true/);
    });

    it('星等要在難度範圍內', () => {
      const c = buildHardCase();
      c.stars = 7;
      expect(checkStructure(c).errors.filter((e) => /星等/.test(e))).toEqual([]);
      c.stars = 5;
      expectError(c, /此難度的星等要在 7～10，現在是 5/);
    });

    it('懷疑名單：不能懷疑自己、對象要存在、兇手與共犯不能懷疑彼此', () => {
      const c = buildHardCase();
      const culprit = c.suspects.find((s) => s.id === c.truth.culpritId)!;
      culprit.suspicions = [{ targetId: c.truth.accompliceId!, reason: 'x' }];
      expectError(c, /兇手與共犯不能懷疑彼此/);
      culprit.suspicions = [{ targetId: culprit.id, reason: 'x' }];
      expectError(c, /不能懷疑自己/);
      culprit.suspicions = [{ targetId: 'ghost', reason: 'x' }];
      expectError(c, /懷疑的「ghost」不是任何嫌疑人/);
      culprit.suspicions = [{ targetId: 'maid', reason: '她那晚在走廊' }];
      expect(checkStructure(c).errors.filter((e) => /懷疑/.test(e))).toEqual([]);
    });

    it('hard 共犯和兇手同一人', () => {
      const c = buildHardCase();
      c.truth.accompliceId = 'butler';
      expectError(c, /共犯不能和兇手是同一人/);
    });

    it('hard 誤導線索可以分散指向不同無辜者（v1.17）', () => {
      const c = buildHardCase();
      c.clues.find((cl) => cl.id === 'c7')!.pointsToSuspectId = 'wife';
      expect(checkStructure(c).errors.filter((e) => /誤導線索/.test(e))).toEqual([]);
    });

    it('hard 誤導線索指向兇手', () => {
      const c = buildHardCase();
      for (const clue of c.clues.filter((cl) => cl.isRedHerring)) {
        clue.pointsToSuspectId = 'butler';
      }
      expectError(c, /必須指向無辜者/);
    });

    it('hard 關鍵矛盾全集中在同一人', () => {
      const c = buildHardCase();
      c.truth.keyContradictions[1].suspectId = 'butler';
      expectError(c, /至少 2 位不同嫌疑人/);
    });

    it('簡報沒寫出嫌疑人全名（例如改用英文名）', () => {
      const c = clone();
      const name = c.suspects[0].name;
      c.publicInfo.briefing = c.publicInfo.briefing.replaceAll(name, 'Mr. Chou');
      expectError(c, new RegExp(`缺少：${name}`));
    });

    it('簡報的發現時間和「發現經過」不一致', () => {
      const c = clone();
      c.publicInfo.discovery = '晚上 23:10，在書房發現屍體。';
      expectError(c, /應寫出 23:10/);
    });

    it('簡報不能透露有沒有共犯', () => {
      const c = clone();
      c.publicInfo.briefing += '請找出兇手與共犯。';
      expectError(c, /簡報不可提到共犯/);
    });

    it('關鍵矛盾的說謊者不能是無辜者', () => {
      const c = clone();
      c.truth.keyContradictions[0].suspectId = 'maid';
      expectError(c, /說謊者 maid 是無辜者/);
    });

    it('hard 要求全部無辜者都有秘密', () => {
      const c = buildHardCase();
      delete c.suspects.find((s) => s.id === 'wife')!.secret;
      expectError(c, /有秘密的無辜者應為 3 人，實際 2 人/);
    });
  });

  it('imagePrompts.portraits 含不存在的人', () => {
    const c = clone();
    c.imagePrompts.portraits.ghost = 'a ghost';
    expectError(c, /portraits 含不存在的嫌疑人「ghost」/);
  });
});

describe('parseClock', () => {
  it('解析 HH:MM 與 H:MM', () => {
    expect(parseClock('20:50')).toBe(20 * 60 + 50);
    expect(parseClock('9:05')).toBe(9 * 60 + 5);
    expect(parseClock('00:00')).toBe(0);
  });

  it('不合法時回傳 null', () => {
    expect(parseClock('24:00')).toBeNull();
    expect(parseClock('12:60')).toBeNull();
    expect(parseClock('8點')).toBeNull();
  });
});

describe('checkTimeline', () => {
  const at = (...times: string[]) => times.map((time) => ({ time, event: 'x', actorIds: [] }));

  it('相同時間可以並列', () => {
    expect(checkTimeline(at('20:30', '20:30', '21:00'))).toEqual([]);
  });

  it('允許從晚上跨過午夜一次', () => {
    expect(checkTimeline(at('22:00', '23:30', '00:15', '01:40'))).toEqual([]);
  });

  it('跨午夜後又倒退就是沒排序', () => {
    expect(checkTimeline(at('23:30', '00:15', '23:50'))).toHaveLength(1);
  });

  it('白天倒退不算跨午夜', () => {
    expect(checkTimeline(at('15:00', '09:00'))).toHaveLength(1);
  });
});
