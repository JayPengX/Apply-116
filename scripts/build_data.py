"""Build the compact data file the app embeds: build/app-data.json

Sources (see README "資料來源"):
  data/source/departments_116.json   116 校系分則 (甄選會) + 115 一階篩選結果 (double-read, verified)
  data/official/*.json               parsed by scripts/parse_official.py from official CEEC / CAC files

This script also applies reviewed corrections to the 115→116 matching (see MATCH_FIXES).
"""
import json, os, re, difflib, unicodedata, collections, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "source")
OFF = os.path.join(ROOT, "data", "official")
OUT = os.path.join(ROOT, "build")
os.makedirs(OUT, exist_ok=True)

SUBJ = {"國文": "國", "英文": "英", "數學A": "數A", "數學B": "數B", "社會": "社", "自然": "自", "英聽": "聽"}
ORDER = ["國", "英", "數A", "數B", "社", "自"]

# 115→116 pairs the old fuzzy matcher accepted as "same name" but that are different departments.
# Reviewed by hand on 2026-11-17 against the official 115 分發標準一覽表 names.
# Bump when any source data changes (kept fixed so builds are reproducible).
DATA_VERSION = "2026-11-17"

MATCH_FIXES_REMOVE = {
    ("033", "體育學系(公費生)"): "115 申請入學沒有「體育學系(公費生)」（舊比對誤配到「教育學系(公費生)」，已移除）",
    ("035", "教育學系(公費生)"): "115 申請入學沒有「教育學系(公費生)」（舊比對誤配到「體育學系(公費生)」，已移除）",
    ("056", "中國音樂學系擦弦組"): "115 申請入學沒有「擦弦組」（舊比對誤配到「彈弦組」，是不同樂器組，已移除）",
}

# 116 系 renamed from a 115 系 (116 code → 115 name, and how we know). Only clean one-to-one renames: the new name
# is in 116, the old one is gone, the 組 line up, and either ColleGo! (教育部 大學選才平台) states the rename or the
# 116 校系分則 shows the same 系 under the new name. Their 落點 use the old name's 115 一階 results, capped at 應該過.
_CG = "ColleGo! 學系介紹寫 116 學年度起更名"
_SAME = "116 校系分則只有新名、沒有舊名，組別一一對應"
RENAMES = {
    "006422": ("資訊科學系", _CG), "006432": ("資訊科學系(跨領域組)", _CG),
    "006442": ("資訊科學系(APCS組)", _CG), "006452": ("資訊科學系(資安組)", _CG),
    "032282": ("資訊科學系", _CG),
    "035142": ("資訊科學系", _CG), "035152": ("資訊科學系(APCS組)", _CG), "035162": ("資訊科學系(資安組)", _CG),
    "030122": ("化工與材料工程學系(材料工程組)", _SAME), "030132": ("化工與材料工程學系(化學工程組)", _SAME),
    "035112": ("應用物理暨化學系電子物理組", _SAME), "035122": ("應用物理暨化學系應用化學組", _SAME),
    "041332": ("紫荊不分系學士學位學程", _SAME),
    "058352": ("科技學院學士班", _SAME), "058362": ("科技學院學士班(資安組)", _SAME),
    "110092": ("電影與創意媒體學系", _SAME),
    "113032": ("企業管理學系", "116 校系分則備註寫自 2027 年更名，沿用企管系的校系代碼"),
}
_CUT_SUB = [("數學A", "數A"), ("數學B", "數B"), ("國文", "國"), ("英文", "英"), ("社會", "社"), ("自然", "自"),
            ("數A", "數A"), ("數B", "數B"), ("國", "國"), ("英", "英"), ("社", "社"), ("自", "自")]


def raw_cut(raw):
    """'英文+數學B18' → {raw, subj: ['英','數B'], v: 18} (the 115 篩選結果's own wording)."""
    m = re.fullmatch(r"\(?(.+?)\)?(\d+(?:\.\d+)?)", raw or "")
    if not m:
        return {"raw": raw, "subj": None, "v": None}
    body, v = m.group(1).replace("+", "").replace("(", "").replace(")", ""), float(m.group(2))
    v = int(v) if v.is_integer() else v
    subs, i = [], 0
    while i < len(body):
        for a, b in _CUT_SUB:
            if body.startswith(a, i):
                subs.append(b); i += len(a); break
        else:
            return {"raw": raw, "subj": None, "v": v}
    return {"raw": raw, "subj": subs, "v": v}


