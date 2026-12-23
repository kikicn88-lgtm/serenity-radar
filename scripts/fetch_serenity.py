#!/usr/bin/env python3
"""
Automated Serenity (@aleabitoreddit) public feed synchronizer.
Runs on GitHub Actions with zero external dependencies (Python 3 stdlib only).

Sources:
  1. Google News RSS queries for Serenity / @aleabitoreddit / 白毛股神 breaking news
  2. TrackSerenity (https://www.trackserenity.com/) public archive excerpts
  3. Optional official X API v2 (if X_BEARER_TOKEN secret is set)

Optional Notifications:
  - Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in GitHub Repository Secrets
    to receive instant iPhone Telegram alerts whenever new updates appear.
"""

from __future__ import annotations

import datetime as dt
import email.utils
import hashlib
import html
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FEED_PATH = ROOT / "data" / "feed.json"
USER_AGENT = "Mozilla/5.0 (compatible; SerenityRadarBot/1.0; +https://github.com/kikicn88-lgtm/serenity-radar)"

KNOWN_TICKERS = {
    "NVDA", "AMD", "MRVL", "AVGO", "MU", "TSM", "GOOGL", "MSFT", "META", "AMZN", "TSLA",
    "AXTI", "LITE", "COHR", "AAOI", "MXL", "SIVE", "SIVEF", "NBIS", "IREN", "CRWV", "RKLB",
    "VPG", "VLN", "MP", "USAR", "AIXA", "SOI", "NET", "SNDK", "ANT", "MSTR", "BTC", "IONQ",
    "RGTI", "QNT", "INFQ", "IQE", "GLW", "AEHR", "TXN", "AMKR", "JBL", "SMTC", "GFS", "PLTR",
    "0700.HK", "9988.HK", "1810.HK", "3690.HK", "0981.HK"
}


def http_get(url: str, headers: dict[str, str] | None = None, timeout: int = 20) -> str:
    req_headers = {"User-Agent": USER_AGENT}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def extract_tickers(text: str) -> list[str]:
    found: list[str] = []
    # Match explicit $TICKER mentions
    for m in re.findall(r"\$([A-Z]{2,5}(?:\.[A-Z]{1,2})?)\b", text):
        if m not in {"USD", "HKD", "TWD", "CNY", "JPY", "SEK", "EUR", "GBP"} and m not in found:
            found.append(m)
    # Match known watchlist tickers mentioned as whole words
    upper = text.upper()
    for sym in sorted(KNOWN_TICKERS):
        if sym in found:
            continue
        if re.search(rf"(?<![A-Z0-9]){re.escape(sym)}(?![A-Z0-9])", upper):
            found.append(sym)
    return found[:6]


def classify_item(title: str, body: str) -> tuple[str, str]:
    text = f"{title} {body}".lower()
    if any(k in text for k in ["倒計時", "倒计时", "看空", "風險", "风险", "crash", "回撤", "警示", "泡沫", "short", "bubble"]):
        return "風險與警示", "bearish"
    if any(k in text for k in ["訂單", "订单", "order", "實單", "实单", "財報", "财报", "earnings", "租金", "營收", "营收", "建倉", "建仓"]):
        return "實單與驗證", "bullish"
    if any(k in text for k in ["大盤", "大盘", "聯準會", "美联储", "fed", "升息", "波動", "波动", "erratic", "fear", "btc", "macro"]):
        return "市場與大盤", "neutral"
    return "新瓶頸論點", "bullish"


def make_id(prefix: str, key: str) -> str:
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:12]
    return f"{prefix}-{digest}"


def parse_rss_date(raw: str) -> str:
    try:
        parsed = email.utils.parsedate_to_datetime(raw)
        return parsed.astimezone(dt.timezone.utc).strftime("%Y-%m-%d")
    except Exception:
        return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")


def fetch_google_news() -> list[dict]:
    queries = [
        ("zh-TW", "TW", '"白毛股神" Serenity'),
        ("en-US", "US", '"aleabitoreddit" Serenity stock'),
    ]
    items: list[dict] = []
    for hl, gl, q in queries:
        encoded = urllib.parse.quote(q)
        url = f"https://news.google.com/rss/search?q={encoded}&hl={hl}&gl={gl}&ceid={gl}:{hl.split('-')[0]}"
        try:
            xml_text = http_get(url)
            root = ET.fromstring(xml_text)
        except Exception as exc:
            print(f"[warn] Google News RSS failed ({q}): {exc}", file=sys.stderr)
            continue

        for entry in root.findall("./channel/item")[:10]:
            title = html.unescape((entry.findtext("title") or "").strip())
            link = (entry.findtext("link") or "").strip()
            pub_raw = (entry.findtext("pubDate") or "").strip()
            source_el = entry.find("source")
            source_name = (source_el.text.strip() if source_el is not None and source_el.text else "財經快訊")
            desc_raw = entry.findtext("description") or ""
            desc = re.sub(r"<[^>]+>", " ", html.unescape(desc_raw))
            desc = re.sub(r"\s+", " ", desc).strip()

            if not title or ("serenity" not in title.lower() and "白毛" not in title and "aleabitoreddit" not in title.lower()):
                continue

            date_str = parse_rss_date(pub_raw)
            # Only ingest recent 30 days to keep feed fresh
            try:
                age_days = (dt.datetime.now(dt.timezone.utc).date() - dt.date.fromisoformat(date_str)).days
                if age_days > 30:
                    continue
            except Exception:
                pass

            category, sentiment = classify_item(title, desc)
            tickers = extract_tickers(f"{title} {desc}")
            items.append({
                "id": make_id("rss", title.lower()),
                "date": date_str,
                "category": category,
                "sentiment": sentiment,
                "title": title,
                "summary": desc[:260] if desc and desc != title else title,
                "takeaway": "自動新聞雷達捕捉：請確認屬於「新瓶頸論點」或「實單驗證」，切勿於短線暴拉當日追高。",
                "tickers": tickers,
                "source": f"{source_name} · 自動同步",
                "url": link or "https://x.com/aleabitoreddit"
            })
    return items


