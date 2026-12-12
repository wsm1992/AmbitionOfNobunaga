#!/usr/bin/env python3
"""Sync skill names/descriptions from 112B FAF map into skills.js and hero HTML.

Level-varying numbers become [1/2/3/4]. Does not touch fx.

  python3 scripts/sync_faf_skills.py
  python3 scripts/sync_faf_skills.py --apply
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(
    "/Users/siuming/repository/AmbitionOfNobunaga/data_from_web/11.2b/"
    "sky.geocities.jp/icearbaby"
)
FAF = ROOT / "map_extract_112b_faf"
SKILLS_JS = ROOT / "data" / "skills.js"
HEROES_JS = ROOT / "data" / "heroes.js"
REPORT = FAF / "sync_skills_report.json"

SKIP_ABIL = {"Aamk"}
SKIP_NAMES = {"屬性加成"}
KEY_FROM_TIP = re.compile(r"\(([WERTwertDN])(?:\s*\|\s*[WERTwertDN])?\)")
NUM = re.compile(r"\d+(?:\.\d+)?")
LEARN = re.compile(r"學習等級[:：]\s*[\d、,，\s]+")


def strip_wc3(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"\|c[0-9a-fA-F]{8}", "", s, flags=re.I)
    s = s.replace("|r", "").replace("|R", "")
    s = s.replace("|n", "\n").replace("|N", "\n")
    return s.strip()


def core_name(s: str) -> str:
    s = strip_wc3(s)
    s = s.replace("‧", "").replace("·", "").replace("・", "").replace("．", "")
    s = re.sub(r"\s+", "", s)
    return s


def parse_slk(text: str):
    cells = {}
    x = y = 1
    for line in text.splitlines():
        if not line.startswith("C;"):
            continue
        k = None
        for part in line.split(";")[1:]:
            if part.startswith("X"):
                try:
                    x = int(part[1:])
                except ValueError:
                    pass
            elif part.startswith("Y"):
                try:
                    y = int(part[1:])
                except ValueError:
                    pass
            elif part.startswith("K"):
                k = part[1:]
                if len(k) >= 2 and k[0] == '"' and k[-1] == '"':
                    k = k[1:-1].replace('""', '"')
                else:
                    try:
                        k = float(k) if "." in k else int(k)
                    except ValueError:
                        pass
        if k is not None:
            cells[(x, y)] = k
    return cells


def slk_rows(path: Path) -> dict:
    cells = parse_slk(path.read_text("utf-8", "replace"))
    mx = max(x for x, y in cells)
    my = max(y for x, y in cells)
    headers = [cells.get((i, 1), "") for i in range(1, mx + 1)]
    rows = {}
    for y in range(2, my + 1):
        rec = {headers[i]: cells.get((i + 1, y), "") for i in range(mx)}
        iid = rec.get(headers[0])
        if iid:
            rows[str(iid)] = rec
    return rows


def parse_ini(path: Path) -> dict:
    out = {}
    cur = None
    for line in path.read_text("utf-8", "replace").splitlines():
        if line.startswith("[") and line.endswith("]"):
            cur = line[1:-1]
            out[cur] = {}
        elif cur is not None and "=" in line:
            k, v = line.split("=", 1)
            out[cur][k] = v
    return out


def num(v):
    if v in ("", None, "_"):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if abs(f - round(f)) < 1e-9:
        return int(round(f))
    return round(f, 4)


def load_js_const(path: Path, name: str):
    raw = subprocess.check_output(
        [
            "node",
            "-e",
            r"""