# Subjects of a 115 組合 (summed) stage that screened nobody: the 115 篩選結果 lists combinations only through their
# cuts, so a combination without a cut needs the official 115 校系分則. Checked on 2026-11-17 against
# https://www.cac.edu.tw/apply115/system/ColQry_115xappLyfOrStu_Azd5gP29/html/115_<code>.htm
COMBO115 = {
    "099202": ["國", "英", "數A", "社"],  # 臺北大學財政學系(飛鳶組): 篩選 國英數A社 ×7
}

# School main-campus city (校本部). Department names that state a campus override this.
CITY = {
    "001": "臺北市", "002": "臺北市", "003": "臺中市", "004": "臺南市", "005": "臺北市", "006": "臺北市",
    "007": "高雄市", "008": "桃園市", "009": "臺中市", "011": "新竹市", "012": "臺中市", "013": "新竹市",
    "014": "新北市", "015": "臺中市", "016": "桃園市", "017": "臺北市", "018": "臺中市", "019": "臺北市",
    "020": "新北市", "021": "基隆市", "022": "高雄市", "023": "彰化縣", "026": "臺中市", "027": "高雄市",
    "028": "臺北市", "030": "桃園市", "031": "臺中市", "032": "臺北市", "033": "臺南市", "034": "花蓮縣",
    "035": "臺北市", "036": "屏東縣", "038": "臺東縣", "039": "桃園市", "040": "桃園市", "041": "嘉義縣",
    "042": "彰化縣", "044": "新北市", "045": "高雄市", "046": "臺北市", "047": "臺北市", "050": "臺北市",
    "051": "臺南市", "056": "新北市", "058": "南投縣", "059": "嘉義縣", "060": "臺中市", "063": "臺南市",
    "065": "新竹市", "079": "新北市", "099": "新北市", "100": "嘉義市", "101": "高雄市", "108": "花蓮縣",
    "109": "臺北市", "110": "桃園市", "112": "臺南市", "113": "臺南市", "130": "宜蘭縣", "134": "臺中市",
    "150": "宜蘭縣", "151": "苗栗縣", "152": "新北市", "153": "金門縣",
}
REGION = {
    "北": ["臺北市", "新北市", "基隆市", "桃園市", "新竹市", "新竹縣", "宜蘭縣"],
    "中": ["苗栗縣", "臺中市", "彰化縣", "南投縣", "雲林縣"],
    "南": ["嘉義市", "嘉義縣", "臺南市", "高雄市", "屏東縣"],
    "東": ["花蓮縣", "臺東縣"],
    "離島": ["金門縣", "澎湖縣", "連江縣"],
}
CAMPUS = [("臺北校區", "臺北市"), ("台北校區", "臺北市"), ("桃園校區", "桃園市"), ("高雄校區", "高雄市")]

SPECIAL = [  # (category, regex on dept name)
    ("青儲", r"青年儲蓄帳戶"),
    ("扶弱", r"希望組|晨光招生|向日葵|薪火招生|興翼招生|成星招生|政星招生|飛鳶組|展翼組|薪傳組|韶光組"),
    ("公費", r"公費"),
]


def norm(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"[\s\-_–．‧.・()]", "", s).replace("學系", "系").replace("覧", "覽")
    return s


def num(x):
    if x in (None, "", "--", "-"):
        return None
    try:
        v = float(str(x).replace("*", ""))
        return int(v) if v.is_integer() else v
    except ValueError:
        return None


def parse_subject_key(name):
    """'國英數A自' -> ['國','英','數A','自']; '英文' -> ['英']"""
    if name in SUBJ:
        return [SUBJ[name]]
    out, i = [], 0
    while i < len(name):
        for tok in ("數A", "數B", "國", "英", "社", "自"):
            if name.startswith(tok, i):
                out.append(tok)
                i += len(tok)
                break
        else:
            return None
    return out


APCS = {"APCS識讀": "識", "APCS實作": "實", "程式識讀": "識", "程式實作": "實"}