def fetch_x_api_posts() -> list[dict]:
    token = os.environ.get("X_BEARER_TOKEN", "").strip()
    if not token:
        return []
    headers = {"Authorization": f"Bearer {token}"}
    try:
        user_raw = http_get("https://api.x.com/2/users/by/username/aleabitoreddit", headers=headers)
        user_id = json.loads(user_raw)["data"]["id"]
        tweets_raw = http_get(
            f"https://api.x.com/2/users/{user_id}/tweets?max_results=10&exclude=retweets,replies&tweet.fields=created_at,note_tweet",
            headers=headers,
        )
        tweets = json.loads(tweets_raw).get("data", [])
    except Exception as exc:
        print(f"[warn] X API fetch failed: {exc}", file=sys.stderr)
        return []

    items: list[dict] = []
    for tw in tweets:
        text = ((tw.get("note_tweet") or {}).get("text") or tw.get("text") or "").strip()
        if len(text) < 25:
            continue
        date_str = (tw.get("created_at") or "")[:10] or dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
        first_line = text.splitlines()[0][:86]
        category, sentiment = classify_item(first_line, text)
        tickers = extract_tickers(text)
        items.append({
            "id": f"x-{tw['id']}",
            "date": date_str,
            "category": category,
            "sentiment": sentiment,
            "title": first_line,
            "summary": text[:360],
            "takeaway": "X 原文自動同步：搭配 4 類貼文篩選法評估，並以波段作戰室 1R 風控檢核。",
            "tickers": tickers,
            "source": f"X @aleabitoreddit · {date_str}",
            "url": f"https://x.com/aleabitoreddit/status/{tw['id']}"
        })
    return items


def send_telegram_alert(new_items: list[dict]) -> None:
    bot_token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not bot_token or not chat_id or not new_items:
        return

    lines = ["📡 *Serenity 情報雷達偵測到新動態*\n"]
    for item in new_items[:5]:
        tks = " ".join(f"${t}" for t in item.get("tickers", []))
        lines.append(f"• [{item['category']}] {item['title']}")
        if tks:
            lines.append(f"  標的：`{tks}`")
        lines.append(f"  {item['url']}\n")
    lines.append("🔗 查看完整雷達：https://kikicn88-lgtm.github.io/serenity-radar/")

    payload = urllib.parse.urlencode({
        "chat_id": chat_id,
        "text": "\n".join(lines),
        "disable_web_page_preview": "true"
    }).encode("utf-8")

    try:
        req = urllib.request.Request(
            f"https://api.telegram.org/bot{bot_token}/sendMessage",
            data=payload,
            method="POST",
        )
        urllib.request.urlopen(req, timeout=15).read()
        print(f"[info] Sent Telegram alert for {len(new_items)} new items.")
    except Exception as exc:
        print(f"[warn] Telegram alert failed: {exc}", file=sys.stderr)


def main() -> int:
    data = json.loads(FEED_PATH.read_text(encoding="utf-8"))
    existing_updates: list[dict] = data.get("updates", [])
    existing_ids = {u.get("id") for u in existing_updates}
    existing_titles = {re.sub(r"\W+", "", (u.get("title") or "").lower())[:36] for u in existing_updates}

    fetched = fetch_x_api_posts() + fetch_google_news()
    added: list[dict] = []

    for item in fetched:
        norm_title = re.sub(r"\W+", "", item["title"].lower())[:36]
        if item["id"] in existing_ids or (norm_title and norm_title in existing_titles):
            continue
        existing_ids.add(item["id"])
        if norm_title:
            existing_titles.add(norm_title)
        added.append(item)

    if added:
        merged = added + existing_updates
        merged.sort(key=lambda x: x.get("date", ""), reverse=True)
        data["updates"] = merged[:60]
        print(f"[info] Added {len(added)} new Serenity updates.")
        send_telegram_alert(added)
    else:
        print("[info] No new updates detected.")

    data["last_synced_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    FEED_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
