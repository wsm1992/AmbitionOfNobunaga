#!/usr/bin/env python3
"""List skills whose tooltip names a combat factor that skills.js fx does not model.

  python3 scripts/list_unmodeled_skills.py
"""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILLS_JS = ROOT / "data" / "skills.js"
HEROES_JS = ROOT / "data" / "heroes.js"
OUT = ROOT / "map_extract_112b_faf" / "unmodeled_skills.json"

DPS_KEYS = (
    "critChance", "bashChance", "ias", "asMult", "bonusDmg", "agi", "str",
    "intel", "armor", "hp", "trueDmg", "onHitDmg", "evasion", "dmgPctHero",
    "cloneAtk", "atkPct", "attackBasePct", "physicalHitPct", "targetIasReduction",
    "lifesteal", "blockAmt", "magicRes", "cleaveDmg", "cleaveChance", "orbDmg",
    "orbChance", "poisonTruePerSec", "indepTruePerSec", "indepMagicPerSec",
    "trueHitDmg", "neverMiss", "iasCap", "batMul",
)

# factor -> (labels in desc, fx keys that already cover it)
FACTORS = [
    ("str", "力量", (r"力量",), ("str",)),
    ("agi", "敏捷", (r"敏捷", r"靈活"), ("agi",)),
    ("intel", "智慧", (r"智慧", r"智力"), ("intel",)),
    ("ias", "攻速", (r"(?<!基礎)攻擊速度", r"攻速"), ("ias", "asMult", "iasCap", "batMul")),
    ("asMult", "基礎攻速倍率", (r"基礎攻擊速度", r"倍的基礎攻擊"), ("asMult",)),
    ("bonusDmg", "加攻擊", (
        r"攻擊力", r"基礎攻擊力", r"基礎傷害", r"額外傷害",
        r"增加(?:自身(?:的)?)?攻擊(?!速度)", r"額外(?:的)?\[\d",
    ), ("bonusDmg", "atkPct", "attackBasePct", "onHitDmg", "orbDmg", "physicalHitPct")),
    ("atkPct", "攻擊力%", (r"%攻擊", r"攻擊力提升\s*\d+\s*%"), ("atkPct", "attackBasePct")),
    ("armor", "護甲", (r"防禦力", r"基礎防禦", r"護甲", r"裝甲", r"(?<!降低)防禦"), ("armor",)),
    ("evasion", "閃避", (r"閃避",), ("evasion",)),
    ("block", "格擋", (r"格擋", r"抵擋"), ("blockAmt", "blockChance")),
    ("crit", "一擊斬", (r"倍(?:的)?傷害", r"一擊斬", r"雙倍的傷害"), ("critChance", "critMult")),
    ("lifesteal", "吸血", (r"吸血",), ("lifesteal",)),
    ("hp", "生命", (r"額外生命", r"生命點數", r"增加.{0,8}生命", r"額外.{0,6}體力"), ("hp",)),
    ("cleave", "擴散", (r"擴散", r"赤炎"), ("cleaveDmg", "cleaveChance")),
    ("true", "真傷", (r"真實傷害", r"真傷"), ("trueHitDmg", "trueDmg", "indepTruePerSec", "poisonTruePerSec")),
    ("mres", "魔抗", (r"魔法抗性", r"法術抗性", r"法術減免", r"對魔法"), ("magicRes",)),
    ("slowIas", "降攻速", (r"降低.{0,10}攻擊速度", r"減慢.{0,10}攻擊速度", r"減緩.{0,16}攻擊速度"), ("targetIasReduction",)),
]


def load_js(path: Path, name: str):
    code = (
        "const fs=require('fs');"
        f"const t=fs.readFileSync({str(path)!r},'utf8');"
        f"const x=Function(t.replace(/^\\s*const {name}\\s*=\\s*/,'return ')+'\\nreturn {name}')();"
        "process.stdout.write(JSON.stringify(x));"
    )
    return json.loads(subprocess.check_output(["node", "-e", code]))


def scrub(desc: str) -> str:
    d = desc or ""
    d = re.sub(r"消耗法力.{0,48}", " ", d)
    d = re.sub(r"等候時間.{0,24}", " ", d)
    d = re.sub(r"學習等級.{0,40}", " ", d)
    d = re.sub(r"攻擊距離.{0,20}", " ", d)
    return d


def mentioned(desc: str) -> list[tuple[str, str]]:
    d = scrub(desc)
    hit = []
    for key, label, pats, _fx in FACTORS:
        if any(re.search(p, d) for p in pats):
            if key == "bonusDmg" and not re.search(
                r"攻擊力|基礎攻擊|基礎傷害|額外傷害|增加自身.{0,8}攻擊|更具殺傷|攻擊時.{0,12}造成",
                d,
            ):
                continue
            if key == "armor" and re.search(r"降低.{0,8}(?:防禦|護甲)", d) and not re.search(r"增加.{0,8}(?:防禦|護甲)", d):
                continue
            hit.append((key, label))
    return hit


def main() -> None:
    skills = load_js(SKILLS_JS, "SKILLS")
    heroes = load_js(HEROES_JS, "HEROES")
    rows = []
    for hid, arr in skills.items():
        h = heroes.get(hid) or {}
        for sk in arr:
            if not sk or sk.get("name") == "（資料站無此欄）":
                continue
            fx = sk.get("fx") or {}
            has = [k for k in DPS_KEYS if fx.get(k)]
            ment = mentioned(sk.get("desc") or "")
            missing = []
            for key, label in ment:
                cover = next(c[-1] for c in FACTORS if c[0] == key)
                if not any(fx.get(k) for k in cover):
                    missing.append(label)
            if not missing:
                continue
            rows.append({
                "faction": h.get("faction") or "",
                "hero": h.get("name") or hid,
                "hid": hid,
                "slot": sk.get("key") or "",
                "name": sk.get("name") or "",
                "kind": sk.get("kind") or "",
                "active": bool(sk.get("active")),
                "inCalc": bool(has),
                "fx": ",".join(has) or "—",
                "missing": "、".join(missing),
                "mentioned": "、".join(l for _, l in ment),
                "desc": re.sub(r"\s+", " ", sk.get("desc") or "")[:100],
            })
    order = {"D": 0, "W": 1, "E": 2, "R": 3, "T": 4, "N": 5}
    rows.sort(key=lambda x: (x["inCalc"], x["faction"], x["hero"], order.get(x["slot"], 9)))
    OUT.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    none = [r for r in rows if not r["inCalc"]]
    part = [r for r in rows if r["inCalc"]]
    print(json.dumps({"noneN": len(none), "partialN": len(part), "out": str(OUT)}, ensure_ascii=False))
    print("=== 完全未納入 ===")
    for r in none:
        print(f"{r['faction']}\t{r['hero']}\t{r['slot']}\t{r['name']}\t缺:{r['missing']}\t{r['kind']}")
    print("=== 已算但缺欄 ===")
    for r in part:
        print(f"{r['faction']}\t{r['hero']}\t{r['slot']}\t{r['name']}\t缺:{r['missing']}\t現:{r['fx']}")


if __name__ == "__main__":
    main()
