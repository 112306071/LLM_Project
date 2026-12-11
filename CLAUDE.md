# CLAUDE.md

《審問室》：玩家挑選精選案件或由 AI 生成命案，再審問 AI 嫌疑人的網頁推理遊戲。期末專案。

**完整規格在 `SPEC.md`，動手前先讀相關章節。** 規格與程式衝突時，先問我，不要自行改規格。

## 指令

- `npm run dev`：開發伺服器
- `npm run build`：建置（每個里程碑結束前必須通過）
- `npm test`：Vitest 單元測試
- `npm run gen:case -- --difficulty easy`：在終端機生成一份案件並驗證，不通過會帶 feedback 重來，最多 3 次；類型、星等、共犯與動機由程式隨機抽（`--type <類型>`、`--stars <N>` 可指定；`--skip-verify` 略過 AI 驗證、`--resume <草稿>` 從中斷處繼續、`--show <案件檔>` 印出已存的案件）；結果存在 `tmp/cases/`
- `npm run gen:images`：精選案件的現場圖與頭像事先畫好（只用 OpenAI，已有的會跳過；`--case <id>` 指定案件、`--force` 重畫、`--dry-run` 只列出）；圖在 `public/cases/`，對照表 `data/cases/images.json`
- `npm run verify:case -- <案件檔>`：對案件跑結構檢查＋AI 驗證並寫回 `meta.verification`（`--all` 跑全部精選案件、`--structural-only` 只跑結構檢查不花額度）
- `npm run check:injection`：拿逼供、囚徒困境、提示詞注入話術實測精選案件的嫌疑人（會花 AI 額度；`--case <id>`、`--only <話術 id,…>`）

## 協作方式

- 一次只做 `SPEC.md` 第 10 節的**一個里程碑**。做完後：跑 build 與 test、對照該里程碑的驗收條件、把完成的項目在 SPEC.md 打勾，然後停下來回報，等我確認再進下一個。
- 遇到規格沒寫清楚的地方，選最簡單的做法並在回報中說明，不要擅自擴大範圍。
- 不要加入 SPEC 第 1.3 節「不做」的東西（帳號、資料庫、必須付費才能運作的服務；OpenAI 是選用的）。

## 不能違反的規則

1. **真相不能到瀏覽器。** `CaseFile` 只能以 `sealed`（AES-256-GCM 加密）形式離開後端；前端只用 `PublicCase`。新增任何 API 回應時都要檢查這點。
2. **嫌疑人只知道自己的事。** 組審問 prompt 時只放該嫌疑人的資料，不可把 `truth` 或其他人的 `actualActions`、`lies`、`secret` 放進去。
3. **LLM 輸出一律用 Zod 驗證**，失敗重試 1 次，再失敗回傳 `LLM_INVALID_OUTPUT`，不要讓遊戲壞掉。
4. **模型名稱、金鑰都從環境變數讀**，不要寫死在程式裡；`.env.local` 不要提交。
5. Prompt 只放在 `lib/case/prompts/`，以函式回傳字串。
6. 遇到 429 時後端不自動重試，丟出 `RATE_LIMITED`（附 `retryAfterSec`）；前端只在 `retryAfterSec ≤ 60` 時倒數後重試同一步（每步最多 5 次）。優先服務（`LLM_PROVIDER`，預設 Groq）每日額度用完時由 `lib/ai/llm.ts` 依 groq → gemini → openai 接力（只用有設定的），全部用完就提示改選精選案件。

## 慣例

- TypeScript strict；不用 `any`。
- 介面文字一律繁體中文；程式識別字用英文。
- 純邏輯（評分、加解密、結構檢查、`toPublicCase`、推理回顧）要有單元測試。
- 開發時測 UI 一律用 `data/cases/` 的精選案件，節省 AI 免費額度。
