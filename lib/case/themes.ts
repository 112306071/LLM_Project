/**
 * AI 隨機生成時，程式先從這份清單抽一個主題，再請模型依主題寫案件
 * （讓模型自己選，容易每次都挑差不多的場景）。舊時代與現代各半。
 */
export const HISTORICAL_THEMES = [
  '1930 年代上海法租界的洋房',
  '1960 年代台北大稻埕的布行',
  '1970 年代台中的日式洋樓',
  '日治時期台南的老戲院',
  '民國初年江南的書香世家',
  '1980 年代香港的茶餐廳樓上',
  '1950 年代花蓮的林場宿舍',
  '1990 年代高雄的老牌唱片行',
] as const;

export const MODERN_THEMES = [
  '現代台灣山區的民宿',
  '現代大學的天文社觀測營',
  '現代新竹科技公司的加班夜',
  '現代台北的網紅合租公寓',
  '現代宜蘭度假飯店的婚禮前夜',
  '現代台中的私人醫美診所',
  '現代高雄的電競網咖包廂',
  '現代台南的文青選物咖啡店',
] as const;

export const THEMES = [...HISTORICAL_THEMES, ...MODERN_THEMES] as const;

export function pickTheme(random: () => number = Math.random): string {
  return THEMES[Math.floor(random() * THEMES.length)];
}
