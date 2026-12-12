#!/usr/bin/env python3
"""Sync hero STR/AGI/INT base+growth (and base HP) from 112B FAF map.

  python3 scripts/sync_faf_heroes.py           # dry-run
  python3 scripts/sync_faf_heroes.py --apply   # write heroes.js + icearbaby pages
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(
    "/Users/siuming/repository/AmbitionOfNobunaga/data_from_web/11.2b/"
    "sky.geocities.jp/icearbaby"
)
FAF = ROOT / "map_extract_112b_faf"
HEROES_JS = ROOT / "data" / "heroes.js"
REPORT = FAF / "sync_heroes_report.json"
SOURCE = FAF / "faf_heroes.json"

ALIASES = {
    "立花闇千代": "立花誾千代",
}

ATTR_WORDS = {
    "str": ("力量",),
    "agi": ("敏捷", "靈活"),
    "int": ("智慧", "智力"),
}
PRIM_MAP = {"STR": "str", "AGI": "agi", "INT": "int"}


def strip_wc3(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"\|c[0-9a-fA-F]{8}", "", s, flags=re.I)
    return s.replace("|r", "").replace("|R", "").strip()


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


def fmt_plus(v) -> str:
    if v is None:
        return ""
    f = float(v)
    if abs(f - round(f)) < 1e-9:
        return str(int(round(f)))
    return f"{f:.2f}"


def fmt_base(v) -> str:
    if v is None:
        return ""
    f = float(v)
    if abs(f - round(f)) < 1e-9:
        return str(int(round(f)))
    return f"{f:.2f}".rstrip("0").rstrip(".")


def load_calc() -> list[dict]:
    raw = subprocess.check_output(
        [
            "node",
            "-e",
            r"""
const fs=require('fs');
const t=fs.readFileSync(process.argv[1],'utf8');
const HEROES=Function(t.replace(/^\s*const HEROES\s*=\s*/,'return ')+'\nreturn HEROES')();
const out=[];
for (const [id,h] of Object.entries(HEROES)) {
  out.push({
    id, name:h.name, faction:h.faction,
    baseHp:h.baseHp, baseStr:h.baseStr, strPerLvl:h.strPerLvl,
    baseAgi:h.baseAgi, agiPerLvl:h.agiPerLvl,
    baseInt:h.baseInt, intPerLvl:h.intPerLvl, primaryAttr:h.primaryAttr,
    baseDmgMin:h.baseDmgMin, baseDmgMax:h.baseDmgMax
  });
}
console.log(JSON.stringify(out));
""",
            str(HEROES_JS),
        ],
        text=True,
    )
    return json.loads(raw)


def write_heroes_js(patches: dict[str, dict]) -> None:
    payload = json.dumps(patches, ensure_ascii=False)
    subprocess.check_call(
        [
            "node",
            "-e",
            r"""
