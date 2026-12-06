import type { CaseFile } from '@/lib/case/types';

/**
 * 手寫的 easy 範例案件，依 SPEC 第 4 節「管家／配電箱」範例設計。
 * 用途：結構檢查、toPublicCase、seal 的單元測試基準。
 *
 * 推理路線：管家說 20:30～21:30 一直在廚房、燈都開著；
 * 問女傭當晚狀況會解鎖「配電箱紀錄」，顯示廚房 20:50 跳電、21:20 才復電 → 管家說謊。
 * 誤導：撕碎的借據指向姪子；姪子確實說了謊（偷溜出門），但那是為了隱瞞賭債。
 */
export const easyCase: CaseFile = {
  id: 'sample-easy',
  difficulty: 'easy',
  theme: '1972 年台中的日式洋樓',
  publicInfo: {
    title: '林家洋樓的那一夜',
    setting: '1972 年秋天，台中市區一棟兩層樓的日式洋樓',
    victim: {
      name: '林振邦',
      age: 66,
      description: '「林記茶行」老闆，為人嚴謹，對帳目一絲不苟，在地方上頗有名望。',
    },
    discovery: '晚上 21:40，妻子王美玲上樓叫他休息時，在二樓書房發現他倒在書桌旁。',
    causeOfDeath: '後腦遭鈍器重擊，凶器尚未尋獲。',
    briefing:
      '林振邦晚餐後照例回到二樓書房處理茶行帳務。當晚洋樓裡除了他，只有妻子王美玲、姪子林志遠、管家周德明與女傭陳秀蘭四人。' +
      '晚上 21:40，王美玲上樓時發現丈夫倒在書房，後腦有重擊傷痕，已無氣息。' +
      '洋樓大門從內反鎖，沒有外人闖入的跡象，兇手就在這四人之中。' +
      '書房裡茶杯打翻在地，字紙簍中有一張撕碎的紙。請逐一審問四人，從他們的說法與現場證物中找出破綻。',
  },
  truth: {
    culpritId: 'butler',
    motive: '周德明多年來挪用茶行貨款，林振邦查帳後識破，當晚告訴他隔天要報警。',
    method:
      '20:50 周德明離開廚房，從後樓梯上二樓書房，21:00 用書桌上的銅製紙鎮重擊林振邦後腦，再從後門把紙鎮丟進後院古井，21:25 回到廚房假裝一直在收拾。',
    timeline: [
      { time: '19:30', event: '晚餐結束，林振邦回二樓書房處理帳務。', actorIds: [] },
      {
        time: '19:45',
        event: '林振邦把周德明叫進書房，揭穿他挪用茶行貨款，說明天要報警。',
        actorIds: ['butler'],
      },
      {
        time: '20:00',
        event: '林志遠到書房向叔叔借錢被拒，兩人爭吵，林振邦當面撕碎借據。',
        actorIds: ['nephew'],
      },
      { time: '20:30', event: '周德明在廚房燒開水、收拾晚餐碗盤。', actorIds: ['butler'] },
      { time: '20:30', event: '王美玲在一樓客廳聽收音機。', actorIds: ['wife'] },
      { time: '20:30', event: '陳秀蘭回到二樓傭人房燙衣服。', actorIds: ['maid'] },
      {
        time: '20:40',
        event: '林志遠從後門溜出，到後巷把偷來的玉鐲交給債主派來的人。',
        actorIds: ['nephew'],
      },
      {
        time: '20:50',
        event:
          '周德明離開廚房，從後樓梯上二樓。他留在爐邊的電熱水壺過載，廚房迴路跳電，廚房電鐘停在 20:50。',
        actorIds: ['butler'],
      },
      {
        time: '20:55',
        event: '王美玲聽到後樓梯有腳步聲，以為是秀蘭。',
        actorIds: ['wife', 'butler'],
      },
      {
        time: '21:00',
        event: '周德明在書房用銅製紙鎮重擊林振邦後腦，林振邦倒地身亡。',
        actorIds: ['butler'],
      },
      {
        time: '21:05',
        event: '周德明帶著紙鎮從後門出去，把紙鎮丟進後院古井。',
        actorIds: ['butler'],
      },
      { time: '21:10', event: '林志遠從後門回到自己房間。', actorIds: ['nephew'] },
      {
        time: '21:15',
        event: '陳秀蘭下樓要替太太倒熱水，發現廚房一片漆黑、沒有人。',
        actorIds: ['maid'],
      },
      {
        time: '21:20',
        event: '陳秀蘭在配電箱推上電閘，並照家裡慣例寫進配電箱紀錄簿。',
        actorIds: ['maid'],
      },
      { time: '21:25', event: '周德明回到廚房，繼續收拾。', actorIds: ['butler'] },
      { time: '21:40', event: '王美玲上樓叫丈夫休息，發現他倒在書房。', actorIds: ['wife'] },
    ],
    keyContradictions: [
      {
        id: 'k1',
        description:
          '周德明說 20:30～21:30 一直在廚房且燈都開著，但配電箱紀錄顯示廚房 20:50 跳電、21:20 才由秀蘭復電，期間廚房漆黑無人。',
        suspectId: 'butler',
        clueIds: ['c1'],
      },
    ],
  },
  suspects: [
    {
      id: 'butler',
      name: '周德明',
      age: 54,
      occupation: '管家',
      relationToVictim: '在林家服務二十年的管家，兼管茶行出貨帳',
      personality: '沉穩、周到，習慣把一切打理得井井有條，從不讓人看出情緒。',
      speechStyle: '用敬語、語氣恭敬；被逼問時會搬出「老爺待我恩重如山」來轉移話題。',
      publicStory:
        '晚餐後我 20:30 到 21:30 一直在廚房洗碗、燒水、收拾，燈都開著，一步也沒離開，沒聽到樓上有什麼動靜，直到太太尖叫我才跑上樓。',
      actualActions: [
        '19:45 被老爺叫進書房，老爺說查到我挪用貨款，明天要報警。',
        '20:30 在廚房燒開水、收拾碗盤。',
        '20:50 離開廚房，從後樓梯上二樓；電熱水壺還插著電。',
        '21:00 在書房用銅製紙鎮重擊老爺後腦。',
        '21:05 從後門出去，把紙鎮丟進後院古井。',
        '21:25 回到廚房，燈已經亮了，繼續收拾。',
      ],
      knows: ['20:00 左右聽到書房裡老爺和志遠少爺大聲爭吵，好像是為了錢。'],
      lies: [
        {
          claim: '我 20:30 到 21:30 一直在廚房收拾，燈都開著，一步也沒離開。',
          truth: '20:50 就離開廚房上樓，21:25 才回來；20:50～21:20 廚房跳電、漆黑無人。',
          breaksOnClueIds: ['c1'],
          reactionWhenBroken:
            '先沉默，接著改口說可能記錯了，說自己中途去後院倒過垃圾、沒注意到停電，堅稱沒有上樓。',
        },
      ],
      isCulprit: true,
      isAccomplice: false,
    },
    {
      id: 'maid',
      name: '陳秀蘭',
      age: 22,
      occupation: '女傭',
      relationToVictim: '來林家工作兩年的女傭',
      personality: '老實、膽小，怕惹麻煩，但被好好問就會照實說。',
      speechStyle: '說話小聲、常常停頓，習慣稱呼「老爺」「太太」。',
      publicStory: '20:30 我回二樓傭人房燙衣服，21:15 下樓替太太倒熱水，之後一直在一樓。',
      actualActions: [
        '20:30 回二樓傭人房燙衣服。',
        '21:15 下樓要替太太倒熱水，發現廚房一片漆黑、沒有人。',
        '21:20 在配電箱推上電閘，照慣例寫進配電箱紀錄簿。',
        '21:25 端熱水到客廳給太太。',
      ],
      knows: [
        '21:15 下樓時廚房一片漆黑，周管家不在廚房。',
        '21:20 推上電閘時，廚房的電熱水壺還插著電。',
        '廚房的電鐘停在 8 點 50 分。',
      ],
      lies: [],
      isCulprit: false,
      isAccomplice: false,
    },
    {
      id: 'nephew',
      name: '林志遠',
      age: 29,
      occupation: '茶行夥計',
      relationToVictim: '死者的姪子，父母早逝，由叔叔撫養長大，在茶行幫忙',
      personality: '好面子、容易激動，說話愛誇大。',
      speechStyle: '口氣衝，被質疑時會提高音量反問「你懷疑我？」',
      publicStory: '晚上八點跟叔叔談了點事，之後一直待在自己房間看書，沒出門。',
      actualActions: [
        '20:00 到書房向叔叔借五萬元，被拒絕，叔叔當面撕了借據，兩人大吵。',
        '20:40 從後門溜出，到後巷把偷來的嬸嬸的玉鐲交給債主派來的人。',
        '21:10 從後門回到自己房間。',
      ],
      knows: [
        '20:00 叔叔拒絕借錢，還當著我的面把借據撕了。',
        '晚餐時叔叔說明天要找警察談「帳的事」，臉色很難看。',
      ],
      secret: {
        content: '他欠了賭債，偷拿嬸嬸的玉鐲抵債，20:40～21:10 溜到後巷交給債主派來的人。',
        revealWhen: '偵探指出有人看見他當晚從後門出去，或直接問到賭債、玉鐲時',
      },
      lies: [
        {
          claim: '我 20:00 之後一直待在房間看書，沒出門。',
          truth: '20:40～21:10 從後門溜出去後巷。',
          breaksOnClueIds: [],
          reactionWhenBroken: '支吾其詞，承認出去過，但只說是去透氣，不肯說去做什麼。',
        },
      ],
      isCulprit: false,
      isAccomplice: false,
    },
    {
      id: 'wife',
      name: '王美玲',
      age: 61,
      occupation: '家庭主婦',
      relationToVictim: '死者的妻子，結婚三十五年',
      personality: '端莊、冷靜，悲傷中仍努力維持體面。',
      speechStyle: '語氣平穩、用詞客氣，偶爾停下來壓抑情緒。',
      publicStory: '20:30 起我在一樓客廳聽收音機，21:40 上樓叫振邦休息時發現他倒在地上。',
      actualActions: [
        '20:30 在一樓客廳聽收音機。',
        '20:55 聽到後樓梯有腳步聲，以為是秀蘭。',
        '21:25 秀蘭端熱水過來。',
        '21:40 上樓叫丈夫休息，發現他倒在書房。',
      ],
      knows: [
        '20:40 左右從客廳窗戶看到志遠從後門出去。',
        '20:55 左右聽到後樓梯有腳步聲，當時以為是秀蘭。',
        '振邦最近常對著帳本嘆氣，說家裡有人手腳不乾淨。',
      ],
      lies: [],
      isCulprit: false,
      isAccomplice: false,
    },
  ],
  clues: [
    {
      id: 'c1',
      name: '配電箱紀錄',
      description:
        '樓梯間配電箱旁掛著的紀錄簿，林家習慣每次跳電都要登記。最新一筆是秀蘭的筆跡：「廚房跳電，電鐘停在 8:50。9:20 復電。原因：熱水壺。」',
      initiallyAvailable: false,
      unlock: {
        suspectId: 'maid',
        condition: '偵探問到當晚有沒有停電、廚房的情況，或她 21 點之後做了什麼',
      },
      isRedHerring: false,
    },
    {
      id: 'c2',
      name: '書房現場',
      description:
        '林振邦倒在書桌旁，後腦有重擊傷口。茶杯打翻在地，書桌上平常用來壓帳單的銅製紙鎮不見了。',
      initiallyAvailable: true,
      isRedHerring: false,
    },
    {
      id: 'c3',
      name: '撕碎的借據',
      description: '書房字紙簍裡撕成數片的借據，借款人：林志遠，金額新台幣五萬元，日期是案發當天。',
      initiallyAvailable: true,
      isRedHerring: true,
      pointsToSuspectId: 'nephew',
    },
    {
      id: 'c4',
      name: '私人帳本',
      description:
        '林振邦書房抽屜裡的私人帳本，近三年有多筆茶行貨款被紅筆圈起，旁邊寫著「德明經手，查」。',
      initiallyAvailable: false,
      unlock: {
        suspectId: 'wife',
        condition: '偵探問到死者最近在煩惱什麼，或茶行的帳務狀況',
      },
      isRedHerring: false,
    },
  ],
  imagePrompts: {
    scene:
      'A 1970s Taiwanese Japanese-style two-story house study at night, wooden desk with scattered ledger books, a knocked-over porcelain teacup on the tatami-edged wooden floor, an empty spot on the desk where a brass paperweight used to be, warm desk lamp light, rain on the window',
    portraits: {
      butler:
        'A composed Taiwanese man in his fifties, neatly combed grey hair, white shirt and dark vest, 1970s',
      maid: 'A shy young Taiwanese woman in her early twenties, simple cotton blouse, hair tied back, 1970s',
      nephew: 'A restless Taiwanese man around thirty, slicked-back hair, loosened collar, 1970s',
      wife: 'A dignified Taiwanese woman in her sixties, pearl earrings, dark qipao, 1970s',
    },
  },
  meta: {
    createdAt: '2026-12-04T00:00:00.000Z',
    models: { big: 'handwritten', small: 'handwritten' },
    attempts: 0,
  },
};