def parse_cut(c):
    raw = c["raw"]
    if c.get("subj"):
        return {"raw": raw, "s": c["subj"], "v": c["v"]}
    body = re.sub(r"[\d.]+$", "", raw).strip("()")
    parts = body.split("+")
    if all(p in APCS for p in parts):
        return {"raw": raw, "s": [APCS[p] for p in parts], "v": c["v"], "apcs": 1}
    return {"raw": raw, "s": None, "v": c["v"]}  # 術科 (music / art / PE)


def date_list(s):
    """'116.5.14 至 116.5.15' / '116.5.14 116.5.16' -> ['05-14','05-15'] (ranges expanded)"""
    s = s or ""
    out = []
    toks = re.findall(r"116\.(\d{1,2})\.(\d{1,2})|(至)", s)
    prev = None
    rng = False
    for m, d, z in toks:
        if z:
            rng = True
            continue
        cur = datetime.date(2027, int(m), int(d))
        if rng and prev:
            x = prev + datetime.timedelta(days=1)
            while x <= cur:
                out.append(x)
                x += datetime.timedelta(days=1)
        else:
            out.append(cur)
        prev = cur
        rng = False
    return sorted(set(x.strftime("%m-%d") for x in out))


UAC_STRIP = r"[(（][^)）]*[)）]|[A-Z甲乙丙丁]組$|學士學位學程|學位學程|學程|學系|系"


def uac_base(n):
    return norm(re.sub(UAC_STRIP, "", re.sub(UAC_STRIP, "", n)))


def build_uac(school_list, depts):
    """分發入學 系組 (116 分則 + 115 最低錄取分數), with 學群 and city borrowed from the same 申請 系."""
    path = os.path.join(OFF, "uac116.json")
    if not os.path.exists(path):
        return None
    U = json.load(open(path))
    sid_of = {s["n"]: s["id"] for s in school_list}
    by_school = collections.defaultdict(list)
    for d in depts:
        by_school[d["sid"]].append(d)
    r115 = U["r115"]
    by_name115 = {(v["s"], norm(v["n"])): c for c, v in r115.items()}
    out, no_school, no_ref, no_group = [], set(), [], 0
    for d in U["depts"]:
        sid = sid_of.get(d["s"])
        if not sid:
            no_school.add(d["s"])
            continue
        # 115: same code and the same 系 name, else the same name under another code
        c115 = d["c"] if d["c"] in r115 and r115[d["c"]]["s"] == d["s"] and norm(r115[d["c"]]["n"]) == norm(d["n"]) else by_name115.get((d["s"], norm(d["n"])))
        via = None
        if not c115:  # renamed or split since 115 (光電系 → 光電系(半導體組)): the one 115 系 with the same base name
            near = [c for c, v in r115.items() if v["s"] == d["s"] and uac_base(v["n"]) == uac_base(d["n"])]
            if len(near) == 1:
                c115, via = near[0], r115[near[0]]["n"]
        ref = None
        if c115:
            x = r115[c115]
            mine = sorted(("術" if u["x"] == "術科" else u["k"], u["w"]) for u in d["use"])
            theirs = sorted((u["k"], u["w"]) for u in x["use"])
            ref = {"cut": x["cut"], "adm": x["adm"], "tie": x["tie"]}
            if mine != theirs:
                ref["use"] = x["use"]
            if c115 != d["c"]:
                ref["code"] = c115
            if via:
                ref["via"] = via
        else:
            no_ref.append(d["s"] + d["n"])
        # 學群 and city from the 申請 系 with the closest name in the same school
        cands = sorted(((difflib.SequenceMatcher(None, uac_base(a["n"]), uac_base(d["n"])).ratio(), a) for a in by_school[sid]), key=lambda t: -t[0])
        twin = cands[0][1] if cands and cands[0][0] >= 0.8 else None
        if not twin:
            no_group += 1
        out.append({
            "c": d["c"], "sid": sid, "n": d["n"], "q": d["q"], "th": d["th"],
            "use": [{"k": u["k"], "x": u["x"], "w": u["w"]} for u in d["use"]],
            "note": d["note"], "g": twin["g"] if twin else [], "city": twin["city"] if twin else CITY.get(sid, ""),
            "twin": twin["c"] if twin else None, "r115": ref,
        })
    cum = lambda t: [t.get(str(v), t.get(v, [0, 0]))[1] if (str(v) in t or v in t) else None for v in range(61)]
    def fill(t):
        a = cum(t)
        for v in range(59, -1, -1):  # 級分 nobody got: the count at or above is the one above it
            if a[v] is None:
                a[v] = a[v + 1] if v < 60 and a[v + 1] is not None else 0
        return a
    print("uac", len(out), "系組; no 115 ref", len(no_ref), "; no 學群", no_group, "; unknown schools", sorted(no_school))
    return {"depts": out, "ast": {k: fill(t) for k, t in U["ast"].items()}, "g60": {k: fill(t) for k, t in U["gsat60"].items()}, "astStd": U["astStd"]}


