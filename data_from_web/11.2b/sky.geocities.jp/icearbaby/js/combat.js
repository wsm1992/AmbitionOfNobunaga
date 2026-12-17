    const AGI_ARMOR = 1/3;
    const STR_HP = 25;
    const INT_MP = 12;
    const STR_HPREGEN = 0.05;
    const INT_MPREGEN = 0.06;
    const BASE_MPREGEN = 0.01;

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

    const PRD_TABLE = [
      [5,0.00380,5.0,264], [10,0.01475,10.0,68], [15,0.03221,15.0,32],
      [20,0.05570,20.0,18], [25,0.08475,24.9,12], [30,0.11895,29.9,9],
      [35,0.14628,33.6,7], [40,0.18128,37.7,6], [45,0.21867,41.8,5],
      [50,0.25701,45.7,4], [55,0.29509,49.3,4], [60,0.33324,53.0,4],
      [65,0.38109,56.6,3], [70,0.42448,60.1,3], [75,0.46134,63.2,3],
      [80,0.50276,66.7,2], [85,0.57910,70.3,2], [90,0.67068,75.0,2],
      [95,0.77041,81.3,2]
    ];

    function prdCategory(value){
      return Math.round(Math.max(0, Math.min(1, asRate(value))) * 20 + 1e-10) * 5;
    }

    function prdRate(value){
      const category = prdCategory(value);
      return category === 0 ? 0 : category === 100 ? 1 : PRD_TABLE[category / 5 - 1][2] / 100;
    }

    function procProbability(value){
      return {rawChance:Math.max(0, Math.min(1, asRate(value))), chance:prdRate(value)};
    }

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
      return !!(fx.critChance || fx.bashChance || fx.ias || fx.asMult || fx.iasCap || fx.batMul || fx.bonusDmg || fx.agi || fx.str || fx.intel || fx.armor || fx.hp || fx.trueDmg || fx.onHitDmg || fx.evasion || fx.dmgPctHero || fx.cloneAtk || fx.atkPct || fx.attackBasePct || fx.physicalHitPct || fx.targetIasReduction || fx.targetArmorReduction || fx.lifesteal || fx.blockAmt || fx.magicRes || fx.cleaveDmg || fx.cleaveChance || fx.orbDmg || fx.orbChance || fx.poisonTruePerSec || fx.indepTruePerSec || fx.indepMagicPerSec || fx.trueHitDmg || fx.becomesRanged);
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
      const b = {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,batMul:1,iasCap:false,eva:0,atkPct:0,attackBasePct:0,targetIasReduction:0,targetArmorReduction:0,neverMiss:false,ls:0,blockSources:[],magicRes:0,notes:[]};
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
        if (fx.evasion) { const v=fxAt(fx.evasion,lvl); b.eva=Math.max(b.eva, asRate(v)); b.notes.push({src, stat:'閃避', v}); }
        if (fx.atkPct) { const v=fxAt(fx.atkPct,lvl); b.atkPct+=v; b.notes.push({src, stat:'攻擊力%', v:v}); }
        if (fx.attackBasePct) { const v=fxAt(fx.attackBasePct,lvl); b.attackBasePct+=v; b.notes.push({src, stat:'基礎與主屬攻擊%', v:v*100}); }
        if (fx.targetIasReduction) { const v=fxAt(fx.targetIasReduction,lvl); b.targetIasReduction=Math.max(b.targetIasReduction,v); b.notes.push({src, stat:'目標降攻速%', v}); }
        if (fx.targetArmorReduction) { const v=fxAt(fx.targetArmorReduction,lvl); b.targetArmorReduction=(b.targetArmorReduction||0)+v; b.notes.push({src, stat:'目標減甲', v}); }
        if (fx.physicalHitPct) b.notes.push({src, stat:'獨立物理附加期望%', v:prdRate(fxAt(fx.physicalHitChance==null?1:fx.physicalHitChance,lvl))*fxAt(fx.physicalHitPct,lvl)*100});
        if (fx.poisonTruePerSec) { const v=fxAt(fx.poisonTruePerSec,lvl); b.notes.push({src, stat:'慢性毒每秒真傷', v}); }
        if (fx.indepTruePerSec) { const v=fxAt(fx.indepTruePerSec,lvl); b.notes.push({src, stat:'獨立每秒真傷', v}); }
        if (fx.indepMagicPerSec) { const v=fxAt(fx.indepMagicPerSec,lvl); b.notes.push({src, stat:'獨立每秒法術', v}); }
        if (fx.trueHitDmg) { const v=fxAt(fx.trueHitDmg,lvl); b.notes.push({src, stat:'每擊真傷', v}); }
        if (fx.lifesteal) { const v=fxAt(fx.lifesteal,lvl); if (v>b.ls) b.ls=v; }
        if (fx.blockAmt) b.blockSources.push({name:src, amount:fxAt(fx.blockAmt,lvl), ...procProbability(fxAt(fx.blockChance==null?1:fx.blockChance,lvl))});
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

    function heroStats(h, lvl, items, passiveLvl, extra, opponentBonuses, agilityRatio){
      if (agilityRatio == null) agilityRatio = agiIasRatio;
      extra = extra || {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,batMul:1,eva:0,atkPct:0,neverMiss:false,notes:[],list:[]};
      const s = Number(h.baseStr) + Number(h.strPerLvl)*Math.max(0, (lvl||1)-1);
      const a = Number(h.baseAgi) + Number(h.agiPerLvl)*Math.max(0, (lvl||1)-1);
      const i = Number(h.baseInt) + Number(h.intPerLvl)*Math.max(0, (lvl||1)-1);
      let addS=extra.str, addA=extra.agi, addI=extra.intel, addDmg=0, addIas=extra.ias, addArmor=extra.armor, addHp=extra.hp, addMp=extra.mp||0, addHpR=extra.hpRegen||0, addMpR=extra.mpRegen||0, ls=0, eva=asRate(extra.eva||0), mres=h.baseMagicRes;
      let itemS=0, itemA=0, itemI=0, itemArmor=0;
      let mpRegenPct=extra.mpRegenPct||0;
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
        mpRegenPct += it.mpRegenPct||0;
        if ((it.lifesteal||0) > ls) ls = it.lifesteal;
        eva = Math.max(eva, asRate(it.evasion||0));
        mres += it.magicRes||0;
        if (it.spellRed) { spellRed = it.spellRed; spellRedSrc = it.name; }
        if (it.commandAura) commandAura = it.commandAura; // 多把正宗不疊，仍只 20%
        itemNotes.push(it.name);
      });
      if (h.ias && passiveLvl>0) addIas += h.ias[passiveLvl-1]||0;
      if (h.evasion && passiveLvl>0) eva = Math.max(eva, asRate(h.evasion[passiveLvl-1]||0));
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
      let bonusIas = addIas + ta * agilityRatio - targetIasReduction;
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
      const mpRegen = (ti*INT_MPREGEN + BASE_MPREGEN) * (1 + mpRegenPct) + addMpR;
      if ((extra.ls||0) > ls) ls = extra.ls;
      mres += extra.magicRes||0;
      if (spellRed) mres = 1 - (1-mres)*(1-spellRed);
      return {str:ts,agi:ta,int:ti,strWhite,strGreen,agiWhite,agiGreen,intWhite,intGreen,heroStr:s,heroAgi:a,heroInt:i,skillStr:extra.str||0,skillAgi:extra.agi||0,skillInt:extra.intel||0,white,whiteMin,whiteMax,green,avg,ias,cd,aps,armor,armorHero,armorSkill,armorGreen,itemArmor,hp,mp,hpRegen,mpRegen,rawEva:eva,eva:prdRate(eva),mres,ls,primary,primWhite,primGreen,dice,itemNotes,extra,auraBase,auraAdd,commandAura,spellRed,spellRedSrc,skillWhite,itemGreen,attackBase,attackBaseAdd,targetIasReduction,armorShred,addHp,addMp,bat:bat0,mpRegenPct};
    }

    function armorRed(armor){
      return (0.06*armor)/(1+0.06*Math.abs(armor)) * (armor>=0?1:-1);
    }

    function acquireStream(h, items, pLvl, timing, applied){
      const hero = [];
      (applied||[]).forEach(({lvl, fx, src:name}) => {
        if (fx.critChance) hero.push({kind:'crit', name, ...procProbability(fxAt(fx.critChance, lvl)), mult: fxAt(fx.critMult, lvl)||2, bonusDmg:fxAt(fx.critBonusDmg, lvl), trueDmg: fx.trueDmg ? fxAt(fx.trueDmg, lvl) : 0});
        if (fx.bashChance) hero.push({kind:'bash', name, ...procProbability(fxAt(fx.bashChance, lvl)), dmg: fxAt(fx.bashDmg, lvl)||0});
        if (fx.poisonTruePerSec) hero.push({kind:'poison', name, dps: fxAt(fx.poisonTruePerSec, lvl)});
      });
      if (h.crit && pLvl>0 && !hero.some(x=>x.kind==='crit')) {
        hero.push({kind:'crit', name:h.passiveName+' Lv'+pLvl, ...procProbability(h.crit[pLvl-1].chance), mult:h.crit[pLvl-1].mult, trueDmg:0});
      }
      if (h.bash && pLvl>0 && !hero.some(x=>x.kind==='bash')) {
        hero.push({kind:'bash', name:h.passiveName+' Lv'+pLvl, ...procProbability(h.bash[pLvl-1].chance), dmg:h.bash[pLvl-1].dmg});
      }
      const its = [];
      items.filter(Boolean).forEach(it => {
        if (it.critChance>0) its.push({kind:'crit', name:it.name, ...procProbability(it.critChance), mult:it.critMult, trueDmg:0});
        if (it.bashChance>0) its.push({kind:'bash', name:it.name, ...procProbability(it.bashChance), dmg:it.bashDmg||0});
        if (it.poisonTruePerSec) its.push({kind:'poison', name:it.name, dps: it.poisonTruePerSec});
      });
      return timing==='late' ? its.concat(hero) : hero.concat(its);
    }

    function pickChronicPoison(stream, applied){
      const list = (stream||[]).filter(x => x.kind==='poison');
      const suppressor = (applied||[]).find(effect => effect.fx.suppressesChronicPoison);
      if (suppressor) return {src:null, dps:0, list, suppressedBy:suppressor.src};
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
          const probability = procProbability(fxAt(fx.trueHitChance==null?1:fx.trueHitChance, lvl));
          const ch = probability.chance;
          const v = fxAt(fx.trueHitDmg, lvl);
          trueHit += ch * v;
          notes.push({src, kind:'trueHit', v, ch, ...probability});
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
      if (!crits.length) return {mult:1, chance:0, bonusDmg:0, rows:[]};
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
      const bonusDmg = rows.reduce((total, effect) => total + effect.effective * (effect.bonusDmg||0), 0);
      return {mult:e, chance: 1-prodAfter, bonusDmg, rows, none: prodAfter};
    }

    function expectedBash(stream){
      const bashes = [];
      stream.forEach((ev, idx) => {
        if (ev.kind!=='bash') return;
        const laterCrits = stream.slice(idx+1).filter(x => x.kind==='crit');
        const earlierCrits = stream.slice(0, idx).filter(x => x.kind==='crit');
        const cover = 1 - laterCrits.reduce((p,c)=>p*(1-c.chance), 1);
        const p = ev.chance * (1-cover);
        bashes.push({...ev, effective:p, cover, laterCrits, earlierCrits});
      });
      const e = bashes.reduce((s,b)=> s + b.effective * b.dmg, 0);
      return {list: bashes, e};
    }

    function itemOrbDamage(it){
      return Array.isArray(it.orbDmg) ? it.orbDmg[it.orbDmg.length-1] : (it.orbDmg || it.orbMagic || 0);
    }

    function collectOrbSources(aItems, applied){
      const list = [];
      aItems.filter(Boolean).forEach(it => {
        if (it.isOrb || it.orbDmg || it.orbMagic || it.orbAoe) {
          const dmg = itemOrbDamage(it);
          list.push({id:it.id, name: it.name, kind:'item', ...procProbability(it.orbChance==null?1:it.orbChance), dmg});
        }
      });
      (applied||[]).forEach(({fx, src, lvl}) => {
        if (!fx || (fx.orbDmg==null && fx.orbChance==null)) return;
        list.push({name: src, kind:'skill', overrides:fx.orbOverrides||[], ...procProbability(fxAt(fx.orbChance==null?1:fx.orbChance, lvl)), dmg: fxAt(fx.orbDmg, lvl)});
      });
      return list;
    }

    function forcedOrb(sources){
      return sources.find(source => (source.overrides||[]).some(id => sources.some(target => target.id===id))) || null;
    }

    function pickOrb(sources, side, selection){
      if (!sources.length) return null;
      const forced = forcedOrb(sources);
      if (forced) return forced;
      side = side || 'attacker';
      let index = selection == null ? ((state[side] && state[side].orbPick)|0) : (selection|0);
      if (index<0 || index>=sources.length) index = 0;
      return sources[index];
    }

    function canApplyItemCleave(item, hero, applied){
      return item.id!=='shenxi' || (!!hero?.typeLine?.includes('近戰') && !(applied||[]).some(effect => effect.fx.becomesRanged));
    }

    function collectCleaves(aItems, applied, hero){
      const list = [];
      aItems.filter(Boolean).forEach(it => {
        if (canApplyItemCleave(it, hero, applied) && (it.cleaveDmg || it.cleaveChance)) {
          list.push({name: it.name, ...procProbability(it.cleaveChance==null?1:it.cleaveChance), dmg: it.cleaveDmg||0});
        }
      });
      (applied||[]).forEach(({fx, src, lvl}) => {
        if (!fx || fx.cleaveDmg==null) return;
        list.push({name: src, ...procProbability(fxAt(fx.cleaveChance==null?1:fx.cleaveChance, lvl)), dmg: fxAt(fx.cleaveDmg, lvl)});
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
        ...procProbability(fxAt(effect.fx.physicalHitChance==null?1:effect.fx.physicalHitChance, effect.lvl)),
        pct:fxAt(effect.fx.physicalHitPct, effect.lvl),
        dmg:attack * fxAt(effect.fx.physicalHitPct, effect.lvl)
      }));
      return {list, e:list.reduce((total, effect) => total + effect.chance * effect.dmg, 0)};
    }

    function blockPhysicalHit(baseHit, items, bonuses, physicalHits, timing){
      const hero = (bonuses && bonuses.blockSources) || [];
      const equipment = (items||[]).filter(item => item && item.blockAmt && item.blockChance).map(item => ({
        name:item.name, amount:item.blockAmt, ...procProbability(item.blockChance)
      }));
      const sources = timing==='late' ? equipment.concat(hero) : hero.concat(equipment);
      const blocks = sources.map(source => ({...source, effective:0}));
      let none = 1;
      for (let index=blocks.length-1; index>=0; index--) {
        blocks[index].effective = blocks[index].chance * none;
        none *= 1 - blocks[index].chance;
      }
      const applyBlock = damage => none * damage + blocks.reduce((total, block) =>
        total + block.effective * Math.max(0, damage-block.amount), 0);
      const list = (physicalHits||[]).map(effect => ({...effect, after:applyBlock(effect.dmg)}));
      const physicalHitAfter = list.reduce((total, effect) => total + effect.chance*effect.after, 0);
      return {
        dmg:applyBlock(baseHit) + physicalHitAfter,
        notes:blocks.map(block => block.name+' 原始 '+(block.rawChance*100).toFixed(1)+'%（期望 '+(block.chance*100).toFixed(1)+'%） 有效 '+(block.effective*100).toFixed(1)+'%抵銷'+block.amount+'點'),
        blocks,
        none,
        physicalHits:list,
        physicalHitAfter
      };
    }

    function createCombatSnapshot(atkSide, defSide){
      atkSide = atkSide || 'attacker';
      defSide = defSide || 'defender';
      const attacker = resolveHero(atkSide);
      const defender = resolveHero(defSide);
      return {
        attacker, defender,
        attackerLevel:state[atkSide].lvl, defenderLevel:state[defSide].lvl,
        attackerBonuses:attacker ? collectHeroBonuses(attacker, atkSide) : null,
        defenderBonuses:defender ? collectHeroBonuses(defender, defSide) : null,
        attackerTiming:state[atkSide].timing || 'early',
        defenderTiming:state[defSide].timing || 'early',
        orbSelection:state[atkSide].orbPick|0,
        agilityRatio:agiIasRatio,
        dummy:defender ? null : dummyStats()
      };
    }
    function computeTotalDps(aItems, dItems, atkSide, defSide){
      return evaluateCombatDps(createCombatSnapshot(atkSide, defSide), aItems, dItems);
    }
    function evaluateCombatDps(context, aItems, dItems){
      return evaluateCombatResult(context, aItems, dItems).dps;
    }
    function evaluateCombatResult(context, aItems, dItems){
      const ah = context.attacker;
      if (!ah) return {dps:0, physical:0, magic:0, trueDamage:0, hps:0, attacker:null, defender:null};
      const dh = context.defender;
      const aBon = context.attackerBonuses;
      const dBon = context.defenderBonuses;
      const ast = heroStats(ah, context.attackerLevel, aItems, 0, aBon, dBon, context.agilityRatio);
      const dst = dh ? heroStats(dh, context.defenderLevel, dItems, 0, dBon, aBon, context.agilityRatio) : context.dummy;
      const stream = acquireStream(ah, aItems, 0, context.attackerTiming, aBon.list);
      const poisonPack = pickChronicPoison(stream, aBon.list);
      const crits = stream.filter(x => x.kind==='crit');
      const cex = expectedCritMult(crits);
      const bashE = expectedBash(stream).e;
      const trueE = crits.reduce((s,c)=> s + (c.trueDmg||0)*(c.chance||0), 0);
      const onHitE = (aBon.list||[]).reduce((s,a)=>{
        if (!a.fx.onHitDmg || a.fx.trueHitDmg || a.fx.indepTruePerSec || a.fx.indepMagicPerSec || a.fx.poisonTruePerSec) return s;
        const ch = prdRate(fxAt(a.fx.onHitChance==null?1:a.fx.onHitChance, a.lvl));
        return s + ch * fxAt(a.fx.onHitDmg, a.lvl);
      }, 0);
      const physRed = armorRed(dst.armor);
      const hit = aBon.neverMiss ? 1 : (1 - Math.max(0, Math.min(0.95, dst.eva||0)));
      const orbSources = collectOrbSources(aItems, aBon.list);
      const lsCoverOrb = (ast.ls||0) > 0;
      const orb = lsCoverOrb ? null : pickOrb(orbSources, null, context.orbSelection);
      const orbChance = orb ? orb.chance : 0;
      const orbDmg = orb ? orb.dmg : 0;
      const orbActual = orbChance * (1-(cex.chance||0));
      const magicPerHit = orbDmg * orbActual;
      const cleavePack = expectedCleave(collectCleaves(aItems, aBon.list, ah));
      const physicalHitPack = collectPhysicalHits(ast.avg, aBon.list);
      const baseHit = ast.avg * cex.mult + cex.bonusDmg + bashE + trueE + onHitE;
      const blockedHit = blockPhysicalHit(baseHit, dItems, dBon, physicalHitPack.list, context.defenderTiming);
      const physAfter = blockedHit.dmg * (1-physRed) * hit;
      const magicAfter = (magicPerHit + cleavePack.e) * (1-(dst.mres||0)) * hit;
      const dots = collectIndependentDots(aBon.list, dst.mres, ast.aps, hit);
      let cloneMul = 1;
      (aBon.list||[]).forEach(a => {
        if (!a.fx.cloneAtk) return;
        const n = fxAt(a.fx.cloneN || [1], a.lvl) || 1;
        cloneMul += n * fxAt(a.fx.cloneAtk, a.lvl);
      });
      const physical = physAfter * ast.aps * cloneMul;
      const magic = magicAfter * ast.aps + dots.magicPerSec;
      const trueDamage = poisonPack.dps + dots.truePerSec + dots.trueHitDps;
      const dps = physAfter * ast.aps * cloneMul + magicAfter * ast.aps + dots.magicPerSec + poisonPack.dps + dots.truePerSec + dots.trueHitDps;
      return {dps, physical, magic, trueDamage, hps:physAfter * (ast.ls||0) * ast.aps, attacker:ast, defender:dst};
    }
    function createObjectiveSnapshot(side){
      const incoming=createCombatSnapshot(otherSide(side), side);
      const opponent=incoming.attacker ? heroStats(incoming.attacker, incoming.attackerLevel, activeItems(otherSide(side)), 0, incoming.attackerBonuses, incoming.defenderBonuses, incoming.agilityRatio) : null;
      return {outgoing:createCombatSnapshot(side, otherSide(side)), incoming, duelReferenceHp:opponent?.hp??null, duelScoreVersion:'efficiency-v1'};
    }
    function duelFromRates(hp, opponentHp, loss, opponentLoss, referenceHp=opponentHp){
      if (![hp,opponentHp,loss,opponentLoss,referenceHp].every(Number.isFinite) || hp<=0 || opponentHp<=0 || referenceHp<=0) return null;
      loss = Math.max(0, loss);
      opponentLoss = Math.max(0, opponentLoss);
      const death = loss>0 ? hp/loss : Infinity;
      const opponentDeath = opponentLoss>0 ? opponentHp/opponentLoss : Infinity;
      const time = Math.min(death, opponentDeath);
      if (!Number.isFinite(time)) return {outcome:'stalemate', time:null, hp, opponentHp, score:-100, loss, opponentLoss, referenceHp};
      let remaining = Math.max(0, Math.min(hp, hp-loss*time));
      let opponentRemaining = Math.max(0, Math.min(opponentHp, opponentHp-opponentLoss*time));
      if (remaining <= 1e-10*Math.max(1,hp)) remaining=0;
      if (opponentRemaining <= 1e-10*Math.max(1,opponentHp)) opponentRemaining=0;
      const outcome = remaining>0 ? 'win' : opponentRemaining>0 ? 'loss' : 'draw';
      const score=outcome==='win' ? 100/(1+time) : outcome==='loss' ? -100*(opponentRemaining/referenceHp) : 0;
      return {outcome, time, hp:remaining, opponentHp:opponentRemaining, score, loss, opponentLoss, referenceHp};
    }
    function evaluateLoadoutObjective(context, mine, opponent, objective){
      if (objective==='reduction') return {score:-evaluateCombatDps(context.incoming, opponent, mine), duel:null};
      if (objective!=='duel') return {score:evaluateCombatDps(context.outgoing, mine, opponent), duel:null};
      if (!context.outgoing.attacker || !context.outgoing.defender) return {score:null, duel:null};
      const outgoing = evaluateCombatResult(context.outgoing, mine, opponent);
      const incoming = evaluateCombatResult(context.incoming, opponent, mine);
      const duel = duelFromRates(outgoing.attacker.hp, incoming.attacker.hp,
        incoming.dps-outgoing.attacker.hpRegen-outgoing.hps,
        outgoing.dps-incoming.attacker.hpRegen-incoming.hps, context.duelReferenceHp??incoming.attacker.hp);
      return {score:duel?.score??null, duel, outgoing, incoming};
    }

    function unskilledHeroBonuses(){
      return {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,batMul:1,eva:0,atkPct:0,attackBasePct:0,neverMiss:false,ls:0,magicRes:0,yellow:0,yellowAdd:0,blockSources:[],notes:[],list:[]};
    }
    function evaluateUnskilledDuel(hero, opponent, level, agilityRatio){
      const bonuses = unskilledHeroBonuses();
      const outgoing = {
        attacker:hero, defender:opponent, attackerLevel:level, defenderLevel:level,
        attackerBonuses:bonuses, defenderBonuses:bonuses,
        attackerTiming:'early', defenderTiming:'early', orbSelection:0, agilityRatio
      };
      const incoming = {...outgoing, attacker:opponent, defender:hero};
      const result = evaluateLoadoutObjective({outgoing, incoming}, [], [], 'duel');
      if (!result.duel) throw new Error('無法計算 '+hero.name+' 與 '+opponent.name+' 的對戰');
      const duel = result.duel;
      const match = {
        opponentId:opponent.id, outcome:duel.outcome, time:duel.time,
        hp:duel.hp, opponentHp:duel.opponentHp,
        dps:result.outgoing.dps, opponentDps:result.incoming.dps,
        loss:duel.loss, opponentLoss:duel.opponentLoss
      };
      const reverse = {
        opponentId:hero.id,
        outcome:duel.outcome==='win' ? 'loss' : duel.outcome==='loss' ? 'win' : duel.outcome,
        time:duel.time, hp:match.opponentHp, opponentHp:match.hp,
        dps:match.opponentDps, opponentDps:match.dps,
        loss:match.opponentLoss, opponentLoss:match.loss
      };
      return {match, reverse};
    }
    function compareHeroRankingRecords(left, right){
      return right.wins-left.wins || right.draws-left.draws || left.losses-right.losses;
    }
    function sortHeroRankingRows(rows){
      const sorted = rows.slice().sort((left, right) => compareHeroRankingRecords(left, right) || (left.hero.id<right.hero.id ? -1 : left.hero.id>right.hero.id ? 1 : 0));
      sorted.forEach((row, index) => {
        row.rank = index && !compareHeroRankingRecords(row, sorted[index-1]) ? sorted[index-1].rank : index+1;
      });
      return sorted;
    }
    function createHeroRankingCalculator(level, agilityRatio){
      if (![1,35].includes(level) || ![1,2].includes(agilityRatio)) throw new Error('不支援的英雄排行條件');
      const rows = Object.values(HEROES).map(hero => ({
        hero, stats:heroStats(hero, level, [], 0, unskilledHeroBonuses(), null, agilityRatio),
        wins:0, draws:0, losses:0, matches:[]
      }));
      const total = rows.length*(rows.length-1)/2;
      let heroIndex = 0, opponentIndex = 1, completed = 0, ranked = null;
      const record = (row, match) => {
        row.matches.push(match);
        if (match.outcome==='win') row.wins++;
        else if (match.outcome==='loss') row.losses++;
        else row.draws++;
      };
      return {
        total,
        step(milliseconds=8){
          const started = performance.now();
          do {
            if (completed>=total) break;
            const hero = rows[heroIndex], opponent = rows[opponentIndex];
            const result = evaluateUnskilledDuel(hero.hero, opponent.hero, level, agilityRatio);
            record(hero, result.match);
            record(opponent, result.reverse);
            completed++;
            opponentIndex++;
            if (opponentIndex>=rows.length) {
              heroIndex++;
              opponentIndex = heroIndex+1;
            }
          } while (performance.now()-started<Math.max(0,milliseconds));
          const done = completed===total;
          if (done && !ranked) ranked = sortHeroRankingRows(rows);
          return {done, completed, total, level, agilityRatio, rows:ranked};
        }
      };
    }

    function itemsForced(side, index, hiddenFlag){
      const hid = (state[side].hidden || [false,false,false,false,false,false]).slice();
      hid[index] = hiddenFlag;
      return state[side].slots.map((id, i) => (id && !hid[i]) ? ITEMS[id] : null);
    }

    function slotCpList(side, otherItems){
      const cps = [];
      const context = createObjectiveSnapshot(side);
      const objective = state[side].objective || (side==='attacker' ? 'dps' : 'reduction');
      state[side].slots.forEach((id, index) => {
        const item = id ? ITEMS[id] : null;
        if (!item) { cps[index] = null; return; }
        const on = evaluateLoadoutObjective(context, itemsForced(side, index, false), otherItems, objective);
        const off = evaluateLoadoutObjective(context, itemsForced(side, index, true), otherItems, objective);
        const contribution = Number.isFinite(on.score) && Number.isFinite(off.score) ? on.score-off.score : null;
        cps[index] = {dps:contribution, cp:Number.isFinite(contribution) && item.price>0 ? contribution/(item.price/1000) : null,
          duel:on.duel, reversal:on.duel?.outcome==='win' && off.duel?.outcome==='loss'};
      });
      return cps;
    }
