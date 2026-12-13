    const AGI_ARMOR = 1/3;
    const STR_HP = 25;
    const INT_MP = 12;
    const STR_HPREGEN = 0.05;
    const INT_MPREGEN = 0.05;

    function otherSide(side){ return side==='attacker' ? 'defender' : 'attacker'; }

    function resolveHero(side){
      const id = state[side] && state[side].heroId;
      if (!id || id==='dummy') return null;
      return HEROES[id] || null;
    }

    function heroesByFaction(fac){
      return Object.values(HEROES).filter(h => h.faction === fac);
    }

    function attrLabel(a){ return a==='str'?'力量': a==='agi'?'敏捷':'智慧'; }

    function skillsOf(h){ return (h && SKILLS[h.id]) ? SKILLS[h.id] : []; }

    function asRate(v){ if (v==null || v===0) return 0; return v > 1 ? v/100 : v; }

    function fxAt(arr, lvl){
      if (arr==null || arr===false) return 0;
      if (typeof arr === 'number' || typeof arr === 'boolean') return arr;
      if (!arr.length || lvl<=0) return 0;
      return arr[Math.min(lvl, arr.length)-1];
    }

    function skillMaxLvl(sk){
      if (!sk) return 1;
      if (sk.key === 'T') return 2;
      if (sk.key === 'N' || sk.key === 'D') return 1;
      const fx = sk.fx || {};
      let m = 0;
      Object.values(fx).forEach(v => { if (Array.isArray(v)) m = Math.max(m, v.length); });
      return Math.max(m, 4);
    }

    function isPointSkillKey(key){ return key==='W' || key==='E' || key==='R' || key==='T'; }

    function skillPointCap(key){
      if (key==='T') return 2;
      if (key==='W' || key==='E' || key==='R') return 4;
      return 1;
    }

    function skillPointsSpent(side){
      const lvls = (state[side] && state[side].skillLvl) || {};
      return ['W','E','R','T'].reduce((s,k)=> s + Math.max(0, lvls[k]|0), 0);
    }

    function yellowCap(side){
      const lvl = (state[side] && state[side].lvl) || 1;
      return Math.min(9, Math.max(0, lvl - skillPointsSpent(side)));
    }
    function yellowPoints(side){
      const cap = yellowCap(side);
      const y = state[side] && state[side].yellow;
      if (y == null) return cap;
      return Math.min(cap, Math.max(0, y|0));
    }

    function filledSkills(h){
      const map = {};
      skillsOf(h).forEach(s => { map[s.key] = s; });
      const keys = map.N ? ['N','D','W','E','R','T'] : ['D','W','E','R','T'];
      return keys.map(k => map[k] || {key:k, kind:'—', name:'（資料站無此欄）', active:false, desc:'', fx:{}});
    }

    function dpsFx(fx){
      if (!fx) return false;
      return !!(fx.critChance || fx.bashChance || fx.ias || fx.asMult || fx.iasCap || fx.batMul || fx.bonusDmg || fx.agi || fx.str || fx.intel || fx.armor || fx.hp || fx.trueDmg || fx.onHitDmg || fx.evasion || fx.dmgPctHero || fx.cloneAtk || fx.atkPct || fx.attackBasePct || fx.physicalHitPct || fx.targetIasReduction || fx.targetArmorReduction || fx.lifesteal || fx.blockAmt || fx.magicRes || fx.cleaveDmg || fx.cleaveChance || fx.orbDmg || fx.orbChance || fx.poisonTruePerSec || fx.indepTruePerSec || fx.indepMagicPerSec || fx.trueHitDmg);
    }

    function shouldApplySkill(side, sk){
      if (!dpsFx(sk.fx)) return false;
      if (!(state[side].skillOn && state[side].skillOn[sk.key])) return false;
      const lvl = effectiveSkillLvl(side, sk);
      if (lvl <= 0) return false;
      return true;
    }

    function skillLearnLevels(sk){
      const t = (sk.desc||'');
      const m = t.match(/學\s*習\s*等\s*級[:：]\s*([\d、,，\s]+)/);
      if (!m) return null;
      const lvls = m[1].split(/[、,，\s]+/).map(Number).filter(n => n>0);
      if (!lvls.length) return null;
      const mx = skillMaxLvl(sk);
      while (lvls.length < mx) lvls.push((lvls[lvls.length-1]||6) + 8);
      return lvls;
    }

    function effectiveSkillLvl(side, sk){
      let lvl = (state[side].skillLvl && state[side].skillLvl[sk.key]) || 0;
      const learns = skillLearnLevels(sk);
      const heroLvl = state[side].lvl || 1;
      if (learns && learns.length){
        let maxOk = 0;
        for (let i=0;i<learns.length;i++) if (heroLvl >= learns[i]) maxOk = i+1;
        lvl = Math.min(lvl, maxOk);
      }
      return lvl;
    }

    function appliedSkills(h, side){
      return filledSkills(h).filter(sk => shouldApplySkill(side, sk)).map(sk => {
        const lvl = effectiveSkillLvl(side, sk);
        return { sk, lvl, fx: sk.fx || {}, src: (sk.key + ' ' + sk.name + ' Lv' + lvl) };
      });
    }

    function collectHeroBonuses(h, side){
      const list = appliedSkills(h, side);
      const b = {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,batMul:1,iasCap:false,eva:0,atkPct:0,attackBasePct:0,targetIasReduction:0,targetArmorReduction:0,neverMiss:false,ls:0,blockChance:0,blockAmt:0,magicRes:0,notes:[]};
      list.forEach(({fx, src, lvl}) => {
        if (fx.str) { const v=fxAt(fx.str,lvl); b.str+=v; b.notes.push({src, stat:'力量', v}); }
        if (fx.agi) { const v=fxAt(fx.agi,lvl); b.agi+=v; b.notes.push({src, stat:'敏捷', v}); }
        if (fx.intel) { const v=fxAt(fx.intel,lvl); b.intel+=v; b.notes.push({src, stat:'智力', v}); }
        if (fx.armor) { const v=fxAt(fx.armor,lvl); b.armor+=v; b.notes.push({src, stat:'護甲', v}); }
        if (fx.hp) { const v=fxAt(fx.hp,lvl); b.hp+=v; b.notes.push({src, stat:'生命', v}); }
        if (fx.ias) { const v=fxAt(fx.ias,lvl); b.ias+=v; b.notes.push({src, stat:'攻速%', v}); }
        if (fx.bonusDmg) { const v=fxAt(fx.bonusDmg,lvl); b.bonusDmg+=v; b.notes.push({src, stat:'基礎攻擊', v}); }
        if (fx.asMult) { const v=(typeof fx.asMult==='number')?fx.asMult:fxAt(fx.asMult,lvl); b.asMult *= v; b.notes.push({src, stat:'攻速倍率', v}); }
        if (fx.iasCap) { b.iasCap = true; b.notes.push({src, stat:'攻速上限', v:400}); }
        if (fx.batMul) { const v=(typeof fx.batMul==='number')?fx.batMul:fxAt(fx.batMul,lvl); b.batMul = (b.batMul||1)*v; b.notes.push({src, stat:'基礎攻速BAT', v}); }
        if (fx.evasion) { const v=fxAt(fx.evasion,lvl); b.eva=Math.max(b.eva, asRate(v>1?v:v)); b.notes.push({src, stat:'閃避', v}); }
        if (fx.atkPct) { const v=fxAt(fx.atkPct,lvl); b.atkPct+=v; b.notes.push({src, stat:'攻擊力%', v:v}); }
        if (fx.attackBasePct) { const v=fxAt(fx.attackBasePct,lvl); b.attackBasePct+=v; b.notes.push({src, stat:'基礎與主屬攻擊%', v:v*100}); }
        if (fx.targetIasReduction) { const v=fxAt(fx.targetIasReduction,lvl); b.targetIasReduction=Math.max(b.targetIasReduction,v); b.notes.push({src, stat:'目標降攻速%', v}); }
        if (fx.targetArmorReduction) { const v=fxAt(fx.targetArmorReduction,lvl); b.targetArmorReduction=(b.targetArmorReduction||0)+v; b.notes.push({src, stat:'目標減甲', v}); }
        if (fx.physicalHitPct) b.notes.push({src, stat:'獨立物理附加期望%', v:asRate(fxAt(fx.physicalHitChance||1,lvl))*fxAt(fx.physicalHitPct,lvl)*100});
        if (fx.poisonTruePerSec) { const v=fxAt(fx.poisonTruePerSec,lvl); b.notes.push({src, stat:'慢性毒每秒真傷', v}); }
        if (fx.indepTruePerSec) { const v=fxAt(fx.indepTruePerSec,lvl); b.notes.push({src, stat:'獨立每秒真傷', v}); }
        if (fx.indepMagicPerSec) { const v=fxAt(fx.indepMagicPerSec,lvl); b.notes.push({src, stat:'獨立每秒法術', v}); }
        if (fx.trueHitDmg) { const v=fxAt(fx.trueHitDmg,lvl); b.notes.push({src, stat:'每擊真傷', v}); }
        if (fx.lifesteal) { const v=fxAt(fx.lifesteal,lvl); if (v>b.ls) b.ls=v; }
        if (fx.blockAmt) { b.blockAmt=Math.max(b.blockAmt, fxAt(fx.blockAmt,lvl)); b.blockChance=Math.max(b.blockChance, asRate(fxAt(fx.blockChance||[1],lvl))); }
        if (fx.magicRes) { b.magicRes+=fxAt(fx.magicRes,lvl); }
        if (fx.neverMiss) b.neverMiss = true;
      });
      const yp = yellowPoints(side);
      if (yp) {
        const add = yp * 2;
        b.str += add; b.agi += add; b.intel += add;
        b.notes.push({src:'黃點 ×'+yp, stat:'全能力', v:add});
      }
      if (state[side] && state[side].kaoshang) {
        b.hpPctRegen = 0.02;
        b.kaoshangArmor = 15;
        b.notes.push({src:'施予金錢犒賞全軍', stat:'護甲', v:15});
        b.notes.push({src:'施予金錢犒賞全軍', stat:'回血', v:'2%HP/秒'});
      }
      b.yellow = yp;
      b.yellowAdd = yp ? yp * 2 : 0;
      return { ...b, list };
    }

    function heroStats(h, lvl, items, passiveLvl, extra, opponentBonuses){
      extra = extra || {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,batMul:1,eva:0,atkPct:0,neverMiss:false,notes:[],list:[]};
      const s = Number(h.baseStr) + Number(h.strPerLvl)*Math.max(0, (lvl||1)-1);
      const a = Number(h.baseAgi) + Number(h.agiPerLvl)*Math.max(0, (lvl||1)-1);
      const i = Number(h.baseInt) + Number(h.intPerLvl)*Math.max(0, (lvl||1)-1);
      let addS=extra.str, addA=extra.agi, addI=extra.intel, addDmg=0, addIas=extra.ias, addArmor=extra.armor, addHp=extra.hp, addMp=extra.mp||0, addHpR=extra.hpRegen||0, addMpR=extra.mpRegen||0, ls=0, eva=extra.eva||0, mres=h.baseMagicRes;
      let itemS=0, itemA=0, itemI=0, itemArmor=0;
      const itemNotes = [];
      let spellRed=0, spellRedSrc='';
      let commandAura=0;
      items.forEach(it => {
        if (!it) return;
        itemS += it.str + it.all;
        itemA += it.agi + it.all;
        itemI += it.intel + it.all;
        addS += it.str + it.all;
        addA += it.agi + it.all;
        addI += it.intel + it.all;
        addDmg += it.dmg;
        addIas += it.ias;
        addArmor += it.armor;
        itemArmor += it.armor||0;
        addHp += it.hp;
        addMp += it.mp||0;
        addHpR += it.hpRegen||0;
        addMpR += it.mpRegen||0;
        if ((it.lifesteal||0) > ls) ls = it.lifesteal;
        eva = Math.max(eva, it.evasion||0);
        mres += it.magicRes||0;
        if (it.spellRed) { spellRed = it.spellRed; spellRedSrc = it.name; }
        if (it.commandAura) commandAura = it.commandAura; // 多把正宗不疊，仍只 20%
        itemNotes.push(it.name);
      });
      if (h.ias && passiveLvl>0) addIas += h.ias[passiveLvl-1]||0;
      if (h.evasion && passiveLvl>0) eva = Math.max(eva, h.evasion[passiveLvl-1]||0);
      const kaoArmor = extra.kaoshangArmor||0;
      addArmor += kaoArmor;
      const yAdd = extra.yellowAdd || 0;
      const ts=Math.trunc(s+addS), ta=Math.trunc(a+addA), ti=Math.trunc(i+addI);
      const strWhite=s, agiWhite=a, intWhite=i;
      const strGreen=itemS+(extra.str||0), agiGreen=itemA+(extra.agi||0), intGreen=itemI+(extra.intel||0);
      const primary = h.primaryAttr==='str'?ts: h.primaryAttr==='agi'?ta:ti;
      const primWhiteRaw = h.primaryAttr==='str' ? strWhite : h.primaryAttr==='agi' ? agiWhite : intWhite;
      const primWhite = Math.trunc(primWhiteRaw);
      const primGreen = primary - primWhite;
      const dice = (h.baseDmgMin+h.baseDmgMax)/2;
      const skillWhite = extra.bonusDmg||0;
      const whiteMin = (h.baseDmgMin||0) + primWhite + skillWhite;
      const whiteMax = (h.baseDmgMax||0) + primWhite + skillWhite;
      const white = (whiteMin + whiteMax) / 2;
      const itemGreen = addDmg;
      const auraBase = white;
      const auraAdd = commandAura ? auraBase * commandAura : 0;
      const attackBase = dice + primary;
      const attackBaseAdd = attackBase * (extra.attackBasePct || 0);
      const green = itemGreen + primGreen + auraAdd + attackBaseAdd;
      let avg = white + green;
      if (extra.atkPct) avg = (white) * (1 + extra.atkPct) + green;
      const targetIasReduction = (opponentBonuses && opponentBonuses.targetIasReduction) || 0;
      let bonusIas = addIas + ta * agiIasRatio - targetIasReduction;
      if (extra.iasCap) bonusIas = 400;
      const extraIas = Math.max(-80, Math.min(400, bonusIas));
      const bat0 = (h.bat / (extra.asMult || 1)) * (extra.batMul || 1);
      const speed = Math.min(5, Math.max(0.2, 1 + extraIas/100));
      let cd = bat0 / speed;
      let aps = 1/cd;
      const ias = extraIas;
      const armorShred = (opponentBonuses && opponentBonuses.targetArmorReduction) || 0;
      const armor = h.baseArmor + ta*AGI_ARMOR + addArmor - armorShred;
      const armorHero = Math.trunc((a||0) * AGI_ARMOR);
      const armorSkill = extra.armor||0;
      const armorGreen = itemArmor + (itemA + (extra.agi||0))*AGI_ARMOR + kaoArmor - armorShred;
      const hp = h.baseHp + ts*STR_HP + addHp;
      const mp = (h.baseMp||0) + ti*INT_MP + addMp;
      let hpRegen = ts*STR_HPREGEN + addHpR;
      if (extra.hpPctRegen) hpRegen += hp * extra.hpPctRegen;
      const mpRegen = ti*INT_MPREGEN + addMpR;
      if ((extra.ls||0) > ls) ls = extra.ls;
      mres += extra.magicRes||0;
      if (spellRed) mres = 1 - (1-mres)*(1-spellRed);
      return {str:ts,agi:ta,int:ti,strWhite,strGreen,agiWhite,agiGreen,intWhite,intGreen,heroStr:s,heroAgi:a,heroInt:i,skillStr:extra.str||0,skillAgi:extra.agi||0,skillInt:extra.intel||0,white,whiteMin,whiteMax,green,avg,ias,cd,aps,armor,armorHero,armorSkill,armorGreen,itemArmor,hp,mp,hpRegen,mpRegen,eva,mres,ls,primary,primWhite,primGreen,dice,itemNotes,extra,auraBase,auraAdd,commandAura,spellRed,spellRedSrc,skillWhite,itemGreen,attackBase,attackBaseAdd,targetIasReduction,armorShred,addHp,addMp};
    }

    function armorRed(armor){
      return (0.06*armor)/(1+0.06*Math.abs(armor)) * (armor>=0?1:-1);
    }

    function acquireStream(h, items, pLvl, timing, applied){
      const hero = [];
      (applied||[]).forEach(({lvl, fx, src:name}) => {
        if (fx.critChance) hero.push({kind:'crit', name, chance: asRate(fxAt(fx.critChance, lvl)), mult: fxAt(fx.critMult, lvl)||2, trueDmg: fx.trueDmg ? fxAt(fx.trueDmg, lvl) : 0});
        if (fx.bashChance) hero.push({kind:'bash', name, chance: asRate(fxAt(fx.bashChance, lvl)), dmg: fxAt(fx.bashDmg, lvl)||0});
        if (fx.poisonTruePerSec) hero.push({kind:'poison', name, dps: fxAt(fx.poisonTruePerSec, lvl)});
      });
      if (h.crit && pLvl>0 && !hero.some(x=>x.kind==='crit')) {
        hero.push({kind:'crit', name:h.passiveName+' Lv'+pLvl, chance:h.crit[pLvl-1].chance, mult:h.crit[pLvl-1].mult, trueDmg:0});
      }
      if (h.bash && pLvl>0 && !hero.some(x=>x.kind==='bash')) {
        hero.push({kind:'bash', name:h.passiveName+' Lv'+pLvl, chance:h.bash[pLvl-1].chance, dmg:h.bash[pLvl-1].dmg});
      }
      const its = [];
      items.filter(Boolean).forEach(it => {
        if (it.critChance>0) its.push({kind:'crit', name:it.name, chance:it.critChance, mult:it.critMult, trueDmg:0});
        if (it.bashChance>0) its.push({kind:'bash', name:it.name, chance:it.bashChance, dmg:it.bashDmg||0});
        if (it.poisonTruePerSec) its.push({kind:'poison', name:it.name, dps: it.poisonTruePerSec});
      });
      return timing==='late' ? its.concat(hero) : hero.concat(its);
    }

    function pickChronicPoison(stream){
      const list = (stream||[]).filter(x => x.kind==='poison');
      if (!list.length) return {src:null, dps:0, list};
      const last = list[list.length-1];
      return {src:last, dps:last.dps||0, list};
    }

    function collectIndependentDots(applied, mres, aps, hit){
      let truePerSec = 0, magicPerSec = 0, trueHit = 0;
      const notes = [];
      (applied||[]).forEach(({fx, src, lvl}) => {
        if (!fx) return;
        if (fx.indepTruePerSec) {
          const v = fxAt(fx.indepTruePerSec, lvl);
          truePerSec += v;
          notes.push({src, kind:'truePerSec', v});
        }
        if (fx.indepMagicPerSec) {
          const v = fxAt(fx.indepMagicPerSec, lvl);
          const after = v * (1-(mres||0));
          magicPerSec += after;
          notes.push({src, kind:'magicPerSec', v, after});
        }
        if (fx.trueHitDmg) {
          const ch = asRate(fxAt(fx.trueHitChance||1, lvl));
          const v = fxAt(fx.trueHitDmg, lvl);
          trueHit += ch * v;
          notes.push({src, kind:'trueHit', v, ch});
        }
      });
      return {truePerSec, magicPerSec, trueHit, trueHitDps: trueHit * (aps||0) * (hit==null?1:hit), notes};
    }

    function collectCrits(h, items, pLvl, timing, applied){
      return acquireStream(h, items, pLvl, timing, applied).filter(x => x.kind==='crit');
    }

    function collectBashes(h, items, pLvl, applied){
      return acquireStream(h, items, pLvl, 'early', applied).filter(x => x.kind==='bash');
    }

    function expectedCritMult(crits){
      // 取得順序聯集：後學完整機率，先學 ×(1-後者)，同時發以後者倍率為準
      if (!crits.length) return {mult:1, chance:0, rows:[]};
      const n = crits.length;
      const exclusive = new Array(n).fill(0);
      let prodAfter = 1;
      for (let i = n-1; i>=0; i--){
        exclusive[i] = crits[i].chance * prodAfter;
        prodAfter *= (1 - crits[i].chance);
      }
      let e = prodAfter;
      for (let i=0;i<n;i++) e += exclusive[i] * (crits[i].mult||1);
      const rows = crits.map((c,i)=>({...c, effective: exclusive[i], share: exclusive[i]}));
      return {mult:e, chance: 1-prodAfter, rows, none: prodAfter};
    }

    function expectedBash(stream){
      const bashes = [];
      stream.forEach((ev, idx) => {
        if (ev.kind!=='bash') return;
        const laterCrits = stream.slice(idx+1).filter(x => x.kind==='crit');
        const earlierCrits = stream.slice(0, idx).filter(x => x.kind==='crit');
        const cover = 1 - laterCrits.reduce((p,c)=>p*(1-c.chance), 1);
        const p = ev.chance * (1-cover);
        bashes.push({name:ev.name, chance:ev.chance, dmg:ev.dmg, effective:p, cover, laterCrits, earlierCrits});
      });
      const e = bashes.reduce((s,b)=> s + b.effective * b.dmg, 0);
      return {list: bashes, e};
    }

    function collectOrbSources(aItems, applied){
      const list = [];
      aItems.filter(Boolean).forEach(it => {
        if (it.isOrb || it.orbDmg || it.orbMagic) {
          const dmg = Array.isArray(it.orbDmg) ? it.orbDmg[it.orbDmg.length-1] : (it.orbDmg || it.orbMagic || 0);
          list.push({name: it.name, kind:'item', chance: asRate(it.orbChance==null?1:it.orbChance), dmg});
        }
      });
      (applied||[]).forEach(({fx, src, lvl}) => {
        if (!fx || (fx.orbDmg==null && fx.orbChance==null)) return;
        list.push({name: src, kind:'skill', chance: asRate(fxAt(fx.orbChance==null?1:fx.orbChance, lvl)), dmg: fxAt(fx.orbDmg, lvl)});
      });
      return list;
    }

    function pickOrb(sources, side){
      if (!sources.length) return null;
      side = side || 'attacker';
      let i = (state[side] && state[side].orbPick)|0;
      if (i<0 || i>=sources.length) i = 0;
      return sources[i];
    }

    function collectCleaves(aItems, applied){
      const list = [];
      aItems.filter(Boolean).forEach(it => {
        if (it.cleaveDmg || it.cleaveChance) {
          list.push({name: it.name, chance: asRate(it.cleaveChance||1), dmg: it.cleaveDmg||0});
        }
      });
      (applied||[]).forEach(({fx, src, lvl}) => {
        if (!fx || fx.cleaveDmg==null) return;
        list.push({name: src, chance: asRate(fxAt(fx.cleaveChance||[1], lvl)), dmg: fxAt(fx.cleaveDmg, lvl)});
      });
      return list;
    }

    function expectedCleave(list){
      const e = list.reduce((s,c)=> s + (c.chance||0)*(c.dmg||0), 0);
      return {list, e};
    }

    function collectPhysicalHits(attack, applied){
      const list = (applied||[]).filter(effect => effect.fx.physicalHitPct).map(effect => ({
        name:effect.src,
        chance:asRate(fxAt(effect.fx.physicalHitChance||1, effect.lvl)),
        pct:fxAt(effect.fx.physicalHitPct, effect.lvl),
        dmg:attack * fxAt(effect.fx.physicalHitPct, effect.lvl)
      }));
      return {list, e:list.reduce((total, effect) => total + effect.chance * effect.dmg, 0)};
    }

    function blockPhysicalHit(baseHit, items, bonuses, physicalHits){
      const groups = {};
      (items||[]).filter(Boolean).forEach(item => {
        if (!item.blockAmt || !item.blockChance) return;
        const key = String(item.blockAmt);
        (groups[key] = groups[key] || []).push(item);
      });
      if (bonuses && bonuses.blockAmt) {
        const key = String(bonuses.blockAmt);
        (groups[key] = groups[key] || []).push({name:'英雄格擋', blockChance:bonuses.blockChance||1, blockAmt:bonuses.blockAmt});
      }
      const blocks = Object.keys(groups).sort((left, right) => (+right)-(+left)).map(key => ({
        amount:+key,
        chance:1 - groups[key].reduce((probability, item) => probability*(1-item.blockChance), 1),
        names:groups[key].map(item => item.name).join('+')
      }));
      const applyBlock = damage => blocks.reduce((remaining, block) =>
        remaining*(1-block.chance) + Math.max(0, remaining-block.amount)*block.chance, damage);
      const list = (physicalHits||[]).map(effect => ({...effect, after:applyBlock(effect.dmg)}));
      const physicalHitAfter = list.reduce((total, effect) => total + effect.chance*effect.after, 0);
      return {
        dmg:applyBlock(baseHit) + physicalHitAfter,
        notes:blocks.map(block => block.names+' 聯集'+(block.chance*100).toFixed(1)+'%擋'+block.amount),
        physicalHits:list,
        physicalHitAfter
      };
    }

    function computeTotalDps(aItems, dItems, atkSide, defSide){
      atkSide = atkSide || 'attacker';
      defSide = defSide || 'defender';
      const ah = resolveHero(atkSide);
      if (!ah) return 0;
      const dh = resolveHero(defSide);
      const aBon = collectHeroBonuses(ah, atkSide);
      const dBon = dh ? collectHeroBonuses(dh, defSide) : null;
      const ast = heroStats(ah, state[atkSide].lvl, aItems, 0, aBon, dBon);
      const dst = dh ? heroStats(dh, state[defSide].lvl, dItems, 0, dBon, aBon) : dummyStats();
      const stream = acquireStream(ah, aItems, 0, state[atkSide].timing || 'early', aBon.list);
      const poisonPack = pickChronicPoison(stream);
      const crits = stream.filter(x => x.kind==='crit');
      const cex = expectedCritMult(crits);
      const bashE = expectedBash(stream).e;
      const trueE = crits.reduce((s,c)=> s + (c.trueDmg||0)*(c.chance||0), 0);
      const onHitE = (aBon.list||[]).reduce((s,a)=>{
        if (!a.fx.onHitDmg || a.fx.trueHitDmg || a.fx.indepTruePerSec || a.fx.indepMagicPerSec || a.fx.poisonTruePerSec) return s;
        const ch = asRate(fxAt(a.fx.onHitChance||[1], a.lvl));
        return s + ch * fxAt(a.fx.onHitDmg, a.lvl);
      }, 0);
      const physRed = armorRed(dst.armor);
      const hit = aBon.neverMiss ? 1 : (1 - Math.max(0, Math.min(0.95, dst.eva||0)));
      const orbSources = collectOrbSources(aItems, aBon.list);
      const lsCoverOrb = (ast.ls||0) > 0;
      let orb = lsCoverOrb ? null : pickOrb(orbSources, atkSide);
      const orbChance = orb ? orb.chance : 0;
      const orbDmg = orb ? orb.dmg : 0;
      const orbActual = orbChance * (1-(cex.chance||0));
      const magicPerHit = orbDmg * orbActual;
      const cleavePack = expectedCleave(collectCleaves(aItems, aBon.list));
      const physicalHitPack = collectPhysicalHits(ast.avg, aBon.list);
      const baseHit = ast.avg * cex.mult + bashE + trueE + onHitE;
      const blockedHit = blockPhysicalHit(baseHit, dItems, dBon, physicalHitPack.list);
      const physAfter = blockedHit.dmg * (1-physRed) * hit;
      const magicAfter = (magicPerHit + cleavePack.e) * (1-(dst.mres||0)) * hit;
      const dots = collectIndependentDots(aBon.list, dst.mres, ast.aps, hit);
      let cloneMul = 1;
      (aBon.list||[]).forEach(a => {
        if (!a.fx.cloneAtk) return;
        const n = fxAt(a.fx.cloneN || [1], a.lvl) || 1;
        cloneMul += n * fxAt(a.fx.cloneAtk, a.lvl);
      });
      return physAfter * ast.aps * cloneMul + magicAfter * ast.aps + dots.magicPerSec + poisonPack.dps + dots.truePerSec + dots.trueHitDps;
    }

    function itemsForced(side, index, hiddenFlag){
      const hid = (state[side].hidden || [false,false,false,false,false,false]).slice();
      hid[index] = hiddenFlag;
      return state[side].slots.map((id, i) => (id && !hid[i]) ? ITEMS[id] : null);
    }

    function slotCpList(side, otherItems){
      const cps = [];
      const atk = state.focusSide || 'attacker';
      const def = otherSide(atk);
      state[side].slots.forEach((id, i) => {
        const it = id ? ITEMS[id] : null;
        if (!it) { cps[i] = null; return; }
        let aOn, aOff, dOn, dOff;
        if (side===atk) {
          aOn  = itemsForced(atk, i, false);
          aOff = itemsForced(atk, i, true);
          dOn = dOff = otherItems;
        } else {
          aOn = aOff = otherItems;
          dOn  = itemsForced(def, i, false);
          dOff = itemsForced(def, i, true);
        }
        const dpsOn  = computeTotalDps(aOn,  dOn,  atk, def);
        const dpsOff = computeTotalDps(aOff, dOff, atk, def);
        const contrib = (side===atk) ? (dpsOn - dpsOff) : (dpsOff - dpsOn);
        cps[i] = {dps: contrib, cp: contrib / (it.price / 1000)};
      });
      return cps;
    }

