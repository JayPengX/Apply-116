#!/usr/bin/env python3
"""Each school's 共通說明事項 for 116 申請入學 (甄選會 校系分則查詢, mobile site): how many 系 you may apply to there,
the 第二階段 報名 and 審查資料 dates, and the school's 重要事項說明 (校內聯合分發, 優先錄取, fee rules…).

Polite: one request at a time with pauses; the site answers 「流量過大」 when hit too fast, and we retry later.
Usage: python3 scripts/fetch_school_notes.py [cache_dir]   → data/official/cac116_schools.json
"""
import html
import json
import os
import re
import subprocess
import sys
import time
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "official", "cac116_schools.json")
URL = "https://www.cac.edu.tw/mobile_apply116/coLqrys_appLyk_cK84rTs6/m_ComData.php?ColNo={}"
CN = {"一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6}


def get(sid, cache):
    f = os.path.join(cache, f"{sid}.htm") if cache else None
    if f and os.path.exists(f):
        t = open(f, encoding="utf-8", errors="replace").read()
        if "共通說明事項：" in t:
            return t
    for i in range(6):
        t = subprocess.run(["curl", "-sSL", "-m", "40", URL.format(sid)], capture_output=True).stdout.decode("utf-8", "replace")
        if "共通說明事項：" in t:
            if f:
                open(f, "w", encoding="utf-8").write(t)
            return t
        time.sleep(6 * (i + 1))
    raise SystemExit(f"{sid}: no page")


def text(h):
    h = re.sub(r"(?i)<br\s*/?>|</li>|</p>", "\n", h)
    h = re.sub(r"(?i)<li[^>]*>", "\n", h)
    t = html.unescape(re.sub(r"<[^>]+>", "", h))
    return "\n".join(x.strip() for x in t.splitlines() if x.strip())


def limit_of(t):
    """How many 系(組) of this school one student may apply to (None = no school limit beyond the 6 overall)."""
    t = re.sub(r"\s", "", t)
    if re.search(r"不限|無限制|不另設限", t) and not re.search(r"但最高|但至多|但最多|為限", t):
        return None
    m = re.search(r"限填([一二兩三四五六\d])(?:個)?學?系", t) \
        or re.search(r"(?:最高|最多|至多|上限|僅能|只能|可選填|可報名|可申請)(?:以|為|選填|報名|申請)?([一二兩三四五六\d])(?:個)?學?系", t) \
        or re.search(r"以([一二兩三四五六\d])(?:個)?學?系(?:\(組\)|（組）|組)?(?:\(含\)|（含）)?為限", t) \
        or re.search(r"([一二兩三四五六\d])(?:個)?學?系(?:\(組\)|（組）|組)?(?:\(含\)|（含）)?為限", t)
    if not m:
        return None
    v = m.group(1)
    return int(v) if v.isdigit() else CN[v]


def parse(h):
    name = re.search(r"共通說明事項：([^<]+)<", h).group(1).strip()
    secs = []
    for m in re.finditer(r'<div id="query_shell_import(\d+)">.*?</span>([^<]+)</div>', h, re.S):
        n, title = m.group(1), m.group(2).strip()
        b = h.find(f'<div id="query_list_import{n}">', m.end())
        e = min([x for x in (h.find('<div id="query_shell_import', b + 10), h.find("<div class=query_txtcenter>", b + 10), h.find("</body>", b)) if x > 0])
        secs.append([title, text(h[b:e])])
    d = dict(secs)
    lim_t = d.get("可選填學系(組)數", "")
    dates = d.get("第二階段甄試報名(繳費)及審查資料繳交方式說明", "")
    pay = re.search(r"報名\(繳費\)期間：\s*(.+)", dates)
    up = re.search(r"審查資料上傳截止日期：\s*(.+)", dates)
    return {"name": name, "limit": limit_of(lim_t), "limitText": lim_t,
            "pay": pay.group(1).strip() if pay else None, "upload": up.group(1).strip() if up else None,
            "sections": secs}


def main():
    cache = sys.argv[1] if len(sys.argv) > 1 else None
    src = json.load(open(os.path.join(ROOT, "data", "source", "departments_116.json")))["departments"]
    sids = sorted({d["code"][:3] for d in src})
    out = {}
    for sid in sids:
        out[sid] = parse(get(sid, cache))
        if not cache:
            time.sleep(3)
    json.dump({"source": "大學甄選入學委員會 116 申請入學 校系分則查詢：共通說明事項", "url": URL.format("<校代碼>"),
               "fetched": date.today().isoformat(), "schools": out}, open(OUT, "w"), ensure_ascii=False, indent=1)
    lim = {k: v["limit"] for k, v in out.items() if v["limit"]}
    print(len(out), "schools;", len(lim), "with a 系 limit:", lim)


if __name__ == "__main__":
    main()
