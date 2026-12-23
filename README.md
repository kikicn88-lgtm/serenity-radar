# Serenity 情報雷達 (`@aleabitoreddit` Auto-Tracker)

獨立於「波段作戰室」之外的專屬研究專案：透過 **GitHub Actions 每 2 小時自動追蹤** X 股票大神 **Serenity（`@aleabitoreddit`／白毛股神）** 的公開新動態、AI 供應鏈瓶頸研究與市場觀點，並提供 iPhone 專屬 PWA 閱讀介面。

- **線上 iPhone 網址**：https://kikicn88-lgtm.github.io/serenity-radar/
- **搭配波段作戰室**：https://kikicn88-lgtm.github.io/my-trading-cockpit/

## 自動追蹤機制

- 排程腳本：[`.github/workflows/sync-serenity.yml`](.github/workflows/sync-serenity.yml) 每 2 小時執行 [`scripts/fetch_serenity.py`](scripts/fetch_serenity.py)，自動抓取最新公開快訊與動態，去重分類後寫入 [`data/feed.json`](data/feed.json) 並觸發 GitHub Pages 更新。
- 您也可以隨時到 GitHub **Actions → Sync Serenity Radar → Run workflow** 手動立即同步。

## 選配：開啟 iPhone 即時推播（Telegram）或官方 X API

在 GitHub Repository 的 **Settings → Secrets and variables → Actions** 新增下列機密即可啟用（未設定時仍會透過公開新聞源自動運作）：

| Secret 名稱 | 用途 |
| :--- | :--- |
| `TELEGRAM_BOT_TOKEN` | 偵測到 Serenity 新動態時自動推播通知到您的 Telegram |
| `TELEGRAM_CHAT_ID` | 接收推播的 Telegram 聊天室 ID |
| `X_BEARER_TOKEN` | （選填）若您有官方 X API v2 Bearer Token，可直接抓取 `@aleabitoreddit` 原始推文 |

> **免責聲明**：本工具僅整理公開資訊與供應鏈研究框架，不構成投資建議。高波動小盤股務必搭配嚴格 1R 風控與停損紀律。
