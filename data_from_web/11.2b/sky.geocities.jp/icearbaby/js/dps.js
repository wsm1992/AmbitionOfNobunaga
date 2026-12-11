    const AGI_ARMOR = 0.3;
    const STR_HP = 25;
    const INT_MP = 15;
    const STR_HPREGEN = 0.05;
    const INT_MPREGEN = 0.05;
    let agiIasRatio = 2;
    let modalSide = 'attacker';
    let modalSlot = 0;
    let heroModalSide = 'attacker';
    let itemModalCat = 'all';
    let itemModalShop = 'all';
    let heroGroupMode = 'faction';
    let itemGroupMode = 'cat';
    let itemSort = 'price';
    let itemSortDescending = false;
    const ITEM_GOLD_CAP = 15000;
    const state = {
      focusSide: 'attacker',
      attacker: { heroId: null, lvl: 18, timing: 'early', skillOn: {}, skillLvl: {}, orbPick: 0, slots: [null,null,null,null,null,null], hidden: [false,false,false,false,false,false] },
      defender: { heroId: null, lvl: 18, timing: 'early', skillOn: {}, skillLvl: {}, orbPick: 0, slots: [null,null,null,null,null,null], hidden: [false,false,false,false,false,false] },
      inspectId: null
    };
    const SAVE_KEY = 'nobunaga-dps-11.2b-v1';

    function $(id){ return document.getElementById(id); }
    function otherSide(side){ return side==='attacker' ? 'defender' : 'attacker'; }
    function resolveHero(side){
      const id = state[side] && state[side].heroId;
      if (!id || id==='dummy') return null;
      return HEROES[id] || null;
    }
    function setFocusSide(side){
      state.focusSide = (side==='defender') ? 'defender' : 'attacker';
      updateAll();
    }
    function dummyStats(){
      return {str:0,agi:0,int:0,strWhite:0,strGreen:0,agiWhite:0,agiGreen:0,intWhite:0,intGreen:0,white:0,green:0,avg:0,ias:0,cd:0,aps:0,armor:+$('dummy-armor').value, hp:+$('dummy-hp').value,
              mp:0,hpRegen:0,mpRegen:0,eva:0, mres:(+$('dummy-mres').value)/100, ls:0, primary:0, dice:0};
    }
    function snapSide(side){
      const s = state[side];
      return {
        heroId: s.heroId,
        lvl: s.lvl,
        timing: s.timing,
        skillOn: Object.assign({}, s.skillOn||{}),
        skillLvl: Object.assign({}, s.skillLvl||{}),
        orbPick: s.orbPick|0,
        slots: (s.slots||[]).slice(0,6),
        hidden: (s.hidden||[]).slice(0,6),
        _skillHero: s._skillHero || s.heroId
      };
    }
    function sanitizeSlots(arr){
      const out = [null,null,null,null,null,null];
      if (!Array.isArray(arr)) return out;
      for (let i=0;i<6;i++) out[i] = (arr[i] && ITEMS[arr[i]]) ? arr[i] : null;
      return out;
    }
    function sanitizeHidden(arr){
      const out = [false,false,false,false,false,false];
      if (!Array.isArray(arr)) return out;
      for (let i=0;i<6;i++) out[i] = !!arr[i];
      return out;
    }
    function applySavedSide(side, data){
      if (!data || typeof data !== 'object') return false;
      let heroId = data.heroId;
      if (heroId === 'dummy') {
        if (side !== 'defender') return false;
      } else if (!heroId || !HEROES[heroId]) {
        return false;
      }
      const s = state[side];
      s.heroId = heroId;
      s.lvl = Math.max(1, Math.min(35, +data.lvl || 18));
      s.timing = data.timing==='late' ? 'late' : 'early';
      s.orbPick = data.orbPick|0;
      s.slots = sanitizeSlots(data.slots);
      s.hidden = sanitizeHidden(data.hidden);
      s.skillOn = (data.skillOn && typeof data.skillOn==='object') ? Object.assign({}, data.skillOn) : {};
      s.skillLvl = (data.skillLvl && typeof data.skillLvl==='object') ? Object.assign({}, data.skillLvl) : {};
      s._skillHero = (heroId && heroId!=='dummy') ? heroId : null;
      return true;
    }
    function saveSetup(){
      try {
        const payload = {
          v: 1,
          focusSide: state.focusSide,
          agiIasRatio: agiIasRatio,
          dummy: {
            armor: $('dummy-armor') ? +$('dummy-armor').value : 10,
            hp: $('dummy-hp') ? +$('dummy-hp').value : 3000,
            mres: $('dummy-mres') ? +$('dummy-mres').value : 25
          },
          attacker: snapSide('attacker'),
          defender: snapSide('defender'),
          inspectId: state.inspectId || null
        };
        localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      } catch (e) {}
    }
    function paintAgiIasBtns(){
      const b2 = $('agi-ias-2'), b1 = $('agi-ias-1');
      if (!b2 || !b1) return;
      b2.className = agiIasRatio===2
        ? 'px-2 py-0.5 rounded font-mono-num font-semibold bg-amber-500/25 text-amber-300 border border-amber-400/50 transition'
        : 'px-2 py-0.5 rounded font-mono-num font-semibold text-gray-400 hover:text-white transition';
      b1.className = agiIasRatio===1
        ? 'px-2 py-0.5 rounded font-mono-num font-semibold bg-amber-500/25 text-amber-300 border border-amber-400/50 transition'
        : 'px-2 py-0.5 rounded font-mono-num font-semibold text-gray-400 hover:text-white transition';
    }
    function loadSetup(){
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return false;
        const p = JSON.parse(raw);
        if (!p || p.v!==1) return false;
        if (!applySavedSide('attacker', p.attacker) || !applySavedSide('defender', p.defender)) return false;
        if (p.focusSide==='defender' || p.focusSide==='attacker') state.focusSide = p.focusSide;
        if (p.agiIasRatio===1 || p.agiIasRatio===2) agiIasRatio = p.agiIasRatio;
        if (p.dummy) {
          if ($('dummy-armor') && isFinite(+p.dummy.armor)) $('dummy-armor').value = p.dummy.armor;
          if ($('dummy-hp') && isFinite(+p.dummy.hp)) $('dummy-hp').value = p.dummy.hp;
          if ($('dummy-mres') && isFinite(+p.dummy.mres)) $('dummy-mres').value = p.dummy.mres;
        }
        if ($('atk-lvl')) $('atk-lvl').value = state.attacker.lvl;
        if ($('def-lvl')) $('def-lvl').value = state.defender.lvl;
        if ($('atk-passive-timing')) $('atk-passive-timing').value = state.attacker.timing;
        if ($('def-passive-timing')) $('def-passive-timing').value = state.defender.timing;
        paintAgiIasBtns();
        if (p.inspectId && ITEMS[p.inspectId]) state.inspectId = p.inspectId;
        paintInspect(state.inspectId ? ITEMS[state.inspectId] : null);
        return true;
      } catch (e) {
        return false;
      }
    }
    function paintInspect(it){
      const html = !it
        ? '<p class="text-[11px] text-gray-500">點裝備欄或清單，睇完整說明</p>'
        : `<div class="flex gap-3 items-start">
            <img src="${it.img}" alt="" class="w-12 h-12 rounded object-cover bg-black/40 shrink-0" onerror="this.style.opacity=0.2">
            <div class="min-w-0 flex-1">
              <div class="text-sm text-amber-200">${it.name}${it.base?basePill(it.base):''} <span class="text-[11px] text-gray-400">金 ${it.price||0}　${it.shop||''}</span></div>
              <div class="item-inspect-desc text-[12px] text-gray-300 whitespace-pre-wrap leading-relaxed mt-0.5"></div>
            </div>
          </div>`;
      ['item-inspect','modal-item-inspect'].forEach(id => {
        const el = $(id);
        if (!el) return;
        el.innerHTML = html;
        const d = el.querySelector('.item-inspect-desc');
        if (d && it) d.textContent = it.desc || '';
      });
    }
    function inspectItem(id){
      const it = id && ITEMS[id];
      state.inspectId = it ? it.id : null;
      paintInspect(it || null);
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
      const fx = sk.fx || {};
      let m = 0;
      Object.values(fx).forEach(v => { if (Array.isArray(v)) m = Math.max(m, v.length); });
      if (sk.key === 'T') return Math.max(m, 3);
      if (sk.key === 'N') return Math.max(m, 1);
      if (sk.key === 'D' && m <= 1) return Math.max(m, 1);
      return Math.max(m, 4);
    }
    function filledSkills(h){
      const map = {};
      skillsOf(h).forEach(s => { map[s.key] = s; });
      const keys = map.N ? ['N','D','W','E','R','T'] : ['D','W','E','R','T'];
      return keys.map(k => map[k] || {key:k, kind:'—', name:'（資料站無此欄）', active:false, desc:'', fx:{}});
    }
    function initSkillState(side, h){
      const on = {}, lvl = {};
      filledSkills(h).forEach(sk => {
        const calc = dpsFx(sk.fx);
        on[sk.key] = !!(calc && !sk.active);
        const mx = skillMaxLvl(sk);
        lvl[sk.key] = sk.key==='T' ? Math.min(2, mx||2) : (mx<=1 ? mx : mx);
      });
      state[side].skillOn = on;
      state[side].skillLvl = lvl;
      state[side]._skillHero = h && h.id;
    }
    function ensureSkillState(side, h){
      if (!h) return;
      if (state[side]._skillHero !== h.id) initSkillState(side, h);
    }
    function dpsFx(fx){
      if (!fx) return false;
      return !!(fx.critChance || fx.bashChance || fx.ias || fx.asMult || fx.bonusDmg || fx.agi || fx.str || fx.intel || fx.armor || fx.hp || fx.trueDmg || fx.onHitDmg || fx.evasion || fx.dmgPctHero || fx.cloneAtk || fx.atkPct || fx.attackBasePct || fx.physicalHitPct || fx.targetIasReduction || fx.lifesteal || fx.blockAmt || fx.magicRes || fx.cleaveDmg || fx.cleaveChance || fx.orbDmg || fx.orbChance);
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
      const b = {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,eva:0,atkPct:0,attackBasePct:0,targetIasReduction:0,neverMiss:false,ls:0,blockChance:0,blockAmt:0,magicRes:0,notes:[]};
      list.forEach(({fx, src, lvl}) => {
        if (fx.str) { const v=fxAt(fx.str,lvl); b.str+=v; b.notes.push({src, stat:'力量', v}); }
        if (fx.agi) { const v=fxAt(fx.agi,lvl); b.agi+=v; b.notes.push({src, stat:'敏捷', v}); }
        if (fx.intel) { const v=fxAt(fx.intel,lvl); b.intel+=v; b.notes.push({src, stat:'智力', v}); }
        if (fx.armor) { const v=fxAt(fx.armor,lvl); b.armor+=v; b.notes.push({src, stat:'護甲', v}); }
        if (fx.hp) { const v=fxAt(fx.hp,lvl); b.hp+=v; b.notes.push({src, stat:'生命', v}); }
        if (fx.ias) { const v=fxAt(fx.ias,lvl); b.ias+=v; b.notes.push({src, stat:'攻速%', v}); }
        if (fx.bonusDmg) { const v=fxAt(fx.bonusDmg,lvl); b.bonusDmg+=v; b.notes.push({src, stat:'基礎攻擊', v}); }
        if (fx.asMult) { const v=(typeof fx.asMult==='number')?fx.asMult:fxAt(fx.asMult,lvl); b.asMult *= v; b.notes.push({src, stat:'攻速倍率', v}); }
        if (fx.evasion) { const v=fxAt(fx.evasion,lvl); b.eva=Math.max(b.eva, asRate(v>1?v:v)); b.notes.push({src, stat:'閃避', v}); }
        if (fx.atkPct) { const v=fxAt(fx.atkPct,lvl); b.atkPct+=v; b.notes.push({src, stat:'攻擊力%', v:v}); }
        if (fx.attackBasePct) { const v=fxAt(fx.attackBasePct,lvl); b.attackBasePct+=v; b.notes.push({src, stat:'基礎與主屬攻擊%', v:v*100}); }
        if (fx.targetIasReduction) { const v=fxAt(fx.targetIasReduction,lvl); b.targetIasReduction=Math.max(b.targetIasReduction,v); b.notes.push({src, stat:'目標降攻速%', v}); }
        if (fx.physicalHitPct) b.notes.push({src, stat:'獨立物理附加期望%', v:asRate(fxAt(fx.physicalHitChance||1,lvl))*fxAt(fx.physicalHitPct,lvl)*100});
        if (fx.lifesteal) { const v=fxAt(fx.lifesteal,lvl); if (v>b.ls) b.ls=v; }
        if (fx.blockAmt) { b.blockAmt=Math.max(b.blockAmt, fxAt(fx.blockAmt,lvl)); b.blockChance=Math.max(b.blockChance, asRate(fxAt(fx.blockChance||[1],lvl))); }
        if (fx.magicRes) { b.magicRes+=fxAt(fx.magicRes,lvl); }
        if (fx.neverMiss) b.neverMiss = true;
      });
      return { ...b, list };
    }


    function setAgiIasRatio(v){
      agiIasRatio = v;
      $('agi-ias-2').className = v===2
        ? 'px-2 py-0.5 rounded font-mono-num font-semibold bg-amber-500/25 text-amber-300 border border-amber-400/50 transition'
        : 'px-2 py-0.5 rounded font-mono-num font-semibold text-gray-400 hover:text-white transition';
      $('agi-ias-1').className = v===1
        ? 'px-2 py-0.5 rounded font-mono-num font-semibold bg-amber-500/25 text-amber-300 border border-amber-400/50 transition'
        : 'px-2 py-0.5 rounded font-mono-num font-semibold text-gray-400 hover:text-white transition';
      updateAll();
    }

    function defaultHero(facPrefer, namePrefer){
      const all = Object.values(HEROES);
      const hit = all.find(h => h.name === namePrefer);
      if (hit) return hit.id;
      const fac = all.find(h => h.faction === facPrefer);
      return (fac || all[0]).id;
    }

    function textMatch(q, parts){
      if (!q) return true;
      const hay = parts.filter(Boolean).join(' ').toLowerCase();
      return q.toLowerCase().split(/\s+/).every(tok => tok && hay.includes(tok));
    }
    function openHeroModal(side){
      heroModalSide = side;
      $('hero-modal').classList.remove('hidden');
      renderHeroModal();
      setTimeout(() => { const el = $('hero-search'); el && el.focus(); }, 0);
    }
    function closeHeroModal(){ $('hero-modal').classList.add('hidden'); }

    function closeHeroSheet(){ const m=$('hero-sheet-modal'); if(m) m.classList.add('hidden'); }
    function fmtSkillFx(fx){
      if (!fx) return '';
      const bits=[];
      const arr = (v)=> Array.isArray(v)? v.join('/') : String(v);
      if (fx.critChance) bits.push('一擊斬 '+arr(fx.critChance)+'% × '+arr(fx.critMult)+' 倍');
      if (fx.bashChance) bits.push('狂怒擊 '+arr(fx.bashChance)+'% +'+arr(fx.bashDmg));
      if (fx.ias) bits.push('攻速 +'+arr(fx.ias)+'%');
      if (fx.asMult) bits.push('攻速倍率 ×'+arr(fx.asMult));
      if (fx.bonusDmg) bits.push('加攻 +'+arr(fx.bonusDmg));
      if (fx.atkPct) bits.push('攻擊力 +'+arr((Array.isArray(fx.atkPct)?fx.atkPct.map(x=>x*100):[fx.atkPct*100]))+'%');
      if (fx.attackBasePct) bits.push('基礎與主屬攻擊 +'+arr(Array.isArray(fx.attackBasePct)?fx.attackBasePct.map(value=>value*100):fx.attackBasePct*100)+'%（不含武器直接加攻）');
      if (fx.targetIasReduction) bits.push('目標攻速 −'+arr(fx.targetIasReduction)+'%（目前生效）');
      if (fx.physicalHitPct) bits.push('獨立物理附加 '+arr(Array.isArray(fx.physicalHitChance)?fx.physicalHitChance.map(value=>asRate(value)*100):asRate(fx.physicalHitChance||1)*100)+'%機率 × 當前總攻擊'+arr(Array.isArray(fx.physicalHitPct)?fx.physicalHitPct.map(value=>value*100):fx.physicalHitPct*100)+'%（不乘暴擊）');
      if (fx.lifesteal) bits.push('吸血 '+arr((Array.isArray(fx.lifesteal)?fx.lifesteal.map(x=>x*100):[fx.lifesteal*100]))+'%');
      if (fx.str) bits.push('力量 +'+arr(fx.str));
      if (fx.agi) bits.push('敏捷 +'+arr(fx.agi));
      if (fx.intel) bits.push('智力 +'+arr(fx.intel));
      if (fx.hp) bits.push('生命 +'+arr(fx.hp));
      if (fx.armor) bits.push('護甲 +'+arr(fx.armor));
      if (fx.evasion) bits.push('閃避 '+arr((Array.isArray(fx.evasion)?fx.evasion.map(x=>x*100):[fx.evasion*100]))+'%');
      if (fx.blockAmt) bits.push('格擋 '+arr(fx.blockAmt));
      if (fx.magicRes) bits.push('魔抗 '+arr((Array.isArray(fx.magicRes)?fx.magicRes.map(x=>x*100):[fx.magicRes*100]))+'%');
      if (fx.onHitDmg) bits.push('普攻附加 '+arr(fx.onHitDmg)+(fx.onHitTrue?'（真實）':''));
      if (fx.cleaveDmg) bits.push('粉碎波 '+arr(fx.cleaveChance)+'% × '+arr(fx.cleaveDmg)+'（吃魔抗、不相沖）');
      if (fx.orbDmg) bits.push('法球 '+arr(fx.orbChance? (Array.isArray(fx.orbChance)?fx.orbChance.map(x=>x>1?x:x*100):[(fx.orbChance>1?fx.orbChance:fx.orbChance*100)]) : [100])+'% × '+arr(fx.orbDmg));
      if (fx.cloneAtk) bits.push('分身攻擊 '+arr((Array.isArray(fx.cloneAtk)?fx.cloneAtk.map(x=>x*100):[fx.cloneAtk*100]))+'%');
      if (fx.neverMiss) bits.push('必中');
      return bits.join('；');
    }
    function openHeroSheet(side){
      const hid = side==='attacker' ? state.attacker.heroId : state.defender.heroId;
      const h = hid==='dummy' ? null : HEROES[hid];
      const box = $('hero-sheet-body');
      $('hero-sheet-modal').classList.remove('hidden');
      if (!h){
        $('sheet-hero-img').src = '';
        $('sheet-hero-name').textContent = '測試木樁';
        $('sheet-hero-sub').textContent = '無技能／屬性成長';
        box.innerHTML = '<p class="text-gray-400 text-xs">木樁用手動護甲／血量／魔抗，沒有英雄技能。</p>';
        return;
      }
      $('sheet-hero-img').src = h.img || '';
      $('sheet-hero-name').textContent = h.name;
      $('sheet-hero-sub').textContent = h.faction + '｜' + attrLabel(h.primaryAttr) + (h.typeLine?('｜'+h.typeLine):'');
      const lv = side==='attacker' ? state.attacker.lvl : state.defender.lvl;
      const atLv = (b,g)=> (b + g*(lv-1)).toFixed(1);
      const sorted = filledSkills(h);
      let skillsHtml = sorted.map(s => {
          const fx = fmtSkillFx(s.fx);
          return '<div class="bg-[#1a1e27] border border-gray-800 rounded-lg p-2.5">'+
            '<div class="text-xs font-semibold text-amber-200">'+s.key+'　'+(s.name||'')+'　<span class="text-gray-500 font-normal">'+(s.kind||'')+(s.active?'／主動':'／被動')+'</span>'+(s.base?'　<span class="text-sky-300 font-normal">基底 '+s.base+'</span>':'')+'</div>'+
            (s.desc ? '<div class="text-[11px] text-gray-400 mt-1">'+s.desc+'</div>' : '')+
            (fx ? '<div class="text-[11px] text-emerald-300/90 mt-1 font-mono-num">計算用：'+fx+'</div>' : '<div class="text-[11px] text-gray-500 mt-1">不計入普攻 DPS</div>')+
            '</div>';
        }).join('');
      const rNote = (h.passiveDesc && sorted.some(s=>s.key==='R')) ? '<div class="text-[11px] text-gray-500 whitespace-pre-wrap border border-gray-800/80 rounded p-2">資料站Ｒ原文：\n'+h.passiveDesc+'</div>' : '';
      box.innerHTML =
        '<div class="bg-[#12141a] border border-gray-800 rounded-lg p-3">'+
        '<div class="text-xs font-bold text-amber-300/90 mb-2">屬性成長（資料站）</div>'+
        '<div class="grid grid-cols-3 gap-2 text-[11px] font-mono-num">'+
        '<div class="bg-[#191c24] rounded p-2"><div class="text-red-300">力量 '+(h.primaryAttr==="str"?"（主）":"")+'</div><div class="text-white text-sm mt-0.5">'+h.baseStr+' + '+h.strPerLvl+'/級</div><div class="text-gray-500">Lv'+lv+' → '+atLv(h.baseStr,h.strPerLvl)+'</div></div>'+
        '<div class="bg-[#191c24] rounded p-2"><div class="text-emerald-300">敏捷 '+(h.primaryAttr==="agi"?"（主）":"")+'</div><div class="text-white text-sm mt-0.5">'+h.baseAgi+' + '+h.agiPerLvl+'/級</div><div class="text-gray-500">Lv'+lv+' → '+atLv(h.baseAgi,h.agiPerLvl)+'</div></div>'+
        '<div class="bg-[#191c24] rounded p-2"><div class="text-sky-300">智力 '+(h.primaryAttr==="int"?"（主）":"")+'</div><div class="text-white text-sm mt-0.5">'+h.baseInt+' + '+h.intPerLvl+'/級</div><div class="text-gray-500">Lv'+lv+' → '+atLv(h.baseInt,h.intPerLvl)+'</div></div>'+
        '</div>'+
        '<p class="text-[10px] text-gray-500 mt-2">主屬每點 +1 攻擊；力量 +25 HP；敏捷 +0.3 護甲、+2% 攻速。</p>'+
        '</div>'+
        '<div class="text-xs font-bold text-amber-300/90">全部技能（D／W／E／R／T）</div>'+
        skillsHtml + rNote;
    }

    function setHeroGroup(mode){
      heroGroupMode = (mode==='attr') ? 'attr' : 'faction';
      renderHeroModal();
    }
    function renderHeroModal(){
      document.querySelectorAll('.hero-group-btn').forEach(btn => {
        const on = btn.getAttribute('data-hero-group') === heroGroupMode;
        btn.className = 'hero-group-btn px-3 py-1 rounded text-xs font-medium ' + (on
          ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
          : 'bg-gray-800 text-gray-400 hover:text-white');
      });
      const q = ($('hero-search').value || '').trim();
      const box = $('hero-modal-list');
      box.innerHTML = '';
      const match = (h) => textMatch(q, [h.name, h.faction, h.passiveName, h.passiveDesc, h.typeLine, attrLabel(h.primaryAttr)]);
      const groups = heroGroupMode==='attr'
        ? [['力量','str'],['敏捷','agi'],['智慧','int']].map(([title,k]) => ({
            title, hs: Object.values(HEROES).filter(h => h.primaryAttr===k && match(h))
          }))
        : ['織田軍','聯合軍','中立軍'].map(fac => ({
            title: fac, hs: heroesByFaction(fac).filter(match)
          }));
      let total = 0;
      groups.forEach(g => {
        if (!g.hs.length) return;
        total += g.hs.length;
        const title = document.createElement('div');
        title.className = 'col-span-full text-xs font-bold text-amber-300/80 pt-1';
        title.textContent = g.title + '（' + g.hs.length + '）';
        box.appendChild(title);
        g.hs.forEach(h => {
          const b = document.createElement('button');
          b.className = 'flex items-center gap-2 p-1.5 rounded-lg bg-[#1a1e27] border border-gray-800 hover:border-amber-400/60 text-left';
          b.onclick = () => selectHero(h.id);
          b.innerHTML = `<img src="${h.img}" alt="${h.name}" class="w-12 h-12 rounded object-cover bg-black/40" onerror="this.style.opacity=0.2">
            <div class="min-w-0"><div class="text-sm text-white truncate">${h.name}</div>
            <div class="text-[10px] text-gray-400">${attrLabel(h.primaryAttr)}｜${h.faction}｜${h.passiveName}</div></div>`;
          box.appendChild(b);
        });
      });
      if (!total) {
        const empty = document.createElement('div');
        empty.className = 'col-span-full text-sm text-gray-500 py-6 text-center';
        empty.textContent = '沒有符合「' + q + '」的英雄';
        box.appendChild(empty);
      }
    }
    function selectHero(id){
      state[heroModalSide].heroId = id;
      state[heroModalSide]._skillHero = null;
      closeHeroModal();
      updateAll();
    }

    function openItemModal(side, slot){
      modalSide = side; modalSlot = slot;
      $('modal-target-label').textContent = (side==='attacker'?'左方':'右方') + ' 欄位 ' + (slot+1);
      const cur = state[side].slots[slot];
      if (cur) inspectItem(cur);
      else paintInspect(state.inspectId && ITEMS[state.inspectId] || null);
      $('item-modal').classList.remove('hidden');
      renderItemModal();
      setTimeout(() => { const el = $('item-search'); el && el.focus(); }, 0);
    }
    function closeItemModal(){ $('item-modal').classList.add('hidden'); }
    function filterModalItems(cat){
      itemModalCat = cat || 'all';
      renderItemModal();
    }
    function filterModalShop(shop){
      itemModalShop = shop || 'all';
      renderItemModal();
    }
    function fmtGold(n){
      n = +n||0;
      if (n>=1000 && n%1000===0) return (n/1000)+'k';
      if (n>=1000) return (n/1000).toFixed(1).replace(/\.0$/,'')+'k';
      return String(n);
    }
    function paintGoldSlider(){
      const a = $('item-gold-min'), b = $('item-gold-max');
      if (!a || !b) return;
      const cap = ITEM_GOLD_CAP;
      const lo = +a.value||0, hi = +b.value||0;
      const fill = $('item-gold-fill');
      if (fill) {
        fill.style.left = (lo/cap*100)+'%';
        fill.style.width = (Math.max(0, hi-lo)/cap*100)+'%';
      }
      const lab = $('item-gold-label');
      if (lab) lab.textContent = (lo<=0 && hi>=cap) ? '不限' : (fmtGold(lo)+' – '+fmtGold(hi));
    }
    function onGoldSlider(which){
      const a = $('item-gold-min'), b = $('item-gold-max');
      if (!a || !b) return;
      let lo = +a.value, hi = +b.value;
      if (lo > hi) {
        if (which==='min') { hi = lo; b.value = hi; }
        else { lo = hi; a.value = lo; }
      }
      paintGoldSlider();
      renderItemModal();
    }
    function setItemGoldRange(min, max){
      const cap = ITEM_GOLD_CAP;
      const a = $('item-gold-min'), b = $('item-gold-max');
      const lo = (min==='' || min==null) ? 0 : +min;
      const hi = (max==='' || max==null) ? cap : +max;
      if (a) a.value = Math.max(0, Math.min(cap, lo));
      if (b) b.value = Math.max(0, Math.min(cap, hi));
      paintGoldSlider();
      renderItemModal();
    }
    function itemsWithSlot(side, slot, itemId, hide){
      const hid = (state[side].hidden || [false,false,false,false,false,false]).slice();
      hid[slot] = !!hide;
      return state[side].slots.map((id, i) => {
        const use = (i===slot) ? itemId : id;
        return (use && !hid[i]) ? ITEMS[use] : null;
      });
    }
    function candidateSlotCp(it){
      if (!it) return null;
      const side = modalSide;
      const slot = modalSlot;
      const atk = state.focusSide || 'attacker';
      const def = otherSide(atk);
      let aOn, aOff, dOn, dOff;
      if (side===atk){
        aOn  = itemsWithSlot(atk, slot, it.id, false);
        aOff = itemsWithSlot(atk, slot, it.id, true);
        dOn = dOff = activeItems(def);
      } else {
        aOn = aOff = activeItems(atk);
        dOn  = itemsWithSlot(def, slot, it.id, false);
        dOff = itemsWithSlot(def, slot, it.id, true);
      }
      const dpsOn  = computeTotalDps(aOn,  dOn,  atk, def);
      const dpsOff = computeTotalDps(aOff, dOff, atk, def);
      const contrib = (side===atk) ? (dpsOn - dpsOff) : (dpsOff - dpsOn);
      const cp = it.price>0 ? contrib / (it.price / 1000) : null;
      return {dps: contrib, cp};
    }
    function setItemSort(sort){
      if (!['price','cp','dps'].includes(sort)) return;
      itemSort = sort;
      renderItemModal();
    }
    function toggleItemSortDirection(){
      itemSortDescending = !itemSortDescending;
      renderItemModal();
    }
    function setItemGroup(mode){
      itemGroupMode = (mode==='shop') ? 'shop' : 'cat';
      if (itemGroupMode==='shop') itemModalCat = 'all';
      else itemModalShop = 'all';
      renderItemModal();
    }
    function itemChipOn(on){
      return 'px-3 py-1 rounded text-xs font-medium ' + (on
        ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
        : 'bg-gray-800 text-gray-400 hover:text-white');
    }
    function paintItemFilterChips(){
      const box = $('item-filter-chips');
      if (!box) return;
      if (itemGroupMode==='shop') {
        const count = {};
        Object.values(ITEMS).forEach(it => {
          const s = it.shop || '其他';
          count[s] = (count[s]||0) + 1;
        });
        const shops = Object.keys(count).sort((a,b) => count[b]-count[a] || a.localeCompare(b,'zh-Hant'));
        const allOn = !itemModalShop || itemModalShop==='all';
        let html = '<button type="button" onclick="filterModalShop(\'all\')" class="'+itemChipOn(allOn)+'">全部店鋪</button>';
        shops.forEach(s => {
          html += '<button type="button" onclick=\'filterModalShop('+JSON.stringify(s)+')\' class="'+itemChipOn(itemModalShop===s)+'">'+s+'</button>';
        });
        box.innerHTML = html;
      } else {
        const cats = [['all','全部裝備'],['crit','一擊斬系'],['bash','狂怒擊系'],['weapon','其他武器'],['armor','防具／閃避']];
        box.innerHTML = cats.map(([id,label]) =>
          '<button type="button" onclick="filterModalItems(\''+id+'\')" class="'+itemChipOn((itemModalCat||'all')===id)+'">'+label+'</button>'
        ).join('');
      }
    }
    function renderItemModal(){
      paintItemFilterChips();
      paintGoldSlider();
      document.querySelectorAll('.item-group-btn').forEach(btn => {
        const on = btn.getAttribute('data-item-group') === itemGroupMode;
        btn.className = 'item-group-btn ' + itemChipOn(on);
      });
      const cat = itemModalCat || 'all';
      const shop = itemModalShop || 'all';
      const q = ($('item-search') && $('item-search').value || '').trim();
      const gminRaw = $('item-gold-min') && $('item-gold-min').value;
      const gmaxRaw = $('item-gold-max') && $('item-gold-max').value;
      const gmin = (gminRaw==='' || gminRaw==null) ? null : +gminRaw;
      const gmax = (gmaxRaw==='' || gmaxRaw==null) ? null : +gmaxRaw;
      const sort = itemSort;
      document.querySelectorAll('.item-sort-btn').forEach(button => {
        const selected = button.dataset.itemSort === sort;
        button.className = 'item-sort-btn ' + itemChipOn(selected);
        button.setAttribute('aria-pressed', selected);
      });
      const directionButton = $('item-sort-direction');
      directionButton.textContent = itemSortDescending ? '↓ 逆序' : '↑ 順序';
      directionButton.title = itemSortDescending ? '逆序：高→低；點擊切換為順序' : '順序：低→高；點擊切換為逆序';
      directionButton.setAttribute('aria-pressed', itemSortDescending);
      const box = $('modal-item-list');
      box.innerHTML = '';
      const asAtk = modalSide === (state.focusSide || 'attacker');
      const cpLabel = asAtk ? '輸出性價比' : '減傷性價比';
      const dpsLabel = asAtk ? 'DPS貢獻' : '減少來攻DPS';
      const matchQuery = (it) => {
        if (!textMatch(q, [it.name, it.shop, it.desc, it.cat, it.base, String(it.price||'')])) return false;
        const p = it.price||0;
        if (gmin!=null && isFinite(gmin) && p < gmin) return false;
        if (gmax!=null && isFinite(gmax) && p > gmax) return false;
        return true;
      };
      const inGroup = (it) => {
        if (itemGroupMode==='shop') return shop==='all' || (it.shop||'其他')===shop;
        return cat==='all' || it.cat===cat;
      };
      let list = Object.values(ITEMS).filter(it => inGroup(it) && matchQuery(it));
      let widened = false;
      if (q && !list.length && ((itemGroupMode==='shop' && shop!=='all') || (itemGroupMode!=='shop' && cat!=='all'))) {
        list = Object.values(ITEMS).filter(matchQuery);
        widened = list.length > 0;
      }
      const needMetrics = sort==='cp' || sort==='dps';
      const valueMap = {};
      if (needMetrics) {
        list.forEach(item => { valueMap[item.id] = candidateSlotCp(item); });
      }
      list.sort((first, second) => {
        const firstValue = sort==='price' ? (first.price||0) : valueMap[first.id]?.[sort];
        const secondValue = sort==='price' ? (second.price||0) : valueMap[second.id]?.[sort];
        const firstValid = Number.isFinite(firstValue);
        const secondValid = Number.isFinite(secondValue);
        if (!firstValid || !secondValid) return Number(secondValid) - Number(firstValid);
        return (firstValue - secondValue) * (itemSortDescending ? -1 : 1);
      });
      const addItemBtn = (it) => {
        const b = document.createElement('button');
        b.className = 'flex items-center gap-2 p-2 rounded-lg bg-[#1a1e27] border border-gray-800 hover:border-amber-400/50 text-left';
        b.onclick = () => selectItemForSlot(it.id);
        b.onmouseenter = () => paintInspect(it);
        b.onmouseleave = () => paintInspect(state.inspectId ? ITEMS[state.inspectId] : null);
        const values = needMetrics ? valueMap[it.id] : null;
        const cpHtml = !values ? '' : `<div class="text-[11px] font-mono-num ${asAtk?'text-amber-300':'text-sky-300'}">${dpsLabel} ${(values.dps>=0?'+':'')+values.dps.toFixed(1)}　${cpLabel} ${Number.isFinite(values.cp)?values.cp.toFixed(1):'—'}</div>`;
        b.dataset.itemId = it.id;
        b.innerHTML = `<img src="${it.img}" alt="${it.name}" class="w-12 h-12 rounded object-cover bg-black/40" onerror="this.style.opacity=0.2">
          <div class="min-w-0"><div class="text-sm text-white truncate">${it.name}${it.base?basePill(it.base):''}</div>
          <div class="text-[10px] text-amber-300/80">金 ${it.price||0}　${it.shop}</div>
          ${cpHtml}
          <div class="text-[11px] text-gray-400 line-clamp-2">${it.desc}</div></div>`;
        box.appendChild(b);
      };
      if (widened) {
        const note = document.createElement('div');
        note.className = 'col-span-full text-[11px] text-amber-200/90 bg-amber-950/30 border border-amber-500/25 rounded px-2 py-1.5';
        const scope = itemGroupMode==='shop' ? (shop||'') : ({all:'全部',crit:'一擊斬系',bash:'狂怒擊系',weapon:'其他武器',armor:'防具／閃避'}[cat]||cat);
        note.textContent = '「' + scope + '」沒有符合「' + q + '」的裝備，已擴大至全部';
        box.appendChild(note);
      }
      list.forEach(addItemBtn);
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'col-span-full text-sm text-gray-500 py-6 text-center';
        empty.textContent = q ? ('沒有符合「' + q + '」的裝備') : '此範圍／分類沒有裝備';
        box.appendChild(empty);
      }
    }
    const loadoutHist = {
      attacker: { stack: [], idx: -1 },
      defender: { stack: [], idx: -1 }
    };
    function snapLoadout(side){
      return JSON.stringify({
        slots: (state[side].slots||[]).slice(),
        hidden: (state[side].hidden||[false,false,false,false,false,false]).slice()
      });
    }
    function applySnap(side, json){
      const o = JSON.parse(json);
      state[side].slots = o.slots.slice();
      state[side].hidden = o.hidden.slice();
    }
    function pushLoadout(sides){
      (Array.isArray(sides)?sides:[sides]).forEach(side => {
        const h = loadoutHist[side];
        const cur = snapLoadout(side);
        if (h.idx>=0 && h.stack[h.idx]===cur) return;
        h.stack = h.stack.slice(0, h.idx+1);
        h.stack.push(cur);
        h.idx = h.stack.length-1;
        if (h.stack.length>40){ h.stack.shift(); h.idx--; }
      });
    }
    function commitLoadout(sides, fn){
      const list = Array.isArray(sides)?sides:[sides];
      list.forEach(s => { if (!loadoutHist[s].stack.length) pushLoadout(s); });
      fn();
      pushLoadout(list);
      updateAll();
    }
    function undoLoadout(side){
      const h = loadoutHist[side];
      if (h.idx<=0) return;
      h.idx--;
      applySnap(side, h.stack[h.idx]);
      updateAll();
    }
    function redoLoadout(side){
      const h = loadoutHist[side];
      if (h.idx>=h.stack.length-1) return;
      h.idx++;
      applySnap(side, h.stack[h.idx]);
      updateAll();
    }
    function syncUndoBtns(){
      ['attacker','defender'].forEach(side => {
        const h = loadoutHist[side];
        const u = $(side==='attacker'?'atk-undo':'def-undo');
        const r = $(side==='attacker'?'atk-redo':'def-redo');
        if (u) u.disabled = !(h.idx>0);
        if (r) r.disabled = !(h.idx>=0 && h.idx<h.stack.length-1);
      });
    }
    function selectItemForSlot(itemId){
      commitLoadout(modalSide, () => {
        state[modalSide].slots[modalSlot] = itemId;
        if (!state[modalSide].hidden) state[modalSide].hidden = [false,false,false,false,false,false];
        state[modalSide].hidden[modalSlot] = false;
      });
      inspectItem(itemId);
      closeItemModal();
    }
    function moveSlot(side, from, to){
      if (from===to || to<0 || to>5) return;
      commitLoadout(side, () => {
        if (!state[side].hidden) state[side].hidden = [false,false,false,false,false,false];
        [state[side].slots, state[side].hidden].forEach(a => a.splice(to, 0, a.splice(from, 1)[0]));
      });
    }
    function clearInventory(side){
      commitLoadout(side, () => {
        state[side].slots = [null,null,null,null,null,null];
        state[side].hidden = [false,false,false,false,false,false];
      });
    }
    function toggleHideSlot(side, i){
      commitLoadout(side, () => {
        if (!state[side].hidden) state[side].hidden = [false,false,false,false,false,false];
        state[side].hidden[i] = !state[side].hidden[i];
      });
    }
    function activeItems(side){
      const hid = state[side].hidden || [];
      return state[side].slots.map((id, i) => (id && !hid[i]) ? ITEMS[id] : null);
    }
    function setLevel(side, n){
      const el = $(side==='attacker'?'atk-lvl':'def-lvl');
      el.value = Math.max(1, Math.min(35, n));
      updateAll();
    }
    function applyAttackerPreset(){
      commitLoadout('attacker', () => {
        const os = Object.values(ITEMS).find(i => i.name.includes('長船'));
        const ko = Object.values(ITEMS).find(i => i.name.includes('虎徹'));
        state.attacker.slots = [os&&os.id, os&&os.id, ko&&ko.id, null, null, null];
        state.attacker.hidden = [false,false,false,false,false,false];
      });
    }
    function applyDefenderPreset(){
      commitLoadout('defender', () => {
        const armor = Object.values(ITEMS).filter(i => i.cat==='armor');
        state.defender.slots = armor.slice(0,6).map(i => i.id);
        while (state.defender.slots.length<6) state.defender.slots.push(null);
        state.defender.hidden = [false,false,false,false,false,false];
      });
    }
    const NAMED_SIX = ['shenxi','changchuan','taidao','qingling','zhengzong','changceng'];
    const DEFAULT_LOADOUT = ['baili','kangmo', ...NAMED_SIX.slice(2)];
    function applyNamedSixPreset(){
      commitLoadout(['attacker','defender'], () => {
        state.attacker.slots = NAMED_SIX.slice();
        state.defender.slots = NAMED_SIX.slice();
        state.attacker.hidden = [false,false,false,false,false,false];
        state.defender.hidden = [false,false,false,false,false,false];
      });
    }
    function slotGoldTotal(side){
      const hid = state[side].hidden || [];
      return state[side].slots.reduce((s,id,i) => s + ((id && !hid[i] && ITEMS[id] && ITEMS[id].price) || 0), 0);
    }

    function renderSlots(side, valueBySlot){
      const wrap = $(side==='attacker'?'attacker-slots':'defender-slots');
      wrap.innerHTML = '';
      if (!state[side].hidden) state[side].hidden = [false,false,false,false,false,false];
      state[side].slots.forEach((id, i) => {
        const it = id ? ITEMS[id] : null;
        const hidden = !!(state[side].hidden && state[side].hidden[i]);
        const card = document.createElement('div');
        card.className = 'wc3-slot slot-card' + (hidden ? ' is-hidden' : '');
        card.dataset.slot = i;
        const val = valueBySlot && valueBySlot[i];
        const asAtk = side === (state.focusSide || 'attacker');
        const fmtSigned = (v) => (v>=0?'+':'') + v.toFixed(1);
        let valueHtml = '';
        if (val && isFinite(val.dps)) {
          const tone = (val.dps>=0) ? (asAtk?'text-amber-300':'text-sky-300') : 'text-red-300';
          const dpsTitle = asAtk ? 'DPS貢獻 = 顯示DPS − 隱藏DPS' : '減少來攻DPS = 隱藏DPS − 顯示DPS';
          const cpTitle = asAtk
            ? '輸出性價比 = DPS貢獻 ÷ (金價/1000)，即每千金增加多少輸出DPS'
            : '減傷性價比 = 減少來攻DPS ÷ (金價/1000)，即每千金減少多少來攻DPS';
          valueHtml = `<span class="slot-value font-mono-num ${tone}" title="${dpsTitle}"><span>${asAtk?'DPS貢獻':'減少來攻DPS'}</span><b>${fmtSigned(val.dps)}</b></span>`
            + ((val.cp!=null && isFinite(val.cp))
              ? `<span class="slot-value font-mono-num ${tone}" title="${cpTitle}"><span>${asAtk?'輸出性價比':'減傷性價比'}</span><b>${val.cp.toFixed(1)}</b></span>`
              : '');
        }
        const itemLabel = escHtml('第 '+(i+1)+' 格'+(it?' '+it.name:''));
        card.innerHTML = `<button type="button" class="slot-main${hidden?' slot-muted':''}" aria-label="${itemLabel}，${it?'更換':'選擇'}裝備">
          ${it
            ? `<img src="${it.img}" alt="" class="object-cover" onerror="this.style.opacity=0.2">
               <span class="slot-info"><span class="slot-name">${escHtml(it.name)}${hidden?'（已隱藏）':''}${it.base?basePill(it.base):''}</span>
               <span class="slot-meta block">#${i+1} · 金 ${it.price||0}${it.blockAmt?(' · 格擋 '+(it.blockChance*100)+'%/'+it.blockAmt):''}</span>
               ${valueHtml}</span>`
            : `<span class="slot-placeholder bg-black/30 border border-dashed border-gray-700 flex items-center justify-center text-xl text-gray-500">＋</span>
               <span class="slot-info"><span class="slot-name block">空欄 #${i+1}</span><span class="slot-meta block">點擊選擇裝備</span></span>`}
          </button>
          ${it?`<div class="slot-actions">
            <button type="button" class="slot-action" aria-label="${hidden?'顯示':'隱藏'}${itemLabel}" aria-pressed="${hidden}" onclick="toggleHideSlot('${side}',${i})">${hidden?'顯示裝備':'隱藏裝備'}</button>
            <button type="button" class="slot-action slot-drag" title="按住拖動調整取得順序（鍵盤可用方向鍵）" aria-label="${itemLabel}，按住拖動調整取得順序">⠿ 拖動</button>
          </div>`:''}`;
        card.querySelector('.slot-main').onclick = () => {
          if (it) inspectItem(it.id);
          openItemModal(side, i);
        };
        const handle = card.querySelector('.slot-drag');
        if (handle) {
          handle.onpointerdown = (ev) => startSlotDrag(ev, side, i);
          handle.onkeydown = (ev) => {
            const dir = {ArrowUp:-1, ArrowLeft:-1, ArrowDown:1, ArrowRight:1}[ev.key];
            if (!dir) return;
            ev.preventDefault();
            const to = i + dir;
            if (to<0 || to>5) return;
            moveSlot(side, i, to);
            const next = wrap.querySelector('[data-slot="'+to+'"] .slot-drag');
            if (next) next.focus();
          };
        }
        wrap.appendChild(card);
      });
    }

    let slotDrag = null;
    function startSlotDrag(ev, side, from){
      if (ev.button > 0 || slotDrag) return;
      ev.preventDefault();
      const handle = ev.currentTarget;
      const card = handle.closest('.slot-card');
      const rect = card.getBoundingClientRect();
      const ghost = card.cloneNode(true);
      ghost.classList.add('slot-ghost');
      ghost.style.width = rect.width + 'px';
      document.body.appendChild(ghost);
      card.classList.add('is-dragging');
      document.body.classList.add('slot-dragging');
      slotDrag = {side, from, to: from, handle, card, ghost, dx: ev.clientX-rect.left, dy: ev.clientY-rect.top, x: ev.clientX, y: ev.clientY};
      handle.setPointerCapture(ev.pointerId);
      handle.onpointermove = (e) => { slotDrag.x = e.clientX; slotDrag.y = e.clientY; paintSlotDrag(); };
      handle.onpointerup = () => endSlotDrag(true);
      handle.onpointercancel = () => endSlotDrag(false);
      slotDrag.timer = setInterval(() => {
        const edgeTop = 140, edgeBottom = 70;
        let dy = 0;
        if (slotDrag.y < edgeTop) dy = -Math.ceil((edgeTop - slotDrag.y) / 8);
        else if (slotDrag.y > innerHeight - edgeBottom) dy = Math.ceil((slotDrag.y - innerHeight + edgeBottom) / 6);
        if (dy) { scrollBy(0, dy); paintSlotDrag(); }
      }, 16);
      paintSlotDrag();
    }
    function paintSlotDrag(){
      const d = slotDrag;
      if (!d) return;
      d.ghost.style.left = (d.x - d.dx) + 'px';
      d.ghost.style.top = (d.y - d.dy) + 'px';
      const wrap = $(d.side==='attacker'?'attacker-slots':'defender-slots');
      const hit = document.elementFromPoint(d.x, d.y);
      const target = hit && hit.closest('.slot-card');
      d.to = (target && wrap.contains(target)) ? +target.dataset.slot : d.from;
      wrap.querySelectorAll('.slot-card').forEach(c => c.classList.toggle('is-drop-target', +c.dataset.slot===d.to && d.to!==d.from));
    }
    function endSlotDrag(commit){
      const d = slotDrag;
      if (!d) return;
      slotDrag = null;
      clearInterval(d.timer);
      d.ghost.remove();
      d.card.classList.remove('is-dragging');
      document.body.classList.remove('slot-dragging');
      document.querySelectorAll('.slot-card.is-drop-target').forEach(c => c.classList.remove('is-drop-target'));
      d.handle.onpointermove = d.handle.onpointerup = d.handle.onpointercancel = null;
      if (commit && d.to!==d.from) moveSlot(d.side, d.from, d.to);
    }

    function heroStats(h, lvl, items, passiveLvl, extra, opponentBonuses){
      extra = extra || {str:0,agi:0,intel:0,armor:0,hp:0,ias:0,bonusDmg:0,asMult:1,eva:0,atkPct:0,neverMiss:false,notes:[],list:[]};
      const s = Number(h.baseStr) + Number(h.strPerLvl)*Math.max(0, (lvl||1)-1);
      const a = Number(h.baseAgi) + Number(h.agiPerLvl)*Math.max(0, (lvl||1)-1);
      const i = Number(h.baseInt) + Number(h.intPerLvl)*Math.max(0, (lvl||1)-1);
      let addS=extra.str, addA=extra.agi, addI=extra.intel, addDmg=0, addIas=extra.ias, addArmor=extra.armor, addHp=extra.hp, addMp=extra.mp||0, addHpR=extra.hpRegen||0, addMpR=extra.mpRegen||0, ls=0, eva=extra.eva||0, mres=h.baseMagicRes;
      let itemS=0, itemA=0, itemI=0;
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
      const ts=s+addS, ta=a+addA, ti=i+addI;
      const strWhite=s+(extra.str||0), agiWhite=a+(extra.agi||0), intWhite=i+(extra.intel||0);
      const strGreen=itemS, agiGreen=itemA, intGreen=itemI;
      const primary = h.primaryAttr==='str'?ts: h.primaryAttr==='agi'?ta:ti;
      const primGreen = h.primaryAttr==='str'?addS: h.primaryAttr==='agi'?addA:addI;
      const dice = (h.baseDmgMin+h.baseDmgMax)/2;
      const skillWhite = extra.bonusDmg||0;
      const white = dice + primary + skillWhite;
      const itemGreen = addDmg;
      const auraBase = dice + primary + skillWhite; // 命令光環：白字均（骰+全部主屬含裝+白字技），不含武器綠字
      const auraAdd = commandAura ? auraBase * commandAura : 0;
      const attackBase = dice + primary;
      const attackBaseAdd = attackBase * (extra.attackBasePct || 0);
      const green = itemGreen + auraAdd + attackBaseAdd;
      let avg = white + green;
      if (extra.atkPct) avg = (white) * (1 + extra.atkPct) + green;
      const targetIasReduction = (opponentBonuses && opponentBonuses.targetIasReduction) || 0;
      const totalIas = addIas + ta * agiIasRatio - targetIasReduction;
      const extraIas = targetIasReduction ? Math.max(-80, Math.min(400, totalIas)) : Math.min(400, totalIas);
      const bat0 = h.bat / (extra.asMult || 1);
      const speed = Math.min(5, 1 + extraIas/100);
      let cd = bat0 / speed;
      let aps = 1/cd;
      const ias = extraIas;
      const armor = h.baseArmor + ta*AGI_ARMOR + addArmor;
      const hp = h.baseHp + ts*STR_HP + addHp;
      const mp = (h.baseMp||0) + ti*INT_MP + addMp;
      const hpRegen = ts*STR_HPREGEN + addHpR;
      const mpRegen = ti*INT_MPREGEN + addMpR;
      if ((extra.ls||0) > ls) ls = extra.ls;
      mres += extra.magicRes||0;
      if (spellRed) mres = 1 - (1-mres)*(1-spellRed);
      return {str:ts,agi:ta,int:ti,strWhite,strGreen,agiWhite,agiGreen,intWhite,intGreen,heroStr:s,heroAgi:a,heroInt:i,skillStr:extra.str||0,skillAgi:extra.agi||0,skillInt:extra.intel||0,white,green,avg,ias,cd,aps,armor,hp,mp,hpRegen,mpRegen,eva,mres,ls,primary,dice,itemNotes,extra,primGreen,auraBase,auraAdd,commandAura,spellRed,spellRedSrc,skillWhite,itemGreen,attackBase,attackBaseAdd,targetIasReduction,addHp,addMp};
    }

    function armorRed(armor){
      return (0.06*armor)/(1+0.06*Math.abs(armor)) * (armor>=0?1:-1);
    }

    function acquireStream(h, items, pLvl, timing, applied){
      const hero = [];
      (applied||[]).forEach(({lvl, fx, src:name}) => {
        if (fx.critChance) hero.push({kind:'crit', name, chance: asRate(fxAt(fx.critChance, lvl)), mult: fxAt(fx.critMult, lvl)||2, trueDmg: fx.trueDmg ? fxAt(fx.trueDmg, lvl) : 0});
        if (fx.bashChance) hero.push({kind:'bash', name, chance: asRate(fxAt(fx.bashChance, lvl)), dmg: fxAt(fx.bashDmg, lvl)||0});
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
      });
      return timing==='late' ? its.concat(hero) : hero.concat(its);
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


    function escHtml(s){
      return String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    function basePill(base){
      if (!base) return '';
      return '<span class="base-pill" data-base="'+escHtml(base)+'">'+escHtml(base)+'</span>';
    }
    function toggleSkillOn(side, key, on){
      if (!state[side].skillOn) state[side].skillOn = {};
      state[side].skillOn[key] = !!on;
      updateAll();
    }
    function setSkillLvl(side, key, v){
      if (!state[side].skillLvl) state[side].skillLvl = {};
      state[side].skillLvl[key] = +v;
      updateAll();
    }
    function renderSkillPanel(side, h){
      const box = $(side==='attacker' ? 'atk-skill-panel' : 'def-skill-panel');
      if (!box) return;
      if (!h) { box.innerHTML = ''; return; }
      ensureSkillState(side, h);
      const sameHero = box.dataset.heroId === state[side].heroId;
      const expanded = new Set(sameHero ? Array.from(box.querySelectorAll('details[open]')).map(detail => detail.dataset.skillKey) : []);
      box.dataset.heroId = state[side].heroId;
      box.innerHTML = filledSkills(h).map(sk => {
        const calc = dpsFx(sk.fx);
        const on = !!(state[side].skillOn||{})[sk.key];
        const mx = skillMaxLvl(sk);
        const lv = (state[side].skillLvl||{})[sk.key] || 0;
        let opts = '';
        for (let i=0;i<=mx;i++) opts += '<option value="'+i+'"'+(i===lv?' selected':'')+'>Lv.'+i+'</option>';
        const tog = calc
          ? '<label class="flex items-center gap-2 text-xs '+(on?'text-emerald-300':'text-gray-400')+'"><input type="checkbox" '+(on?'checked':'')+' onchange="toggleSkillOn(\''+side+'\',\''+sk.key+'\',this.checked)" class="accent-emerald-500">計入</label>'
            + '<select aria-label="'+escHtml(sk.name)+'技能等級" onchange="setSkillLvl(\''+side+'\',\''+sk.key+'\',this.value)" class="bg-[#13161d] border border-gray-700 rounded px-2 py-1 text-xs font-mono-num text-amber-200">'+opts+'</select>'
          : '<span class="text-xs text-gray-500">不計入普攻</span>';
        const fxline = calc ? '<div class="text-xs text-emerald-400/80 mt-2 font-mono-num">'+escHtml(fmtSkillFx(sk.fx))+'</div>' : '';
        return '<div class="bg-[#191c24] border border-gray-800 rounded-lg p-3"><div class="skill-heading">'
          + '<span class="font-mono-num text-amber-300 text-sm font-bold">'+sk.key+'</span>'
          + '<div class="min-w-0 flex-1"><div class="text-sm text-white">'+escHtml(sk.name)+'</div><div class="text-xs text-gray-500">'+escHtml(sk.kind)+(sk.active?'／主動':'／被動')+(sk.base?'　基底 '+escHtml(sk.base):'')+'</div></div>'
          + '<div class="skill-controls">'+tog+'</div></div>'
          + '<details class="dps-fold mt-2" data-skill-key="'+sk.key+'"'+(expanded.has(sk.key)?' open':'')+'><summary>技能說明'+(calc?'與計算效果':'')+'</summary>'
          + '<div class="skill-description text-gray-400 mt-2">'+escHtml(sk.desc||'無技能說明')+'</div>'+fxline+'</details></div>';
      }).join('');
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
    function setOrbPick(i, side){
      side = side || 'attacker';
      state[side].orbPick = +i;
      updateAll();
    }
    function renderOrbSwitch(sources, active, lsCover, side){
      side = side || 'attacker';
      const box = $(side==='attacker' ? 'atk-orb-switch' : 'def-orb-switch');
      if (!box) return;
      if (lsCover) {
        box.classList.remove('hidden');
        box.innerHTML = '<span class="text-red-300">吸血／霜之哀傷蓋過法球（凍雲／昇龍無法發動）</span>';
        return;
      }
      if (sources.length<=1) { box.classList.add('hidden'); box.innerHTML=''; return; }
      box.classList.remove('hidden');
      box.innerHTML = '<span class="text-gray-500 mr-1">雙法球切換（不能同時發動）：</span>' + sources.map((s,i) => {
        const on = (state[side].orbPick|0)===i;
        return '<button type="button" onclick="setOrbPick('+i+',\''+side+'\')" class="px-2 py-0.5 rounded border '+(on?'bg-emerald-500/20 text-emerald-300 border-emerald-400/50':'bg-gray-800 text-gray-400 border-gray-700')+'">'+s.name+'</button>';
      }).join('');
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
      const crits = stream.filter(x => x.kind==='crit');
      const cex = expectedCritMult(crits);
      const bashE = expectedBash(stream).e;
      const trueE = crits.reduce((s,c)=> s + (c.trueDmg||0)*(c.chance||0), 0);
      const onHitE = (aBon.list||[]).reduce((s,a)=>{
        if (!a.fx.onHitDmg) return s;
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
      let cloneMul = 1;
      (aBon.list||[]).forEach(a => {
        if (!a.fx.cloneAtk) return;
        const n = fxAt(a.fx.cloneN || [1], a.lvl) || 1;
        cloneMul += n * fxAt(a.fx.cloneAtk, a.lvl);
      });
      return physAfter * ast.aps * cloneMul + magicAfter * ast.aps;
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

    function fillHeroPanel(prefix, h, st, items, extra){
      extra = extra || {notes:[]};
      const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
      if (!st) return;
      set(prefix+'-base-dmg', (st.white||0).toFixed(0));
      set(prefix+'-bonus-dmg', '+' + (st.green||0).toFixed(0));
      set(prefix+'-avg-dmg', (st.avg||0).toFixed(1));
      set(prefix+'-cooldown', (st.cd||0).toFixed(2));
      set(prefix+'-ias', (st.ias||0).toFixed(1));
      set(prefix+'-aps', (st.aps||0).toFixed(2));
      const skPlus = (v) => { const n=+v||0; return n ? ((n>=0?'+':'')+n.toFixed(1)) : ''; };
      set(prefix+'-str', (st.heroStr!=null?st.heroStr:(st.strWhite||0)-(st.skillStr||0)).toFixed(1));
      set(prefix+'-str-skill', skPlus(st.skillStr));
      set(prefix+'-str-green', '+' + (st.strGreen||0).toFixed(1));
      set(prefix+'-agi', (st.heroAgi!=null?st.heroAgi:(st.agiWhite||0)-(st.skillAgi||0)).toFixed(1));
      set(prefix+'-agi-skill', skPlus(st.skillAgi));
      set(prefix+'-agi-green', '+' + (st.agiGreen||0).toFixed(1));
      set(prefix+'-int', (st.heroInt!=null?st.heroInt:(st.intWhite||0)-(st.skillInt||0)).toFixed(1));
      set(prefix+'-int-skill', skPlus(st.skillInt));
      set(prefix+'-int-green', '+' + (st.intGreen||0).toFixed(1));
      set(prefix+'-bat', h ? (h.bat.toFixed(2)+'s') : '—');
      set(prefix+'-total-hp', (st.hp||0).toFixed(0));
      set(prefix+'-total-mp', (st.mp||0).toFixed(0));
      set(prefix+'-hpregen', (st.hpRegen||0).toFixed(2));
      set(prefix+'-mpregen', (st.mpRegen||0).toFixed(2));
      set(prefix+'-total-armor', (st.armor||0).toFixed(1));
      const red = armorRed(st.armor||0);
      set(prefix+'-phys-red', (red*100).toFixed(1));
      set(prefix+'-evasion', ((st.eva||0)*100).toFixed(1));
      set(prefix+'-agi-armor', '+' + (((st.agi||0)*AGI_ARMOR).toFixed(1)));
      set(prefix+'-magic-res', ((st.mres||0)*100).toFixed(1));
      set(prefix+'-magic-mult', ((1-(st.mres||0))*100).toFixed(1));
      if (h) {
        const side = prefix==='atk' ? 'attacker' : 'defender';
        const stream = acquireStream(h, items||[], 0, state[side].timing||'early', extra.list||[]);
        const cex = expectedCritMult(stream.filter(x => x.kind==='crit'));
        set(prefix+'-crit-mult', cex.mult.toFixed(3));
        set(prefix+'-crit-chance', ((cex.chance||0)*100).toFixed(1));
      }
      const formulaEl = $(prefix+'-panel-formula');
      if (!formulaEl) return;
      if (!h) {
        formulaEl.textContent = '木樁：護甲 / 生命 / 魔抗由右側欄位直接指定，無三圍成長。';
        return;
      }
      const baseStr = h.baseStr + h.strPerLvl*( (prefix==='atk'?state.attacker.lvl:state.defender.lvl) -1);
      const baseAgi = h.baseAgi + h.agiPerLvl*( (prefix==='atk'?state.attacker.lvl:state.defender.lvl) -1);
      const baseInt = h.baseInt + h.intPerLvl*( (prefix==='atk'?state.attacker.lvl:state.defender.lvl) -1);
      const itHp = (items||[]).filter(Boolean).filter(i=>i.hp).map(i=>i.name+'+'+i.hp);
      const itMp = (items||[]).filter(Boolean).filter(i=>i.mp).map(i=>i.name+'+'+i.mp);
      const itHr = (items||[]).filter(Boolean).filter(i=>i.hpRegen).map(i=>i.name+'+'+i.hpRegen);
      const itMr = (items||[]).filter(Boolean).filter(i=>i.mpRegen).map(i=>i.mpRegen);
      const pN = attrLabel(h.primaryAttr);
      formulaEl.textContent =
        '生命 '+ (st.hp||0).toFixed(0)+' = 基礎HP '+h.baseHp+' + 力量'+(st.str||0).toFixed(1)+'×25＝'+((st.str||0)*STR_HP).toFixed(0)+' + 裝備['+(itHp.join('、')||'無')+']\n'+
        '法力 '+ (st.mp||0).toFixed(0)+' = 智力'+(st.int||0).toFixed(1)+'×15＝'+((st.int||0)*INT_MP).toFixed(0)+' + 裝備['+(itMp.join('、')||'無')+']\n'+
        '回血 '+ (st.hpRegen||0).toFixed(2)+'/秒 = 力量'+(st.str||0).toFixed(1)+'×0.05'+(itHr.length?(' + 裝備 '+itHr.join('、')):'')+'\n'+
        '回魔 '+ (st.mpRegen||0).toFixed(2)+'/秒 = 智力'+(st.int||0).toFixed(1)+'×0.05'+(itMr.length?(' + 裝備 '+itMr.join('、')):'')+'\n'+
        '護甲 A = 基礎 '+ (h.baseArmor||0).toFixed(1)+' + 敏捷'+(st.agi||0).toFixed(1)+'×0.3＝'+(((st.agi||0)*AGI_ARMOR).toFixed(1))+' + 裝備/技能 → '+ (st.armor||0).toFixed(1)+'（減傷 '+(red*100).toFixed(1)+'%）\n'+
        '均攻 '+(st.avg||0).toFixed(1)+' = 白字骰均 '+(st.dice||0).toFixed(0)+' + '+pN+'型每點+1 '+(st.primary||0).toFixed(1)+' + 技能加攻 '+(st.skillWhite||0).toFixed(1)+' + 綠字 '+(st.green||0).toFixed(1)+'\n'+
        (st.attackBaseAdd ? ('三段加攻 '+st.attackBaseAdd.toFixed(1)+' =（基礎攻擊 '+st.dice.toFixed(1)+' + 全部主屬 '+st.primary.toFixed(1)+'）× '+((extra.attackBasePct||0)*100).toFixed(0)+'%，不含武器直接加攻，已納入綠字\n') : '')+
        (st.targetIasReduction ? ('目標技能降攻速 −'+st.targetIasReduction.toFixed(0)+'%，已從總 IAS 扣除後套用攻速上限\n') : '')+
        '三圍 力 白'+(st.strWhite||0).toFixed(1)+'（英雄'+baseStr.toFixed(1)+' +技能'+((st.strWhite||0)-baseStr).toFixed(1)+'）＋綠'+(st.strGreen||0).toFixed(1)+'（裝備）＝'+(st.str||0).toFixed(1)+
        '　敏 白'+(st.agiWhite||0).toFixed(1)+'＋綠'+(st.agiGreen||0).toFixed(1)+'＝'+(st.agi||0).toFixed(1)+
        '　智 白'+(st.intWhite||0).toFixed(1)+'＋綠'+(st.intGreen||0).toFixed(1)+'＝'+(st.int||0).toFixed(1);
    }

    function updateAll(){
      if (!state.attacker.heroId) return;
      state.attacker.lvl = +$('atk-lvl').value;
      state.attacker.timing = $('atk-passive-timing').value;
      state.defender.lvl = +$('def-lvl').value;
      if ($('def-passive-timing')) state.defender.timing = $('def-passive-timing').value;
      $('atk-lvl-val').textContent = state.attacker.lvl;
      $('def-lvl-val').textContent = state.defender.lvl;

      const ah = HEROES[state.attacker.heroId];
      const dh = state.defender.heroId==='dummy' ? null : HEROES[state.defender.heroId];
      const aItems = activeItems('attacker');
      const dItems = activeItems('defender');

      $('atk-hero-img').src = ah.img || '';
      $('atk-hero-name').textContent = ah.name;
      $('atk-hero-sub').textContent = ah.faction + '｜' + attrLabel(ah.primaryAttr);
      ensureSkillState('attacker', ah);
      renderSkillPanel('attacker', ah);

      const dummyOn = state.defender.heroId==='dummy';
      if (dummyOn) state.focusSide = 'attacker';
      $('def-dummy-box').classList.toggle('hidden', !dummyOn);
      $('def-hero-passive-box').classList.toggle('hidden', dummyOn);
      $('def-lvl-container').classList.toggle('hidden', dummyOn);
      if (dh){
        $('def-hero-img').src = dh.img || '';
        $('def-hero-name').textContent = dh.name;
        $('def-hero-sub').textContent = dh.faction + '｜' + attrLabel(dh.primaryAttr);
        ensureSkillState('defender', dh);
        renderSkillPanel('defender', dh);
      } else {
        $('def-hero-img').src = '';
        $('def-hero-name').textContent = '測試木樁';
        $('def-hero-sub').textContent = '自訂護甲／生命／魔抗';
        renderSkillPanel('defender', null);
      }

      const aBon = collectHeroBonuses(ah, 'attacker');
      const dBon = dh ? collectHeroBonuses(dh, 'defender') : null;
      const ast = heroStats(ah, state.attacker.lvl, aItems, 0, aBon, dBon);
      const dst = dh ? heroStats(dh, state.defender.lvl, dItems, 0, dBon, aBon) : dummyStats();

      fillHeroPanel('atk', ah, ast, aItems, aBon);
      fillHeroPanel('def', dh, dst, dItems, dBon||{});

      const fa = $('focus-attacker'), fd = $('focus-defender');
      if (fa) fa.className = 'focus-chip rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-left' + (state.focusSide!=='defender'?' focus-chip-on':'');
      if (fd) fd.className = 'focus-chip rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-left' + (state.focusSide==='defender'?' focus-chip-on':'');
      if ($('focus-atk-img')) $('focus-atk-img').src = ah.img||'';
      if ($('focus-atk-name')) $('focus-atk-name').textContent = ah.name;
      if ($('focus-def-img')) $('focus-def-img').src = dh ? (dh.img||'') : '';
      if ($('focus-def-name')) $('focus-def-name').textContent = dh ? dh.name : '木樁';
      const viewingDef = state.focusSide==='defender' && dh;
      const atkName = viewingDef ? dh.name : ah.name;
      const defName = viewingDef ? ah.name : (dh ? dh.name : '木樁');
      if ($('focus-caption')) $('focus-caption').textContent = atkName + ' 攻擊 ' + defName + '（點頭像切換攻擊方向）';
      if (fa) fa.setAttribute('aria-pressed', !viewingDef);
      if (fd) { fd.disabled = dummyOn; fd.setAttribute('aria-pressed', !!viewingDef); }
      if ($('summary-direction')) $('summary-direction').textContent = atkName + ' → ' + defName;
      if ($('summary-switch')) $('summary-switch').disabled = dummyOn;
      ['attacker','defender'].forEach(side => {
        const help = $(side==='attacker'?'atk-cp-help':'def-cp-help');
        if (!help) return;
        help.textContent = side===state.focusSide
          ? 'DPS貢獻 = 顯示DPS − 隱藏DPS；輸出性價比 = DPS貢獻 ÷ (金價/1000)，即每千金增加的輸出'
          : '減少來攻DPS = 隱藏DPS − 顯示DPS；減傷性價比 = 減少來攻DPS ÷ (金價/1000)，即每千金減少的來攻傷害';
      });

      let C_ah=ah, C_items=aItems, C_bon=aBon, C_ast=ast, C_dst=dst, C_dItems=dItems, C_dBon=dBon, C_timing=state.attacker.timing, C_side='attacker';
      if (viewingDef) {
        C_ah=dh; C_items=dItems; C_bon=dBon; C_ast=dst; C_dst=ast; C_dItems=aItems; C_dBon=aBon; C_timing=state.defender.timing||'early'; C_side='defender';
      }

      const stream = acquireStream(C_ah, C_items, 0, C_timing, C_bon.list);
      const crits = stream.filter(x => x.kind==='crit');
      const cex = expectedCritMult(crits);
      const bashPack = expectedBash(stream);
      const bashes = bashPack.list;
      const bashE = bashPack.e;
      const trueE = crits.reduce((s,c)=> s + (c.trueDmg||0)*(c.chance||0), 0);
      const onHitE = (C_bon.list||[]).reduce((s,a)=>{
        if (!a.fx.onHitDmg) return s;
        const ch = asRate(fxAt(a.fx.onHitChance||[1], a.lvl));
        return s + ch * fxAt(a.fx.onHitDmg, a.lvl);
      }, 0);
      const physRed = armorRed(C_dst.armor);
      const hit = C_bon.neverMiss ? 1 : (1 - Math.max(0, Math.min(0.95, C_dst.eva||0)));
      const lsMax = C_ast.ls || 0;
      const orbSources = collectOrbSources(C_items, C_bon.list);
      const lsCoverOrb = lsMax > 0;
      let orb = lsCoverOrb ? null : pickOrb(orbSources, C_side);
      const orbChance = orb ? orb.chance : 0;
      const orbDmg = orb ? orb.dmg : 0;
      const orbActual = orbChance * (1-(cex.chance||0)); // 一擊斬永遠蓋法球，順序無差
      const orbMagic = orbDmg * orbChance;
      const magicPerHit = orbDmg * orbActual;
      const cleavePack = expectedCleave(collectCleaves(C_items, C_bon.list));
      const cleaves = cleavePack.list;
      const cleaveE = cleavePack.e;
      const ls = C_ast.ls || 0;
      const physicalHitPack = collectPhysicalHits(C_ast.avg, C_bon.list);
      const baseHit = C_ast.avg * cex.mult + bashE + trueE + onHitE;
      const rawHit = baseHit + physicalHitPack.e;
      const blockedHit = blockPhysicalHit(baseHit, C_dItems, C_dBon, physicalHitPack.list);
      const physAfter = blockedHit.dmg * (1-physRed) * hit;
      const magicAfter = (magicPerHit + cleaveE) * (1-(C_dst.mres||0)) * hit;
      let cloneMul = 1;
      (C_bon.list||[]).forEach(a => {
        if (!a.fx.cloneAtk) return;
        const n = fxAt(a.fx.cloneN || [1], a.lvl) || 1;
        cloneMul += n * fxAt(a.fx.cloneAtk, a.lvl);
      });
      const dpsP = physAfter * C_ast.aps * cloneMul;
      const dpsM = magicAfter * C_ast.aps;
      const dps = dpsP + dpsM;
      const atkCp = slotCpList('attacker', dItems);
      const defCp = slotCpList('defender', aItems);
      renderSlots('attacker', atkCp);
      renderSlots('defender', defCp);
      if ($('atk-gold-total')) $('atk-gold-total').textContent = '總金 ' + slotGoldTotal('attacker');
      if ($('def-gold-total')) $('def-gold-total').textContent = '總金 ' + slotGoldTotal('defender');
      if (typeof syncUndoBtns==='function') syncUndoBtns();
      const hps = physAfter * ls * C_ast.aps;
      const ttk = C_dst.hp>0 ? C_dst.hp/Math.max(dps, 0.01) : 0;

      $(C_side==='attacker'?'atk-orb-status':'def-orb-status').textContent = orb ? ('法球：'+orb.name+' 面板 '+(orbChance*100).toFixed(1)+'% 實際 '+(orbActual*100).toFixed(1)+'%×'+orbDmg) : (lsCoverOrb?'法球被吸血蓋過':'法球狀態：無');
      renderOrbSwitch(orbSources, orb, lsCoverOrb, C_side);

      $('res-total-dps').textContent = dps.toFixed(1);
      $('res-phys-dps').textContent = dpsP.toFixed(1);
      $('res-magic-dps').textContent = dpsM.toFixed(1);
      if ($('res-orb-rate')) {
        if (lsCoverOrb) $('res-orb-rate').textContent = '法球實際發動率：0%（吸血蓋過）';
        else if (!orb) $('res-orb-rate').textContent = '法球實際發動率：—（無法球）';
        else $('res-orb-rate').textContent = orb.name+' 實際發動 '+(orbActual*100).toFixed(1)+'% ＝ (1−爆擊'+(cex.chance*100).toFixed(1)+'%) × 面板'+(orbChance*100).toFixed(1)+'%  ×'+orbDmg;
      }
      $('res-lifesteal-hps').textContent = hps.toFixed(1);
      $('res-ttk').textContent = '預計擊殺目標時間: ' + ttk.toFixed(2) + ' 秒';
      const summaryValues = {total:dps.toFixed(1), physical:dpsP.toFixed(1), magic:dpsM.toFixed(1), hps:hps.toFixed(1), ttk:ttk.toFixed(2)};
      Object.entries(summaryValues).forEach(([key, value]) => {
        if ($('summary-'+key)) $('summary-'+key).textContent = value;
      });
      if ($('dps-pipeline')) $('dps-pipeline').textContent =
        'DPS 怎麼從攻擊力、攻速、爆擊算出來\n'+
        '① 均攻 '+C_ast.avg.toFixed(1)+'（白字+主屬+綠字）\n'+
        '② 期望單下（減甲前）= 均攻 × 爆擊期望倍率 '+cex.mult.toFixed(3)+' + 狂怒 '+bashE.toFixed(1)+' + 真實/附加 '+ (trueE+onHitE).toFixed(1)+' + 獨立物理附加 '+physicalHitPack.e.toFixed(1)+' = '+rawHit.toFixed(1)+'\n'+
        (physicalHitPack.list.length ? ('　獨立物理附加各自接受格擋，不乘暴擊、不受法球或吸血覆蓋；格擋後期望 '+blockedHit.physicalHitAfter.toFixed(1)+'\n') : '')+
        '③ 單下實傷 = 格擋後 '+blockedHit.dmg.toFixed(1)+' × 命中 × (1−減傷) = 物理 '+physAfter.toFixed(1)+'；粉碎波期望 '+cleaveE.toFixed(1)+' ×(1−魔抗)×命中 已計入魔法 '+magicAfter.toFixed(1)+'\n'+
        '④ 攻速：IAS '+C_ast.ias.toFixed(1)+'% → 間隔 '+C_ast.cd.toFixed(2)+'s → APS '+C_ast.aps.toFixed(2)+' = 1/間隔\n'+
        '⑤ 物理 DPS = 單下實傷 × APS'+(cloneMul>1?(' × 分身 '+cloneMul.toFixed(2)):'')+' = '+dpsP.toFixed(1)+'\n'+
        '⑥ 總 DPS = 物理 '+dpsP.toFixed(1)+' + 魔法 '+dpsM.toFixed(1)+' = '+dps.toFixed(1)+'　TTK = HP '+C_dst.hp.toFixed(0)+' ÷ DPS = '+ttk.toFixed(2)+'s';
      if ($('res-total-num')) $('res-total-num').textContent = (physAfter + magicAfter).toFixed(1) + ' 單下實傷';
      if ($('res-total-den')) $('res-total-den').textContent = C_ast.cd.toFixed(2) + 's 間隔';
      if ($('res-phys-num')) $('res-phys-num').textContent = physAfter.toFixed(1) + ' 物理單下';
      if ($('res-phys-den')) $('res-phys-den').textContent = C_ast.cd.toFixed(2) + 's 間隔';
      if ($('res-magic-num')) $('res-magic-num').textContent = magicAfter.toFixed(1) + ' 法球+粉碎波';
      if ($('res-magic-den')) $('res-magic-den').textContent = C_ast.cd.toFixed(2) + 's 間隔';

      const tb = $('crit-breakdown-body');
      tb.innerHTML = '';
      cex.rows.concat(bashes.map(b => ({name:b.name, chance:b.chance, mult:null, dmg:b.dmg, effective:b.effective}))).concat(cleaves.map(c => ({name:'粉碎波 '+c.name, chance:c.chance, mult:null, dmg:c.dmg, effective:c.chance, cleave:true}))).concat((orb && !lsCoverOrb) ? [{name:'法球 '+orb.name, chance:orbChance, mult:null, dmg:orbDmg, effective:orbActual, cleave:true}] : []).concat(blockedHit.physicalHits.map(effect => ({...effect, name:'獨立物理 '+effect.name, effective:effect.chance, physical:true}))).forEach(r => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td class="py-1.5 px-3 text-gray-200">${r.name}</td>
          <td class="py-1.5 px-3">${(r.chance*100).toFixed(1)}%</td>
          <td class="py-1.5 px-3">${r.mult? (r.mult+' 倍') : ('+'+r.dmg)}</td>
          <td class="py-1.5 px-3 text-right">${((r.effective||0)*100).toFixed(1)}%</td>
          <td class="py-1.5 px-3 text-right">${r.mult? (C_ast.avg*(r.mult-1)*(r.effective||0)).toFixed(1) : ((r.physical?r.after:r.dmg)*(r.effective||0)*(r.physical?(1-physRed)*hit:r.cleave?(1-(C_dst.mres||0))*hit:1)).toFixed(1)}</td>`;
        tb.appendChild(tr);
      });
      if ($('crit-formula')) {
        const orderNote = C_timing==='late' ? '裝備先、技能後' : '技能先、裝備後';
        const streamNames = stream.map(ev => (ev.kind==='crit'?'一擊斬':'狂怒擊')+' '+ev.name).join(' → ') || '無';
        let lines = [];
        lines.push('每次普攻獨立骰兩次：一擊斬、狂怒擊。四種結果：');
        lines.push('　都沒中 → 普通傷害');
        lines.push('　只中一擊斬 → 倍率紅字（無暈）');
        lines.push('　只中狂怒擊 → 普攻＋附加＋暈眩');
        lines.push('　兩個都中 → 才看取得順序：一擊斬在前則兩者都算；一擊斬在後則狂怒擊被蓋掉（無附加）');
        lines.push('本局順序（'+orderNote+'）：'+streamNames);
        if (!crits.length) {
          lines.push('期望倍率 E = 1.000（無一擊斬）');
        } else {
          const terms = cex.rows.map((r,i) => {
            const later = crits.slice(i+1).map(c => '(1−'+(c.chance*100).toFixed(1)+'% '+c.name+')').join('×') || '1';
            return '　'+r.name+' 獨佔 '+(r.chance*100).toFixed(1)+'% × '+later+' = '+((r.effective||0)*100).toFixed(1)+'% → ×'+r.mult;
          });
          lines.push('一擊斬期望倍率 E = 未爆 '+((cex.none||0)*100).toFixed(1)+'%×1 + Σ獨佔×倍率 = '+cex.mult.toFixed(3)+'（多源同時用後者倍率）');
          lines.push('任一擊斬率 = '+(cex.chance*100).toFixed(1)+'%');
          lines = lines.concat(terms);
        }
        if (!bashes.length) {
          lines.push('狂怒擊期望附加 = 0');
        } else {
          bashes.forEach(b => {
            const later = (b.laterCrits||[]).map(c=>c.name+' '+(c.chance*100).toFixed(1)+'%').join('、') || '無（後面沒有一擊斬，不會被蓋）';
            const earlier = (b.earlierCrits||[]).map(c=>c.name).join('、') || '無';
            lines.push(b.name+' 單源 '+(b.chance*100).toFixed(1)+'% × (1−後續一擊斬聯集 '+((b.cover||0)*100).toFixed(1)+'%) = 有效 '+((b.effective||0)*100).toFixed(1)+'%　期望 +'+(b.dmg*(b.effective||0)).toFixed(1));
            lines.push('　與前面的一擊斬（'+earlier+'）同時 → 狂怒有效；與後面的一擊斬（'+later+'）同時 → 狂怒無傷害');
          });
        }
        {
          const critP = cex.chance||0;
          if (!orbSources.length) {
            lines.push('法球 = 無（凍雲／昇龍亂舞）');
          } else {
            lines.push('法球：一擊斬永遠蓋法球（優先度 一擊斬＞狂怒＞法球），先買凍雲或先買長船結果相同，重撿無效');
            lines.push('實際發動率 = (1 − 總爆擊率 '+ (critP*100).toFixed(1)+'%) × 面板率'+(lsCoverOrb?'；本局被吸血蓋過':''));
            orbSources.forEach(s => {
              const act = s.chance * (1-critP);
              const mark = orb && orb.name===s.name ? ' ←使用中' : '';
              lines.push('　'+s.name+' 面板 '+(s.chance*100).toFixed(1)+'% ×主目標 '+s.dmg+' → 實際 '+(act*100).toFixed(1)+'%  期望 '+(act*s.dmg).toFixed(1)+mark);
            });
            lines.push('例：面板16%的法球 + 25%長船 → (1−25%)×16% = 12%（爆擊那下法球一定被吃）');
            lines.push('雙物品法球不能同時發動，用數字鍵切換；敵方魔免則法球無傷害');
          }
        }
        if (!cleaves.length) {
          lines.push('粉碎波期望 = 0（無神息／赤炎／雷霆刃／血刃／炎龍）');
        } else {
          lines.push('粉碎波互不相沖，各源獨立骰，可同時中；吃魔抗、無視魔免、不被一擊斬壓掉');
          cleaves.forEach(c => {
            lines.push('　'+c.name+' '+(c.chance*100).toFixed(1)+'% × '+c.dmg+' = 期望 '+(c.chance*c.dmg).toFixed(1));
          });
          lines.push('粉碎波合計 '+cleaveE.toFixed(1)+' × (1−魔抗 '+(((C_dst.mres||0)*100).toFixed(1))+'%) × 命中 '+(hit*100).toFixed(1)+'%');
        }
        physicalHitPack.list.forEach(effect => {
          lines.push(effect.name+' 獨立物理附加：'+(effect.chance*100).toFixed(1)+'% × 當前總攻擊 '+C_ast.avg.toFixed(1)+' 的'+(effect.pct*100).toFixed(1)+'% = 減傷前期望 '+(effect.chance*effect.dmg).toFixed(1)+'；不乘暴擊、不受法球或吸血覆蓋，獨立吃格擋、護甲與命中');
        });
        $('crit-formula').textContent = lines.join('\n');
      }
      $('formula-log-1').textContent = '三圍與裝備數值以 11.2B 資料站為準；資料站未列白字骰時用 20–26。BAT 預設 1.80（相沖表）。';
      $('formula-log-2').textContent = '一擊斬與狂怒擊每下各骰一次。兩個都中時才看取得順序：一擊斬A→狂怒→一擊斬B，與A同時狂怒有效，與B同時狂怒被蓋。';
      $('formula-log-3').textContent = '粉碎波（神息／赤炎之怒／雷霆刃／血刃亂舞／炎龍）互不相沖，各骰各算，吃魔抗、無視魔免；三把神息可同時中。暴擊抑制法球但不壓粉碎波。';
      $('formula-log-4').textContent = '物理減傷 = 0.06A/(1+0.06|A|)；力 +25HP、+0.05回血；智 +15MP、+0.05回魔；敏 +0.3甲、+2%攻速；主屬每點 +1 攻擊。';

      const itemBits = C_items.filter(Boolean).map(it => it.name+' 金'+(it.price||0)+(it.base?(' 基底'+it.base):'')+' 攻+'+(it.dmg||0)+(it.ias?(' 攻速+'+it.ias+'%'):'')+(it.critChance?(' 一擊斬'):'')+(it.blockAmt?(' 格擋'):'')).join('；') || '無裝備';
      const critBits = crits.map(c => c.name+' '+((c.chance||0)*100).toFixed(0)+'%×'+c.mult).join('；') || '無一擊斬';
      const bashBits = bashes.map(b => b.name+' '+(b.chance*100).toFixed(0)+'% +'+b.dmg).join('；') || '無狂怒擊';
      const skillBits = (C_bon.notes||[]).map(n => n.src+' → '+n.stat+' +'+n.v).join('；') || '無額外技能加成';
      if ($('res-total-tip')) $('res-total-tip').textContent =
        '最終 DPS = 單下實傷 ÷ 攻擊間隔\n= ('+physAfter.toFixed(1)+' 物理 + '+magicAfter.toFixed(1)+' 法球) ÷ '+C_ast.cd.toFixed(2)+'s\n裝備：'+itemBits+'\n技能：'+skillBits;
      if ($('res-phys-tip')) $('res-phys-tip').textContent =
        '物理 DPS = 單下實傷 ÷ 間隔\n單下 = 均攻 '+C_ast.avg.toFixed(1)+' × 暴擊 '+cex.mult.toFixed(3)+' + 狂怒 '+bashE.toFixed(1)+' + 真實 '+trueE.toFixed(1)+' + 普攻附加 '+onHitE.toFixed(1)+' + 獨立物理 '+physicalHitPack.e.toFixed(1)+'（不乘暴擊，獨立格擋）\n格擋後 '+blockedHit.dmg.toFixed(1)+(blockedHit.notes.length?('（'+blockedHit.notes.join('；')+'）'):'')+'\n再 × 命中 '+(hit*100).toFixed(1)+'% × (1-護甲減傷 '+(physRed*100).toFixed(1)+'%)\n一擊斬：'+critBits+'\n狂怒擊：'+bashBits;
      if ($('res-magic-tip')) $('res-magic-tip').textContent =
        (orb||cleaves.length ? ((orb?(orb.name+' 金'+(orb.price||0)+' '+(orbChance*100).toFixed(0)+'%×'+orbDmg+'（暴擊抑制）\n'):'無法球\n')+'粉碎波：'+(cleaves.map(c=>c.name+' '+(c.chance*100).toFixed(0)+'%×'+c.dmg).join('；')||'無')+'\n單下魔法實傷 '+magicAfter.toFixed(1)+'（已×魔抗×命中，不相沖）') : '無法球／粉碎波。此欄不是裝備攻擊力。');
      if ($('res-ls-tip')) $('res-ls-tip').textContent =
        'HPS = 物理單下實傷 '+physAfter.toFixed(1)+' × 吸血 '+(ls*100).toFixed(0)+'% × APS '+C_ast.aps.toFixed(2)+'\n護甲減傷 '+(physRed*100).toFixed(1)+'% 已計入\n來源：'+(C_items.filter(Boolean).filter(i=>i.lifesteal).map(i=>i.name+' '+(i.lifesteal*100)+'%').join('；')||'無');

      const badges = $('status-badges');
      const warns = [];
      const critItems = C_items.filter(Boolean).filter(it => it.critChance>0);
      if (C_ah.passiveBaseType==='crit' && critItems.length) warns.push('英雄一擊斬 + 裝備一擊斬同時存在（高傷覆蓋）');
      if (C_ah.passiveBaseType==='bash' && C_items.some(it => it && it.bashChance)) warns.push('英雄狂怒擊與裝備狂怒擊並存');
      if (critItems.filter(it => it.name.includes('長船')).length>1) warns.push('多把長船：獨立判定');
      badges.innerHTML = (warns.length? warns : ['無相沖警告']).map(w =>
        `<span class="px-2 py-0.5 rounded border ${warns.length?'border-amber-500/40 text-amber-200 bg-amber-950/40':'border-emerald-700/40 text-emerald-300 bg-emerald-950/30'}">${w}</span>`
      ).join('');
      saveSetup();
    }

    function onHeroChange(){ updateAll(); }

    document.addEventListener('DOMContentLoaded', () => {
      if (!loadSetup()) {
        state.attacker.heroId = defaultHero('織田軍', '本多忠勝');
        state.defender.heroId = defaultHero('聯合軍', '真田幸村');
        state.attacker.slots = DEFAULT_LOADOUT.slice();
        state.defender.slots = DEFAULT_LOADOUT.slice();
        state.attacker.hidden = [false,false,false,false,false,false];
        state.defender.hidden = [false,false,false,false,false,false];
      }
      $('hero-search').addEventListener('input', renderHeroModal);
      if ($('item-search')) $('item-search').addEventListener('input', renderItemModal);
      pushLoadout(['attacker','defender']);
      updateAll();
    });

