# 《審問室》AI 推理劇場

AI 生成命案、玩家審問 AI 嫌疑人的網頁推理遊戲。完整規格見 [SPEC.md](SPEC.md)。

## 開始

```bash
npm install
cp .env.example .env.local   # 填入金鑰
npm run dev                  # http://localhost:3000
```

## 指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 開發伺服器 |
| `npm run build` | 建置 |
| `npm test` | Vitest 單元測試 |
| `npm run lint` | ESLint |
| `npm run format` | Prettier 格式化 |
