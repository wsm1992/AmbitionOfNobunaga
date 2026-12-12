#!/usr/bin/env python3
"""Sync item text/numbers from 112B FAF map into items.js and icearbaby goods HTML.

  python3 scripts/sync_faf_items.py           # dry-run report
  python3 scripts/sync_faf_items.py --apply   # write files
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path("/Users/siuming/repository/AmbitionOfNobunaga/data_from_web/11.2b/sky.geocities.jp/icearbaby")
FAF_DIR = ROOT / "map_extract_112b_faf"
ITEMS_JS = ROOT / "data" / "items.js"
GOODS_DIR = Path(
    "/Users/siuming/repository/AmbitionOfNobunaga/data_from_web/11.2b/"
    "sky.geocities.jp/icearbaby/goods"
)
REPORT = ROOT / "map_extract_112b_faf" / "sync_report.json"

ALIASES = {
    "金鋼杵": "金剛杵",
    "手裡劍": "手裏劍",
    "鱗片甲": "磷片甲",
    "真知皮甲": "真知短甲",
    "抗魔法藥劑": "抗魔法葯劑",
    "療愈結界": "療癒結界",
    "購買馱馬": "馱馬",
    "神行百里": "百里長靴",
}
STAT_KEYS = (
    "dmg", "str", "agi", "intel", "all", "armor", "hp", "ias",
    "lifesteal", "mp", "hpRegen", "critChance", "critMult",
    "bashChance", "bashDmg", "blockChance", "blockAmt",
    "poisonTruePerSec",
)


def strip_wc3(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"\|c[0-9a-fA-F]{8}", "", s, flags=re.I)
    s = s.replace("|r", "").replace("|R", "")
    s = s.replace("|n", "\n").replace("|N", "\n")
    return s.strip()


def core_name(s: str) -> str:
    s = strip_wc3(s)
    s = s.replace("‧", "．").replace("·", "．").replace("・", "．").replace(".", "．")
    s = re.sub(r"[（(][^）)]*[）)]", "", s)
    s = re.sub(r"[QWERASDFZXCVqwerasdfzxcv]$", "", s)
    s = re.sub(r"\s+", "", s)
    return s


def parse_slk(text: str):
    cells = {}
    x = y = 1
    maxx = maxy = 0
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
            maxx, maxy = max(maxx, x), max(maxy, y)
    return cells, maxx, maxy


def load_faf_items() -> list[dict]:
    slk_text = (FAF_DIR / "File00000467.slk").read_text("utf-8", errors="replace")
    cells, maxx, maxy = parse_slk(slk_text)
    headers = [cells.get((i, 1), "") for i in range(1, maxx + 1)]
    data = {}
    for y in range(2, maxy + 1):
        rec = {headers[i]: cells.get((i + 1, y), "") for i in range(maxx)}
        iid = rec.get("itemID")
        if iid:
            data[str(iid)] = rec
    ui_text = (FAF_DIR / "ItemUI.txt").read_text("utf-8")
    ui, cur = {}, None
    for line in ui_text.splitlines():
        if line.startswith("[") and line.endswith("]"):
            cur = line[1:-1]
            ui[cur] = {}
        elif cur is not None and "=" in line:
            k, v = line.split("=", 1)
            ui[cur][k] = v
    out = []
    for iid, u in ui.items():
        name = strip_wc3(u.get("Name") or "")
        if "偽" in name:
            continue
        d = data.get(iid, {})
        out.append({
            "id": iid,
            "name": name,
            "core": core_name(name),
            "tip": strip_wc3(u.get("Tip") or ""),
            "ubertip": strip_wc3(u.get("Ubertip") or u.get("Description") or ""),
            "gold": d.get("goldcost"),
            "abil": d.get("abilList") or "",
        })
    return out


def gameplay_desc(ubertip: str) -> str:
    """Keep stat / use lines; drop grey lore paragraphs."""
    lines = [ln.strip() for ln in ubertip.splitlines() if ln.strip()]
    keep = []
    for ln in lines:
        if ln.startswith("具體資料") or ln.startswith("相傳") or ln.startswith("它是") or ln.startswith("「"):
            break
        keep.append(ln)
    return " ".join(keep).strip()


def parse_stats(ubertip: str) -> dict:
    t = gameplay_desc(ubertip).replace("／", "/")
    stats = {}

    def grab(pat, key, typ=int):
        m = re.search(pat, t)
        if m:
            stats[key] = typ(m.group(1))

    grab(r"攻擊\s*\+\s*(\d+)", "dmg")
    grab(r"力量\s*\+\s*(\d+)", "str")
    grab(r"(?:敏捷|靈活)\s*\+\s*(\d+)", "agi")
    grab(r"(?:智慧|智力)\s*\+\s*(\d+)", "intel")
    grab(r"所有能力\s*\+\s*(\d+)", "all")
    grab(r"(?:裝甲|防禦)\s*\+\s*(\d+)", "armor")
    grab(r"(?:生命|血量)\s*\+\s*(\d+)", "hp")
    grab(r"(?<!回)血\s*\+\s*(\d+)", "hp")
    grab(r"法力(?:值|點數)?\s*[＋+]\s*(\d+)", "mp")
    grab(r"魔力\s*[＋+]\s*(\d+)", "mp")
    m = re.search(r"生命點數與法力點數各\s*(\d+)", t)
    if m:
        stats["hp"] = int(m.group(1))
        stats["mp"] = int(m.group(1))
    grab(r"攻擊速度\s*\+\s*(\d+)\s*%", "ias")
    m = re.search(r"(?:吸取|吸血)\s*(\d+)\s*%", t)
    if m:
        stats["lifesteal"] = int(m.group(1)) / 100.0
    m = re.search(r"(\d+(?:\.\d+)?)\s*%\s*(?:機率|的機會).*?(\d+(?:\.\d+)?)\s*倍", t)
    if m:
        stats["critChance"] = float(m.group(1)) / 100.0
        stats["critMult"] = float(m.group(2))
    m = re.search(r"(\d+(?:\.\d+)?)\s*%\s*(?:機率|的機會).*?額外\s*(\d+)\s*點", t)
    if m:
        stats["bashChance"] = float(m.group(1)) / 100.0
        stats["bashDmg"] = int(m.group(2))
    m = re.search(r"(\d+)\s*%\s*機率抵擋", t)
    if m:
        stats["blockChance"] = int(m.group(1)) / 100.0
    m = re.search(r"每秒造成\s*(\d+)\s*點(?:真實)?傷害並且緩慢移動", t)
    if m:
        stats["poisonTruePerSec"] = int(m.group(1))
    return stats


def load_items_js() -> dict:
    tmp = FAF_DIR / "_dump_items.js"
    tmp.write_text(
        ITEMS_JS.read_text("utf-8") + "\nprocess.stdout.write(JSON.stringify(ITEMS));\n",
        encoding="utf-8",
    )
    r = subprocess.run(["node", str(tmp)], capture_output=True, text=True, check=True)
    tmp.unlink(missing_ok=True)
    return json.loads(r.stdout)


def write_items_js(items: dict) -> None:
    js = "    const ITEMS = " + json.dumps(items, ensure_ascii=False, indent=2) + ";\n"
    ITEMS_JS.write_text(js, encoding="utf-8")


def match_faf(calc_name: str, faf: list[dict]) -> dict | None:
    c = core_name(calc_name)
    c = ALIASES.get(c, c)
    exact = [x for x in faf if x["core"] == c]
    if exact:
        return exact[0]
    return None


def desc_from_faf(f: dict) -> str:
    g = gameplay_desc(f["ubertip"] or f["tip"])
    return g or strip_wc3(f["ubertip"])


def apply_calc(items: dict, faf: list[dict]) -> list[dict]:
    report = []
    for key, it in items.items():
        f = match_faf(it.get("name") or "", faf)
        if not f:
            report.append({"id": key, "name": it.get("name"), "status": "unmatched"})
            continue
        before = {k: it.get(k) for k in ("price", "desc", *STAT_KEYS)}
        changes = {}
        gold = f.get("gold")
        if isinstance(gold, (int, float)) and gold != "" and it.get("price") != gold:
            it["price"] = int(gold)
            changes["price"] = [before["price"], it["price"]]
        new_desc = desc_from_faf(f)
        if new_desc and it.get("desc") != new_desc:
            it["desc"] = new_desc
            changes["desc"] = True
        stats = parse_stats(f["ubertip"])
        for k, v in stats.items():
            if k not in STAT_KEYS:
                continue
            old = it.get(k)
            if old != v:
                it[k] = v
                changes[k] = [old, v]
        report.append({
            "id": key,
            "name": it.get("name"),
            "faf": f["name"],
            "fafId": f["id"],
            "status": "updated" if changes else "same",
            "changes": changes,
        })
    return report


def parse_recipe_parts(tip: str) -> list[str] | None:
    t = strip_wc3(tip).replace(" ", "")
    if "=" not in t or "+" not in t:
        return None
    _, right = t.split("=", 1)
    parts = [p for p in right.split("+") if p]
    return parts or None


def format_recipe(f: dict, gold_by_core: dict) -> str | None:
    parts = parse_recipe_parts(f.get("tip") or "")
    gold = f.get("gold")
    if not parts or not isinstance(gold, (int, float)):
        return None
    bits = []
    for p in parts:
        g = gold_by_core.get(core_name(p))
        bits.append(f"{p}({int(g)})" if isinstance(g, (int, float)) else p)
    prod = strip_wc3(f.get("name") or "")
    return "+".join(bits) + f" = {prod}({int(gold)})"


def apply_html(faf: list[dict]) -> list[dict]:
    """Replace 說明2 / 金錢 / 合成式 in goods HTML when 物品名稱2 matches."""
    gold_by_core = {f["core"]: f.get("gold") for f in faf if f.get("core")}
    by_core = {}
    for f in faf:
        if f["core"]:
            by_core.setdefault(f["core"], f)
    html_report = []
    for path in sorted(GOODS_DIR.glob("*.html")):
        text = path.read_text("utf-8")
        orig = text

        def repl_row(m):
            name_td = m.group(1)
            rest = m.group(2)
            visible = re.sub(r"<[^>]+>", "", name_td)
            visible = re.sub(r"&nbsp;", "", visible)
            c = core_name(visible)
            c = ALIASES.get(c, c)
            if not c or c not in by_core:
                return m.group(0)
            f = by_core[c]
            gold = f.get("gold")
            desc = desc_from_faf(f)
            recipe = format_recipe(f, gold_by_core)
            if recipe:
                def repl_price(pm):
                    inner = pm.group(2)
                    if "+" in inner and "=" in inner:
                        return pm.group(1) + recipe + pm.group(3)
                    return pm.group(0)
                rest, _ = re.subn(
                    r'(<td class="價格2">)(.*?)(</td>)',
                    repl_price,
                    rest,
                    count=1,
                    flags=re.S,
                )
            if isinstance(gold, (int, float)):
                rest2, n = re.subn(
                    r"(金錢：|金錢:)\s*\d+",
                    rf"\g<1>{int(gold)}",
                    rest,
                    count=1,
                )
                if n:
                    rest = rest2
                rest2, n = re.subn(
                    r"(= [^<\n=]*?)\(\d+\)",
                    rf"\g<1>({int(gold)})",
                    rest,
                    count=1,
                )
                if n:
                    rest = rest2
            if desc:
                # replace 說明2 inner text of this row (last 說明2 td)
                def repl_desc(dm):
                    inner = desc.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                    inner = inner.replace("\n", "<br />\n      ")
                    return dm.group(1) + inner + dm.group(3)
                rest, n = re.subn(
                    r'(<td class="說明2">)(.*?)(</td>)',
                    repl_desc,
                    rest,
                    count=1,
                    flags=re.S,
                )
            html_report.append({"file": path.name, "name": visible.strip(), "faf": f["name"]})
            return name_td + rest

        text = re.sub(
            r'(<td class="物品名稱2">[\s\S]*?</td>)([\s\S]*?</tr>)',
            repl_row,
            text,
        )
        if text != orig:
            path.write_text(text, encoding="utf-8")
    return html_report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    if not (FAF_DIR / "ItemUI.txt").exists():
        sys.exit(f"missing {FAF_DIR}/ItemUI.txt")
    faf = load_faf_items()
    items = load_items_js()
    report = apply_calc(items, faf)
    html_rep = []
    if args.apply:
        write_items_js(items)
        html_rep = apply_html(faf)
    summary = {
        "faf_items": len(faf),
        "calc_items": len(items),
        "updated": sum(1 for r in report if r["status"] == "updated"),
        "same": sum(1 for r in report if r["status"] == "same"),
        "unmatched": [r for r in report if r["status"] == "unmatched"],
        "updated_rows": [r for r in report if r["status"] == "updated"],
        "html_rows": html_rep if args.apply else "dry-run",
        "applied": args.apply,
    }
    REPORT.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"FAF {len(faf)}  calc {len(items)}  updated {summary['updated']}  same {summary['same']}  unmatched {len(summary['unmatched'])}")
    print("unmatched:")
    for r in summary["unmatched"]:
        print(" ", r["id"], r["name"])
    print("report", REPORT)
    if not args.apply:
        print("dry-run only; pass --apply to write items.js + goods HTML")


if __name__ == "__main__":
    main()