const fs=require('fs');
const jsPath=process.argv[1];
const patch=JSON.parse(process.argv[2]);
const t=fs.readFileSync(jsPath,'utf8');
const HEROES=Function(t.replace(/^\s*const HEROES\s*=\s*/,'return ')+'\nreturn HEROES')();
for (const [id, p] of Object.entries(patch)) {
  if (!HEROES[id]) continue;
  Object.assign(HEROES[id], p);
}
fs.writeFileSync(jsPath, '    const HEROES = ' + JSON.stringify(HEROES, null, 2) + ';\n');
""",
            str(HEROES_JS),
            payload,
        ]
    )


def faf_heroes() -> dict[str, list[dict]]:
    bal = slk_rows(FAF / "File00000463.slk")
    weap = slk_rows(FAF / "File00000465.slk")
    ui = parse_ini(FAF / "File00000466.xxx")
    by = defaultdict(list)
    for uid, b in bal.items():
        if str(b.get("defType") or "").lower() != "hero":
            continue
        name = strip_wc3(ui.get(uid, {}).get("Name") or "")
        if not re.search(r"[\u4e00-\u9fff]", name):
            continue
        rec = {
            "mapId": uid,
            "name": name,
            "baseStr": num(b.get("STR")),
            "strPerLvl": num(b.get("STRplus")),
            "baseAgi": num(b.get("AGI")),
            "agiPerLvl": num(b.get("AGIplus")),
            "baseInt": num(b.get("INT")),
            "intPerLvl": num(b.get("INTplus")),
            "baseHp": num(b.get("HP")),
            "primary": str(b.get("Primary") or ""),
        }
        wpn = weap.get(uid, {})
        dice = num(wpn.get("dice1")) or 0
        sides = num(wpn.get("sides1")) or 0
        plus = num(wpn.get("dmgplus1")) or 0
        if dice and sides:
            rec["baseDmgMin"] = int(plus + dice)
            rec["baseDmgMax"] = int(plus + dice * sides)
        if rec["baseStr"] is None:
            continue
        by[name].append(rec)
    return by


def pick(cands: list[dict]) -> dict:
    keys = []
    for r in cands:
        keys.append(
            (
                r["baseStr"],
                r["strPerLvl"],
                r["baseAgi"],
                r["agiPerLvl"],
                r["baseInt"],
                r["intPerLvl"],
                r["baseHp"],
            )
        )
    winner = Counter(keys).most_common(1)[0][0]
    for r, k in zip(cands, keys):
        if k == winner:
            return r
    return cands[0]


def html_pages() -> list[Path]:
    out = []
    for folder in ("zhitian", "lianhe", "zhongli"):
        out.extend(sorted((ROOT / folder).glob("*.html")))
    return out


def page_title(text: str, path: Path) -> str:
    m = re.search(r'id="sites-page-title"[^>]*>([^<]+)', text)
    if m:
        return m.group(1).strip()
    m = re.search(r'id="sites-page-title-header"[^>]*>([^<]+)', text)
    if m:
        return m.group(1).strip()
    m = re.search(r'id="att"[^>]*>([^<]+)', text)
    if m:
        return m.group(1).strip()
    m = re.search(r'<title>([^<]+)</title>', text)
    if m and "无标题" not in m.group(1) and "無標題" not in m.group(1):
        return m.group(1).strip()
    return path.stem


def patch_html(text: str, src: dict) -> tuple[str, int]:
    n = 0
    vals = {
        "str": (src["baseStr"], src["strPerLvl"]),
        "agi": (src["baseAgi"], src["agiPerLvl"]),
        "int": (src["baseInt"], src["intPerLvl"]),
    }

    def repl_compact(m, attr):
        nonlocal n
        base, plus = vals[attr]
        n += 1
        return f"{m.group(1)}{m.group(2)}{m.group(3)}{fmt_base(base)}{m.group(5)}{fmt_plus(plus)}"

    def repl_paren(m, attr):
        nonlocal n
        base, plus = vals[attr]
        n += 1
        return f"{m.group(1)}{m.group(2)}{fmt_base(base)}{m.group(4)}{fmt_plus(plus)}{m.group(6)}"

    for attr, words in ATTR_WORDS.items():
        w = "|".join(words)
        text, c1 = re.subn(
            rf"({w})([：:])(\s*)([0-9.]+)(\s*\+\s*)([0-9.]+)",
            lambda m, a=attr: repl_compact(m, a),
            text,
        )
        text, c2 = re.subn(
            rf"({w})(\s*[:：]\s*)([0-9.]+)(\s*\(\+\s*)([0-9.]+)(\s*\))",
            lambda m, a=attr: repl_paren(m, a),
            text,
        )
        n += 0  # counts inside repl
    prim = PRIM_MAP.get(str(src.get("primary") or "").upper())
    if prim:
        text2, n2 = move_primary_mark(text, prim)
        if n2:
            text = text2
            n += n2
    return text, n


def move_primary_mark(text: str, prim: str) -> tuple[str, int]:
    cleaned = re.sub(r"（主要）", "", text)
    cleaned = re.sub(r"<strong>\(\s*主要\s*\)</strong>", "", cleaned)
    cleaned = re.sub(r"\(\s*主要\s*\)", "", cleaned)
    words = ATTR_WORDS[prim]
    w = "|".join(words)
    new, c = re.subn(
        rf"(({w})([：:])(\s*)([0-9.]+)(\s*\+\s*)([0-9.]+))",
        lambda m: m.group(1) + "（主要）",
        cleaned,
        count=1,
    )
    if c:
        return new, 1
    new, c = re.subn(
        rf"(({w})(\s*[:：]\s*)([0-9.]+)(\s*\(\+\s*)([0-9.]+)(\s*\)))",
        lambda m: m.group(1) + " (   主要 )",
        cleaned,
        count=1,
    )
    return (new, 1) if c else (text, 0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    by = faf_heroes()
    calc = load_calc()
    chosen = {}
    js_patch = {}
    changes = []
    unmatched = []

    for h in calc:
        name = ALIASES.get(h["name"], h["name"])
        cands = by.get(name) or by.get(h["name"]) or []
        if not cands:
            unmatched.append({"id": h["id"], "name": h["name"]})
            continue
        src = pick(cands)
        chosen[h["id"]] = {**src, "calcName": h["name"]}
        new = {
            "baseStr": src["baseStr"],
            "strPerLvl": src["strPerLvl"],
            "baseAgi": src["baseAgi"],
            "agiPerLvl": src["agiPerLvl"],
            "baseInt": src["baseInt"],
            "intPerLvl": src["intPerLvl"],
            "baseHp": src["baseHp"] if src["baseHp"] is not None else h["baseHp"],
        }
        if src.get("baseDmgMin") is not None:
            new["baseDmgMin"] = src["baseDmgMin"]
            new["baseDmgMax"] = src["baseDmgMax"]
        pa = PRIM_MAP.get(str(src.get("primary") or "").upper())
        if pa:
            new["primaryAttr"] = pa
        diff = {
            k: {"old": h[k], "new": new[k]}
            for k in new
            if h.get(k) != new[k]
        }
        if diff:
            js_patch[h["id"]] = new
            changes.append({"id": h["id"], "name": h["name"], "mapId": src["mapId"], "diff": diff})

    html_changes = []
    html_miss = []
    name_to_src = {}
    for hid, src in chosen.items():
        name_to_src[src["calcName"]] = src
        name_to_src[src["name"]] = src
        name_to_src[ALIASES.get(src["calcName"], src["calcName"])] = src

    for path in html_pages():
        text = path.read_text("utf-8", "replace")
        title = page_title(text, path)
        src = name_to_src.get(title) or name_to_src.get(ALIASES.get(title, title))
        if not src:
            if re.search(r"(力量|敏捷|智慧|智力)[：:]", text) or re.search(
                r"(力量|靈活|敏捷|智慧)\s*[:：]", text
            ):
                html_miss.append({"file": str(path.relative_to(ROOT)), "title": title})
            continue
        new_text, n = patch_html(text, src)
        if new_text != text:
            html_changes.append(
                {
                    "file": str(path.relative_to(ROOT)),
                    "title": title,
                    "hits": n,
                }
            )
            if args.apply:
                path.write_text(new_text, encoding="utf-8")

    SOURCE.write_text(
        json.dumps(
            {"byCalcId": chosen, "unmatched": unmatched},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    if args.apply and js_patch:
        write_heroes_js(js_patch)

    report = {
        "calc": len(calc),
        "matched": len(chosen),
        "unmatched": unmatched,
        "jsChanged": len(js_patch),
        "htmlChanged": html_changes,
        "htmlMiss": html_miss,
        "changes": changes,
        "applied": args.apply,
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        json.dumps(
            {
                "matched": len(chosen),
                "unmatched": unmatched,
                "jsChanged": len(js_patch),
                "htmlChanged": len(html_changes),
                "htmlMiss": html_miss,
                "applied": args.apply,
                "sample": changes[:8],
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