def main():
    src = json.load(open(os.path.join(SRC, "departments_116.json")))
    depts = src["departments"]
    pct = json.load(open(os.path.join(OFF, "ceec115_pct.json")))
    stds = json.load(open(os.path.join(OFF, "ceec_standards.json")))["standards"]
    entr = json.load(open(os.path.join(OFF, "cac115_entrance.json")))["depts"]
    vul = set(json.load(open(os.path.join(OFF, "cac116_vulnerable.json")))["codes"])

    names115 = collections.defaultdict(list)
    for code, e in entr.items():
        names115[code[:3]].append((code, e["name"]))
    sieve115 = json.load(open(os.path.join(SRC, "sieve_115_verified.json")))["schools"]

    schools = {}
    out = []
    fixes = []
    for r in depts:
        sid = r["code"][:3]
        schools.setdefault(sid, r["school"])
        name = r["dept"]
        # ---- 116 subjects
        subs = []
        for s in r["sat_subjects"]:
            if s["subject"] == "--":  # 不參採學測 (術科校系)
                continue
            parts = parse_subject_key(s["subject"])
            if parts is None and s["subject"] != "英聽":
                raise SystemExit("unknown subject " + s["subject"])
            k = "聽" if s["subject"] == "英聽" else "".join(parts)
            subs.append({"k": k, "p": None if k == "聽" else parts, "t": s["threshold"],
                         "m": num(s["screen_multiple"]), "w": num(s["weight"])})
        arts = None
        if r.get("arts_exam"):
            items = []
            for it in r["arts_exam"]["items"]:
                if it["item"] in APCS:
                    t = num((it["threshold"] or "").replace("級", ""))
                    subs.append({"k": "APCS" + APCS[it["item"]], "p": [APCS[it["item"]]], "t": t,
                                 "m": num(it["screen_multiple"]), "w": num(it["weight"]), "apcs": 1})
                else:
                    items.append({"i": it["item"], "t": None if it["threshold"] in (None, "--") else it["threshold"],
                                  "m": num(it["screen_multiple"]) or (None if it["screen_multiple"] in (None, "--") else it["screen_multiple"]),
                                  "w": num(it["weight"])})
            if items:
                arts = {"items": items, "p": r["arts_exam"].get("percent")}
        # ---- 115 reference
        ref = r["ref115_sieve"]
        why = r["ref115_why"]
        if not ref and r["code"] in RENAMES:
            old, how = RENAMES[r["code"]]
            row = [x for x in sieve115.get(sid, []) if x["name"] == old]
            if len(row) != 1:
                raise SystemExit(f"rename {r['code']} {name}: 115 has {len(row)} rows named {old}")
            x = row[0]
            ref = {"code115": x["code"], "name": old, "gender": x.get("gender") or "無", "quota": x.get("quota"),
                   "mult": x.get("mult") or {}, "cut": [raw_cut(c) for c in x.get("cuts") or []],
                   "table": x.get("table"), "note": x.get("note") or "", "majors": None,
                   "via": f"更名前的「{old}」（{how}）", "rename": True}
        if ref and (sid, name) in MATCH_FIXES_REMOVE:
            why = MATCH_FIXES_REMOVE[(sid, name)]
            fixes.append((r["code"], name, ref["name"]))
            ref = None
        r115 = None
        if ref:
            via = ref.get("via")
            if not via and norm(ref["name"]) != norm(name):
                via = f"名稱相近的去年「{ref['name']}」（不是完全同名，請自行確認是否同一系組）"
            e = entr.get(ref["code115"])
            entrance = None
            if e:
                entrance = [{"g": x["gender"], "a": x["arts"], "s": x["std"]} for x in e["rows"] if x["cat"] == "招生"]
            r115 = {
                "code": ref["code115"], "name": ref["name"], "via": via, "q": ref["quota"],
                "mult": {k: num(v) for k, v in ref["mult"].items()},
                "cut": [parse_cut(c) for c in ref["cut"]],
                "chg": bool(ref.get("screen_changed")), "table": ref.get("table"),
                "majors": [{"major": m["major"], "q": m.get("quota"), "cut": [parse_cut(c) for c in m["cut"]]}
                           for m in (ref.get("majors") or [])] or None,
                "gender": ref.get("gender"), "entr": entrance,
                "note": ref.get("note") or "",
            }
            if ref.get("rename"):
                r115["ren"] = 1
            if ref["code115"] in COMBO115 and "組合" in ref["mult"]:
                r115["combo"] = COMBO115[ref["code115"]]
        near = None
        if not r115:
            cands = sorted(((difflib.SequenceMatcher(None, norm(n), norm(name)).ratio(), c, n)
                            for c, n in names115[sid]), reverse=True)
            base = norm(re.sub(r"[(（][^)）]*[)）]", "", name))
            same_base = [n for score, c, n in cands if norm(re.sub(r"[(（][^)）]*[)）]", "", n)) == base]
            near = (same_base or [n for score, c, n in cands if score >= 0.85])[:2] or None
        city = CITY[sid]
        for tag, cty in CAMPUS:
            if tag in name:
                city = cty
        cats = [c for c, rx in SPECIAL if re.search(rx, name)]
        if arts:
            cats.append("術科")
        if any(s.get("apcs") for s in subs):
            cats.append("APCS")
        out.append({
            "c": r["code"], "sid": sid, "n": name, "g": r["groups"], "q": r["quota"], "ei": r["expected_interviewees"],
            "gen": r["gender"], "sub": subs, "arts": arts, "sp": r["sat_percent"],
            "st2": [{"i": x["item"], "p": x["percent"], "t": x["threshold"]} for x in r["stage2_items"]],
            "rv": r["review_items"], "rn": r["review_notes"], "iv": r["interview_notes"],
            "idate": r["interview_date"], "idays": date_list(r["interview_date"]),
            "dd": r["doc_deadline"], "rd": r["result_date"], "fee": r["fee"],
            "tbS": r["tiebreak_screen"], "tbT": r["tiebreak_total"], "notes": r["notes"],
            "url": r["official_url"], "city": city, "cats": cats, "vul": r["code"] in vul,
            "extra": {k: r[k] for k in ("indigenous_extra", "offshore_extra", "vision_extra") if r[k] not in (None, "無", "--", 0)},
            "r115": r115, "why": why if not r115 else None, "near": near,
        })

    school_list = [{"id": k, "n": v, "pub": bool(re.match(r"^(國立|臺北市立|高雄市立|市立)", v)), "city": CITY[k]}
                   for k, v in sorted(schools.items())]
    # each school's 共通說明事項 (scripts/fetch_school_notes.py): its own limit on how many 系 you may apply to, the
    # 第二階段 報名繳費 window and 審查資料 deadline, and its 重要事項說明
    notes_f = os.path.join(OFF, "cac116_schools.json")
    if os.path.exists(notes_f):
        sn = json.load(open(notes_f))["schools"]
        md = lambda s: (lambda m: f"{int(m[1]):02d}-{int(m[2]):02d}" if m else None)(re.search(r"(\d+)月(\d+)日[^至]*止", s or ""))
        for s in school_list:
            x = sn.get(s["id"])
            if not x:
                continue
            sec = dict(x["sections"])
            s.update({"lim": x["limit"], "limT": x["limitText"].lstrip("※"), "pay": x["pay"], "payEnd": md(x["pay"]),
                      "up": x["upload"], "imp": sec.get("重要事項說明", "")})
    std = {y: v for y, v in stds.items() if int(y) >= 113}
    data = {
        "built": DATA_VERSION,
        "fetched116": src.get("fetched"),
        "schools": school_list,
        "regions": REGION,
        "std": std,
        "pct": pct["tables"],
        "depts": out,
        "uac": build_uac(school_list, out),
    }
    path = os.path.join(OUT, "app-data.json")
    json.dump(data, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print("depts", len(out), "with 115 ref", sum(1 for d in out if d["r115"]), "fixes", fixes,
          "size", os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    main()