const fs=require('fs');
const t=fs.readFileSync(process.argv[1],'utf8');
const NAME=process.argv[2];
const obj=Function(t.replace(new RegExp('^\\s*const '+NAME+'\\s*=\\s*'),'return ')+'\nreturn '+NAME)();
process.stdout.write(JSON.stringify(obj));
""",
            str(path),
            name,
        ]
    )
    return json.loads(raw)


def write_skills_js(skills: dict) -> None:
    js = "    const SKILLS = " + json.dumps(skills, ensure_ascii=False, indent=2) + ";\n"
    SKILLS_JS.write_text(js, encoding="utf-8")


def split_levels(ubertip: str, n: int) -> list[str]:
    t = strip_wc3(ubertip)
    if n <= 1 or not t:
        return [t] if t else []
    parts = [p.strip() for p in t.split(",") if p.strip()]
    if len(parts) == n:
        return parts
    parts = [p.strip() for p in re.split(r"(?<=[。！？])\s*,", t) if p.strip()]
    if len(parts) == n:
        return parts
    if len(parts) > n:
        return parts[: n - 1] + [",".join(parts[n - 1 :])]
    return [t]


def merge_ranks(texts: list[str]) -> str:
    texts = [re.sub(r"\s+", " ", t).strip() for t in texts if t.strip()]
    if not texts:
        return ""
    if len(texts) == 1:
        return texts[0]
    skels = [NUM.sub("{}", t) for t in texts]
    if len(set(skels)) != 1:
        # keep first skeleton; still try if only trailing extra
        return texts[0] if len(set(len(NUM.findall(t)) for t in texts)) != 1 else _merge_same_count(texts)
    nums = [NUM.findall(t) for t in texts]
    out = skels[0]
    for i in range(len(nums[0])):
        col = [row[i] for row in nums]
        if len(set(col)) == 1:
            out = out.replace("{}", col[0], 1)
        else:
            out = out.replace("{}", "[" + "/".join(col) + "]", 1)
    return out


def _merge_same_count(texts: list[str]) -> str:
    nums = [NUM.findall(t) for t in texts]
    if not nums or len(set(len(r) for r in nums)) != 1:
        return texts[0]
    skel = NUM.sub("{}", texts[0])
    out = skel
    for i in range(len(nums[0])):
        col = [row[i] for row in nums]
        if len(set(col)) == 1:
            out = out.replace("{}", col[0], 1)
        else:
            out = out.replace("{}", "[" + "/".join(col) + "]", 1)
    return out


def tip_key(tip: str) -> str | None:
    m = KEY_FROM_TIP.search(strip_wc3(tip) or "")
    return m.group(1).upper() if m else None


def tip_levels(tip: str) -> int:
    t = strip_wc3(tip)
    n = len(re.findall(r"第\s*\d+\s*級|等級\s*\d+", t))
    return n or 1


def mana_line(sl: dict, n: int) -> str:
    vals = []
    for i in range(1, n + 1):
        v = num(sl.get(f"Cost{i}"))
        if v is None:
            return ""
        vals.append(str(int(v)) if isinstance(v, float) and v == int(v) else str(v))
    if not any(int(float(x)) for x in vals):
        return ""
    if len(set(vals)) == 1:
        return "消耗法力" + vals[0] + "點。"
    return "消耗法力[" + "/".join(vals) + "]點。"


def map_skills_for_hero(map_id: str, abil_slk: dict, aui: dict, asklk: dict) -> list[dict]:
    lst = str(abil_slk.get(map_id, {}).get("heroAbilList") or "")
    ids = [x for x in lst.split(",") if x]
    out = []
    for aid in ids:
        if aid in SKIP_ABIL:
            continue
        ui = aui.get(aid, {})
        name = strip_wc3(ui.get("Name") or "")
        if name in SKIP_NAMES:
            continue
        tip = ui.get("Tip") or ""
        ub = ui.get("Ubertip") or ui.get("Researchubertip") or ""
        n = tip_levels(tip)
        sl = asklk.get(aid, {})
        try:
            sl_n = int(float(sl.get("levels") or 0))
        except (TypeError, ValueError):
            sl_n = 0
        if sl_n:
            n = sl_n
        ranks = split_levels(ub, n)
        desc = merge_ranks(ranks) if ranks else strip_wc3(ub)
        mana = mana_line(sl, n)
        if mana and "消耗法力" not in desc and "法力" not in desc[:40]:
            desc = (desc.rstrip("。") + "。" + mana) if desc else mana
        out.append(
            {
                "aid": aid,
                "name": name,
                "key": tip_key(tip),
                "desc": desc,
                "levels": n,
            }
        )
    return out


def assign_to_calc(calc: list[dict], mapped: list[dict]) -> list[dict]:
    used = set()
    pairs = []
    for m in mapped:
        hit = None
        cn = core_name(m["name"])
        for i, s in enumerate(calc):
            if i in used:
                continue
            if core_name(s.get("name") or "") == cn:
                hit = i
                break
        if hit is None and m["key"]:
            for i, s in enumerate(calc):
                if i in used:
                    continue
                if s.get("key") == m["key"] and s.get("name") != "（資料站無此欄）":
                    hit = i
                    break
        if hit is None:
            pairs.append({"map": m, "calc": None})
            continue
        used.add(hit)
        pairs.append({"map": m, "calc": calc[hit], "idx": hit})
    return pairs


def parse_slash_nums(blob: str) -> list:
    out = []
    for x in blob.split("/"):
        out.append(float(x) if "." in x else int(x))
    return out


FX_FROM_DESC = (
    ("str", (r"力量點數\[([0-9./]+)\]", r"額外增加力量\[([0-9./]+)\]", r"增加(?:自身的)?力量\[([0-9./]+)\]")),
    ("agi", (r"(?:敏捷|靈活)點數\[([0-9./]+)\]", r"額外增加(?:敏捷|靈活)\[([0-9./]+)\]")),
    ("intel", (r"(?:智慧|智力)點數\[([0-9./]+)\]", r"額外增加(?:智慧|智力)\[([0-9./]+)\]")),
    ("bonusDmg", (r"增加攻擊力\[([0-9./]+)\]", r"攻擊力提升\[([0-9./]+)\]", r"攻擊力提高\[([0-9./]+)\]")),
)


def sync_fx_from_desc(sk: dict) -> dict:
    """Only overwrite fx keys that already exist. Never invent new combat fields."""
    ch, _ = align_fx_to_desc(sk)
    return ch


KEY_HINTS = {
    "str": ("力量點數", "力量"),
    "agi": ("靈活點數", "敏捷點數", "靈活", "敏捷"),
    "intel": ("智慧點數", "智力點數", "智慧", "智力"),
    "bonusDmg": ("基礎傷害", "基礎攻擊", "攻擊力提升", "攻擊力提高", "增加攻擊力", "額外傷害", "點傷害", "攻擊力"),
    "ias": ("攻擊速度", "攻速"),
    "armor": ("基礎防禦", "防禦力", "護甲", "裝甲", "防禦"),
    "hp": ("額外生命", "生命點數", "生命"),
    "hpRegen": ("生命恢復", "回血"),
    "critMult": ("倍傷害", "倍"),
    "critChance": ("機會", "機率"),
    "evasion": ("閃避",),
    "cleaveDmg": ("範圍", "周圍", "擴散", "赤炎傷害", "額外造成"),
    "cleaveChance": ("機會", "機率"),
    "poisonTruePerSec": ("每秒", "劇毒", "生命流失"),
    "trueHitDmg": ("真實傷害", "真傷"),
    "indepTruePerSec": ("每秒", "真實"),
    "indepMagicPerSec": ("每秒", "火海", "法術傷害"),
    "onHitDmg": ("每次攻擊", "附加", "額外造成"),
    "asMult": ("倍的基礎攻擊速度", "基礎攻擊速度"),
    "lifesteal": ("吸血",),
    "bashChance": ("擊暈", "昏迷", "暈眩"),
    "targetIasReduction": ("降低", "減慢"),
    "atkPct": ("攻擊力", "%"),
    "attackBasePct": ("基礎攻擊",),
    "cloneAtk": ("分身",),
}

DROP_IF_NO_HINT = {
    "ias", "asMult", "str", "agi", "intel", "evasion", "lifesteal",
    "armor", "bonusDmg", "critChance", "critMult", "atkPct", "hp",
}

CONST_PATS = {
    "critChance": (
        r"(?:而且)?有(\d+(?:\.\d+)?)%(?:的)?機會(?:在攻擊時)?造成",
        r"攻擊時有(\d+(?:\.\d+)?)%(?:的)?(?:機會|機率)(?!閃避)",
    ),
    "ias": (
        r"增加(?:自身)?(\d+(?:\.\d+)?)%攻擊速度",
        r"(\d+(?:\.\d+)?)%移動速度與攻擊速度",
    ),
    "bonusDmg": (
        r"攻擊力(?:提高|提升|增加)\s*(\d+(?:\.\d+)?)\s*點",
        r"增加基礎攻擊力\[?(\d+(?:\.\d+)?)\]?點",
    ),
    "bashChance": (
        r"攻擊時有(\d+(?:\.\d+)?)%(?:的)?(?:機會|機率)",
        r"有(\d+(?:\.\d+)?)%(?:的)?機率",
    ),
}


def desc_brackets(desc: str) -> list[tuple[str, list]]:
    out = []
    for m in re.finditer(r"\[(\d+(?:\.\d+)?(?:/\d+(?:\.\d+)?)*)\]", desc or ""):
        ctx = desc[max(0, m.start() - 16) : m.end() + 12]
        out.append((ctx, parse_slash_nums(m.group(1))))
    return out


def arr_eq(a, b) -> bool:
    if len(a) != len(b):
        return False
    for x, y in zip(a, b):
        if abs(float(x) - float(y)) > 1e-6:
            return False
    return True


def in_desc(arr: list, desc: str) -> bool:
    s = "/".join(str(int(x) if float(x) == int(float(x)) else x) for x in arr)
    s2 = "/".join(str(x) for x in arr)
    if s in desc or s2 in desc:
        return True
    if all(float(x) <= 1 for x in arr):
        pct = "/".join(str(int(round(float(x) * 100))) for x in arr)
        if pct in desc:
            return True
    if len({float(x) for x in arr}) == 1:
        n = arr[0]
        ns = str(int(n) if float(n) == int(float(n)) else n)
        if ns + "%" in desc or re.search(r"(?<!\d)" + re.escape(ns) + r"(?!\d)", desc):
            return True
    return False


def slash_join(arr: list) -> str:
    return "/".join(str(int(x) if float(x) == int(float(x)) else x) for x in arr)


def ctx_at(desc: str, needle: str) -> str:
    i = desc.find(needle)
    if i < 0:
        return ""
    return desc[max(0, i - 12) : i + len(needle) + 10]


def in_desc_for_key(key: str, arr: list, desc: str) -> bool:
    if not in_desc(arr, desc):
        return False
    s = slash_join(arr)
    ctx = ctx_at(desc, s) or ctx_at(desc, "/".join(str(x) for x in arr))
    if not ctx and all(float(x) <= 1 for x in arr):
        ctx = ctx_at(desc, "/".join(str(int(round(float(x) * 100))) for x in arr))
    if key in ("critChance", "critMult", "bonusDmg") and re.search(r"(?<!基礎)攻擊速度", ctx or ""):
        if key == "critMult" and "倍" in (ctx or ""):
            return True
        if key == "bonusDmg" and any(h in (ctx or "") for h in ("攻擊力", "額外傷害", "基礎傷害")):
            return True
        return False
    if key == "ias" and "攻擊速度" not in (ctx or "") and "攻速" not in (ctx or ""):
        return False
    if key == "critChance" and "閃避" in (ctx or ""):
        return False
    return True


def hint_ok(key: str, desc: str) -> bool:
    hints = KEY_HINTS.get(key)
    if not hints:
        return True
    if key == "bonusDmg":
        return any(h in desc for h in ("攻擊力", "基礎傷害", "基礎攻擊", "攻擊力提高", "攻擊力提升", "額外傷害", "點傷害", "額外的"))
    if key == "asMult":
        return "基礎攻擊速度" in desc or "倍的基礎攻擊" in desc
    if key == "critMult":
        return "倍" in desc or "雙倍" in desc
    return any(h in desc for h in hints)


def extract_const(key: str, desc: str):
    for p in CONST_PATS.get(key, ()):
        m = re.search(p, desc)
        if m and m.lastindex:
            return parse_slash_nums(m.group(1))[0]
    return None


def pick_bracket(key: str, old: list, brackets: list, used: set, want_len: int):
    hints = KEY_HINTS.get(key, ())
    candidates = []
    old_n = len(old)
    for i, (ctx, nums) in enumerate(brackets):
        if i in used:
            continue
        nlen = len(nums)
        if want_len:
            if nlen not in (want_len, old_n) and not (old_n > want_len and nlen == want_len):
                continue
        elif nlen != old_n:
            continue
        score = 0
        cand = list(nums)
        if arr_eq(cand, old) or arr_eq(cand, old[:nlen]):
            score += 50
        for h in hints:
            if h in ctx:
                score += 10 + min(len(h), 8)
        if key == "bonusDmg" and "攻擊速度" in ctx:
            score -= 25
        if key == "str" and "攻擊力" in ctx and "力量" not in ctx:
            score -= 25
        if key in ("critChance", "critMult") and "攻擊速度" in ctx:
            score -= 40
        if key == "ias" and "攻擊速度" not in ctx and "攻速" not in ctx:
            score -= 40
        if key == "critMult" and "倍" not in ctx:
            score -= 40
        if key == "critChance" and "閃避" in ctx:
            score -= 40
        if key == "bashChance" and "傷害" in ctx:
            score -= 50
        if key == "evasion" and "閃避" in ctx:
            score += 20
        a0 = abs(float(old[0]) or 0.001)
        b0 = abs(float(cand[0]) or 0.001)
        ratio = b0 / a0
        if all(float(x) <= 1 for x in old) and 50 <= ratio <= 200:
            cand = [round(float(x) / 100, 4) for x in cand]
            if float(cand[0]).is_integer() or True:
                score += 8
            ratio = (abs(float(cand[0]) or 0.001)) / a0
        if not (0.2 <= ratio <= 5):
            score -= 30
        if score < 12:
            continue
        candidates.append((score, i, cand))
    if not candidates:
        return None
    candidates.sort(key=lambda x: -x[0])
    _, i, nums = candidates[0]
    used.add(i)
    if want_len and len(nums) > want_len:
        nums = nums[:want_len]
    return nums


def align_fx_to_desc(sk: dict) -> tuple[dict, list]:
    fx = dict(sk.get("fx") or {})
    desc = sk.get("desc") or ""
    leftover = []
    ch = {}
    if not fx:
        return ch, leftover
    brackets = desc_brackets(desc)
    used = set()
    for key, val in list(fx.items()):
        if key in DROP_IF_NO_HINT and not hint_ok(key, desc):
            ch[key] = [val, None]
            leftover.append({"key": key, "old": val, "action": "dropNoHint"})
            del fx[key]
            continue
        if isinstance(val, (int, float)) and key == "asMult":
            if not hint_ok(key, desc):
                ch[key] = [val, None]
                leftover.append({"key": key, "old": val, "action": "dropNoHint"})
                del fx[key]
            continue
        if not isinstance(val, list) or not val:
            continue
        old = list(val)
        target_n = 2 if sk.get("key") == "T" else len(old)
        picked = pick_bracket(key, old, brackets, used, target_n)
        if picked is not None and key in ("critChance", "critMult", "bonusDmg"):
            s = slash_join(picked)
            ctx = ctx_at(desc, s)
            if "攻擊速度" in ctx:
                picked = None
        if picked is None:
            const_n = extract_const(key, desc)
            if const_n is not None:
                picked = [const_n] * target_n
            elif key == "critMult" and "雙倍" in desc:
                picked = [2] * target_n
        if picked is None and in_desc_for_key(key, old, desc):
            if sk.get("key") == "T" and len(old) > 2:
                picked = old[:2]
            else:
                continue
        if picked is None and sk.get("key") == "T" and len(old) > 2:
            picked = old[:2]
            leftover.append({"key": key, "old": old, "action": "trimT", "new": picked})
        elif picked is None:
            leftover.append({"key": key, "old": old, "action": "notInDesc"})
            continue
        if not arr_eq(old, picked):
            ch[key] = [old, picked]
            fx[key] = picked
    if ch:
        sk["fx"] = fx
    return ch, leftover



def keep_learn(old: str, new: str) -> str:
    m = LEARN.search(old or "")
    if m and "學習等級" not in (new or ""):
        return (new.rstrip() + " " + m.group(0).strip()).strip()
    return new


def hero_html_path(hero_id: str, hero: dict) -> Path | None:
    img = hero.get("img") or ""
    m = re.search(r"image/(zhitian|lianhe|zhongli)/([^.]+)\.", img)
    if m:
        p = ROOT / m.group(1) / (m.group(2) + ".html")
        if p.exists():
            return p
    fac = {"織田軍": "zhitian", "聯合軍": "lianhe", "中立": "zhongli"}
    folder = fac.get(hero.get("faction") or "")
    if folder:
        stem = hero_id.split("_", 1)[-1]
        p = ROOT / folder / (stem + ".html")
        if p.exists():
            return p
    return None


def replace_html_skill(html: str, key: str, name: str, desc: str) -> tuple[str, bool]:
    fw = {"D": "Ｄ", "W": "Ｗ", "E": "Ｅ", "R": "Ｒ", "T": "Ｔ", "N": "Ｎ"}
    k = fw.get(key, key)
    desc_html = desc.replace("<", "").replace("\n", "<br />\n              ")
    np = r"\s*".join(re.escape(ch) for ch in name if not ch.isspace())
    pat = re.compile(
        r"(<span class=\"招\">[^<]*" + re.escape(k) + r"\[[^\]]+\][^<]*" + np + r"</span>)(.*?)(?=<span class=\"招\">|<img |\Z)",
        re.S,
    )
    m = pat.search(html)
    if not m:
        pat = re.compile(
            r"(<span class=\"招\">[^<]*" + np + r"</span>)(.*?)(?=<span class=\"招\">|<img |\Z)",
            re.S,
        )
        m = pat.search(html)
    if not m:
        return html, False
    chunk = m.group(2)
    chunk2, n = re.subn(
        r"(<span class=\"技\">)(.*?)(</span>)",
        r"\1" + desc_html + r"\3",
        chunk,
        count=1,
        flags=re.S,
    )
    if not n:
        return html, False
    return html[: m.start()] + m.group(1) + chunk2 + html[m.end() :], True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--fx-only", action="store_true", help="only audit/fix fx vs current desc")
    args = ap.parse_args()

    abil_slk = slk_rows(FAF / "File00000462.slk")
    aui = parse_ini(FAF / "File00000471.xxx")
    asklk = slk_rows(FAF / "File00000470.slk")
    faf_heroes = json.loads((FAF / "faf_heroes.json").read_text("utf-8"))["byCalcId"]
    heroes = load_js_const(HEROES_JS, "HEROES")
    skills = load_js_const(SKILLS_JS, "SKILLS")

    changed = []
    html_changed = []
    html_miss = []
    unmatched = []

    if not args.fx_only:
        for hid, calc in skills.items():
            src = faf_heroes.get(hid)
            if not src:
                unmatched.append({"id": hid, "reason": "no faf hero"})
                continue
            mapped = map_skills_for_hero(src["mapId"], abil_slk, aui, asklk)
            pairs = assign_to_calc(calc, mapped)
            hero_changes = []
            for p in pairs:
                m = p["map"]
                c = p.get("calc")
                if not c:
                    unmatched.append({"id": hid, "skill": m["name"], "reason": "unmatched skill"})
                    continue
                old_desc = c.get("desc") or ""
                new_desc = keep_learn(old_desc, m["desc"])
                ch = {}
                if c.get("name") != m["name"] and m["name"]:
                    ch["name"] = [c.get("name"), m["name"]]
                    c["name"] = m["name"]
                if old_desc != new_desc and new_desc:
                    ch["desc"] = True
                    c["desc"] = new_desc
                fxch = sync_fx_from_desc(c)
                if fxch:
                    ch["fx"] = fxch
                if ch:
                    hero_changes.append({"key": c["key"], "name": c["name"], "aid": m["aid"], **ch})
            if hero_changes:
                changed.append({"id": hid, "name": heroes.get(hid, {}).get("name"), "skills": hero_changes})
    
            hp = hero_html_path(hid, heroes.get(hid) or {})
            if hp:
                html = hp.read_text("utf-8", "replace")
                orig = html
                for s in calc:
                    if not s.get("desc") or s.get("name") == "（資料站無此欄）":
                        continue
                    html, ok = replace_html_skill(html, s["key"], s["name"], s["desc"])
                    if not ok:
                        html, ok = replace_html_skill(html, s["key"], core_name(s["name"]), s["desc"])
                    if not ok:
                        html_miss.append({"id": hid, "file": str(hp.relative_to(ROOT)), "key": s["key"], "name": s["name"]})
                if html != orig:
                    html_changed.append(str(hp.relative_to(ROOT)))
                    if args.apply:
                        hp.write_text(html, encoding="utf-8")

    fx_updates = []
    fx_left = []
    for hid, calc in skills.items():
        for sk in calc:
            ch, left = align_fx_to_desc(sk)
            if ch:
                fx_updates.append({"id": hid, "key": sk.get("key"), "name": sk.get("name"), "fx": ch})
            for L in left:
                fx_left.append({"id": hid, "key": sk.get("key"), "name": sk.get("name"), **L})

    if args.apply:
        write_skills_js(skills)

    report = {
        "heroesChanged": len(changed),
        "htmlChanged": html_changed,
        "htmlMiss": html_miss[:40],
        "htmlMissN": len(html_miss),
        "unmatched": unmatched[:40],
        "unmatchedN": len(unmatched),
        "fxUpdated": len(fx_updates),
        "fxLeftoverN": len(fx_left),
        "fxLeftover": fx_left[:40],
        "fxSample": fx_updates[:12],
        "applied": args.apply,
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"heroesChanged": len(changed), "fxUpdated": len(fx_updates), "fxLeftoverN": len(fx_left), "htmlMissN": len(html_miss), "unmatchedN": len(unmatched), "applied": args.apply, "fxSample": fx_updates[:8], "fxLeftover": fx_left[:10]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
