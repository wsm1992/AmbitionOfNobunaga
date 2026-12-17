    let agiIasRatio = 2;
    let modalSide = 'attacker';
    let modalSlot = 0;
    let heroModalSide = 'attacker';
    let itemModalCat = 'all';
    let itemModalShop = 'all';
    let heroGroupMode = 'faction';
    let itemGroupMode = 'cat';
    let itemSort = 'price';
    let itemSortDescending = true;
    let itemMetric = 'dps';
    const itemMetricsBySide = {attacker:null, defender:null};
    const OBJECTIVES = {dps:'DPS貢獻', reduction:'減傷DPS', duel:'對攻獲勝'};
    const ITEM_METRICS = {
      dps: {label:'DPS', scale:1, unit:'', digits:1},
      reduction: {label:'減傷DPS', scale:1, unit:'', digits:1},
      duel: {label:'取勝效率', scale:1, unit:' 分', digits:2},
      avg: {label:'總攻擊力', key:'avg', scale:1, unit:'', digits:1},
      ias: {label:'攻速', key:'ias', scale:1, unit:' 百分點', digits:1},
      armor: {label:'總護甲', key:'armor', scale:1, unit:' 甲', digits:1},
      hp: {label:'生命', key:'hp', scale:1, unit:' 點', digits:1},
      mp: {label:'法力', key:'mp', scale:1, unit:' 點', digits:1},
      hpRegen: {label:'回血', key:'hpRegen', scale:1, unit:'／秒', digits:2},
      mpRegen: {label:'回魔', key:'mpRegen', scale:1, unit:'／秒', digits:2},
      eva: {label:'物理閃避（期望）', key:'eva', scale:100, unit:' 百分點', digits:1},
      mres: {label:'有效魔抗', key:'mres', scale:100, unit:' 百分點', digits:1}
    };
    const ITEM_GOLD_CAP = 15000;
    const state = {
      focusSide: 'attacker',
      attacker: { heroId: null, objective:'dps', lvl: 18, timing: 'early', skillOn: {}, skillLvl: {}, yellow: null, kaoshang: false, orbPick: 0, slots: [null,null,null,null,null,null], hidden: [false,false,false,false,false,false], locked: [false,false,false,false,false,false], smartOn: false, smartGold: 20000 },
      defender: { heroId: null, objective:'reduction', lvl: 18, timing: 'early', skillOn: {}, skillLvl: {}, yellow: null, kaoshang: false, orbPick: 0, slots: [null,null,null,null,null,null], hidden: [false,false,false,false,false,false], locked: [false,false,false,false,false,false], smartOn: false, smartGold: 20000 },
      inspectId: null
    };
    const SAVE_KEY = 'nobunaga-dps-11.2b-v1';

    function $(id){ return document.getElementById(id); }









    const loadoutHist = {
      attacker: { stack: [], idx: -1 },
      defender: { stack: [], idx: -1 }
    };
    const NAMED_SIX = ['shenxi','changchuan','taidao','qingling','zhengzong','changceng'];
    const DEFAULT_LOADOUT = ['baili','kangmo', ...NAMED_SIX.slice(2)];


    let slotDrag = null;
    function setFocusSide(side){
      state.focusSide = (side==='defender') ? 'defender' : 'attacker';
      updateAll();
    }
    function setObjective(side, objective){
      if (!['attacker','defender'].includes(side) || !Object.hasOwn(OBJECTIVES, objective) || state[side].objective===objective) return;
      stopSmartSearch();
      state[side].objective=objective;
      itemMetricsBySide[side]=objective;
      if (modalSide===side) {
        itemMetric=objective;
        if (!$('item-modal').classList.contains('hidden')) renderItemModal();
      }
      updateAll();
      if (state[side].smartOn) smartOptimize(side);
    }
    function formatDuelScore(score){
      return Number.isFinite(score) ? (score>0?'+':'')+score.toFixed(2)+' 分' : '—';
    }
    function formatDuel(duel){
      if (!duel) return '—（對攻需要雙方皆為英雄）';
      const score='取勝效率 '+formatDuelScore(duel.score)+' · ';
      if (duel.outcome==='win') return score+'勝利：'+duel.time.toFixed(2)+' 秒，自己剩 '+duel.hp.toFixed(1)+' HP';
      if (duel.outcome==='loss') return score+'落敗：對方剩 '+duel.opponentHp.toFixed(1)+' HP';
      return score+(duel.outcome==='draw' ? '同歸於盡' : '雙方打不死');
    }
    function dummyStats(){
      return {str:0,agi:0,int:0,strWhite:0,strGreen:0,agiWhite:0,agiGreen:0,intWhite:0,intGreen:0,white:0,green:0,avg:0,ias:0,cd:0,aps:0,armor:+$('dummy-armor').value, hp:+$('dummy-hp').value,
              mp:0,hpRegen:0,mpRegen:0,eva:0, mres:(+$('dummy-mres').value)/100, ls:0, primary:0, dice:0};
    }
    function snapSide(side){
      const s = state[side];
      return {
        heroId: s.heroId,
        objective:s.objective,
        lvl: s.lvl,
        timing: s.timing,
        skillOn: Object.assign({}, s.skillOn||{}),
        skillLvl: Object.assign({}, s.skillLvl||{}),
        yellow: s.yellow == null ? null : s.yellow|0,
        kaoshang: !!s.kaoshang,
        orbPick: s.orbPick|0,
        slots: (s.slots||[]).slice(0,6),
        hidden: (s.hidden||[]).slice(0,6),
        locked: (s.locked||[]).slice(0,6),
        smartOn: !!s.smartOn,
        smartGold: s.smartGold|0,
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
      s.objective = Object.hasOwn(OBJECTIVES, data.objective) ? data.objective : side==='attacker' ? 'dps' : 'reduction';
      s.lvl = Math.max(1, Math.min(35, +data.lvl || 18));
      s.timing = data.timing==='late' ? 'late' : 'early';
      s.orbPick = data.orbPick|0;
      s.slots = sanitizeSlots(data.slots);
      s.hidden = sanitizeHidden(data.hidden);
      s.locked = sanitizeHidden(data.locked);
      s.smartOn = !!data.smartOn;
      s.smartGold = Math.max(0, Math.min(60000, Math.round(Number.isFinite(+data.smartGold) && data.smartGold != null ? +data.smartGold : 20000)));
      s.skillOn = (data.skillOn && typeof data.skillOn==='object') ? Object.assign({}, data.skillOn) : {};
      s.skillLvl = (data.skillLvl && typeof data.skillLvl==='object') ? Object.assign({}, data.skillLvl) : {};
      s.yellow = (data.yellow == null) ? null : Math.max(0, Math.min(9, data.yellow|0));
      s.kaoshang = !!data.kaoshang;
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
              ${itemFxLine(it)}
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
    function initSkillState(side, h){
      const on = {}, lvl = {};
      filledSkills(h).forEach(sk => {
        const calc = dpsFx(sk.fx);
        on[sk.key] = !!(calc && !sk.active);
        lvl[sk.key] = isPointSkillKey(sk.key) ? skillPointCap(sk.key) : 1;
      });
      state[side].skillOn = on;
      state[side].skillLvl = lvl;
      state[side].yellow = null;
      state[side]._skillHero = h && h.id;
    }
    function ensureSkillState(side, h){
      if (!h) return;
      if (state[side]._skillHero !== h.id) initSkillState(side, h);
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
      if (heroRankingUi.open) requestHeroRanking();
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
    function probabilityText(value){
      const values = Array.isArray(value) ? value : [value];
      if (!values.length) return '';
      const raw = values.map(chance => String(Math.round(asRate(chance)*10000)/100) + '%').join('／');
      const expected = values.map(chance => (prdRate(chance)*100).toFixed(1) + '%').join('／');
      return raw + '（期望 ' + expected + '）';
    }
    function probabilityLink(rate, label){
      return '<a href="#prd-reference" class="prd-link underline decoration-dotted underline-offset-2 hover:text-amber-200" title="查看 PRD 期望率與四捨五入說明">' + (label || (rate*100).toFixed(1)+'%') + '</a>';
    }
    function probabilityHtml(text){
      return escHtml(text).replace(/（期望 (\d+(?:\.\d+)?%(?:／\d+(?:\.\d+)?%)*)）/g, (match, rates) => '（期望 '+rates.split('／').map(rate => probabilityLink(0, rate)).join('／')+'）');
    }
    function probabilityDetailsHtml(text){
      return probabilityHtml(text).replace(/(期望 |有效 |未爆 |未發動 |命中 |閃避 |聯集 |任一擊斬率 = )(\d+(?:\.\d+)?%)/g, (match, label, rate) => label+probabilityLink(0, rate));
    }
    function renderPrdReference(){
      const body = $('prd-reference-body');
      if (body) body.innerHTML = PRD_TABLE.map(row => '<tr><td class="py-1.5 px-3">'+row[0]+'%</td><td class="py-1.5 px-3">'+row[1].toFixed(5)+'</td><td class="py-1.5 px-3 text-emerald-300">'+row[2].toFixed(1)+'%</td><td class="py-1.5 px-3">'+row[3]+'</td></tr>').join('');
    }
    document.addEventListener('click', event => {
      const link = event.target.closest && event.target.closest('.prd-link');
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      closeItemModal();
      closeHeroModal();
      closeHeroSheet();
      const reference = $('prd-reference');
      if (!reference) return;
      if (location.hash !== '#prd-reference') history.pushState(null, '', '#prd-reference');
      reference.focus({preventScroll:true});
      reference.scrollIntoView({block:'start', behavior:'auto'});
    }, true);
    function fmtItemFx(it){
      if (!it) return '';
      const bits = [];
      const number = value => String(Math.round(value * 10000) / 10000);
      const signed = value => (value >= 0 ? '+' : '') + number(value);
      const percent = value => number(value * 100) + '%';
      [['dmg','攻擊'],['str','力量'],['agi','敏捷'],['intel','智慧'],['all','全能力'],['armor','護甲'],['hp','生命'],['mp','法力']].forEach(([key, label]) => {
        if (it[key]) bits.push(label + ' ' + signed(it[key]));
      });
      if (it.ias) bits.push('攻速 ' + signed(it.ias) + '%');
      if (it.hpRegen) bits.push('回血 ' + signed(it.hpRegen) + '/秒');
      if (it.mpRegen) bits.push('回魔 ' + signed(it.mpRegen) + '/秒');
      if (it.mpRegenPct) bits.push('回魔 +' + percent(it.mpRegenPct) + '（智慧與基礎回魔加成）');
      if (it.lifesteal) bits.push('吸血 ' + percent(it.lifesteal) + '（取最高）');
      if (it.evasion) bits.push('閃避 ' + probabilityText(it.evasion) + '（取最高）');
      if (it.magicRes) bits.push('魔抗 +' + percent(it.magicRes));
      if (it.spellRed) bits.push('法術減傷 ' + percent(it.spellRed) + '（與魔抗相乘）');
      if (it.commandAura) bits.push('命令光環：白字攻擊 +' + percent(it.commandAura) + '（不疊加）');
      if (it.critChance > 0) bits.push('一擊斬 ' + probabilityText(it.critChance) + ' × ' + number(it.critMult) + ' 倍');
      if (it.bashChance > 0) bits.push('狂怒擊 ' + probabilityText(it.bashChance) + ' +' + number(it.bashDmg || 0));
      if (it.blockAmt && it.blockChance) bits.push('格擋 ' + probabilityText(it.blockChance) + '，抵銷 ' + number(it.blockAmt) + ' 點物理傷害（同時發動取後者、不累加；護甲減傷前）');
      if (it.isOrb || it.orbDmg || it.orbMagic || it.orbAoe) {
        const damage = itemOrbDamage(it);
        const damageText = number(damage) + (it.orbAoe ? '（主目標）' : '');
        bits.push('法球 ' + probabilityText(it.orbChance == null ? 1 : it.orbChance) + ' × ' + damageText + ' 點魔法傷害（受法球選擇、吸血與暴擊影響）');
        if (it.orbAoe) bits.push('周圍範圍傷害不計入主目標 DPS');
      }
      if (it.cleaveDmg || it.cleaveChance) bits.push('粉碎波 ' + probabilityText(it.cleaveChance == null ? 1 : it.cleaveChance) + ' × ' + number(it.cleaveDmg || 0) + ' 點魔法傷害（' + (it.id==='shenxi' ? '僅近戰英雄，' : '') + '各源獨立）');
      if (it.poisonTruePerSec) bits.push('慢性毒 ' + number(it.poisonTruePerSec) + ' 點真傷/秒（同組只計最後來源）');
      return bits.join('；');
    }
    function itemFxLine(it, hidden){
      const fx = fmtItemFx(it);
      const tone = fx && !hidden ? 'text-emerald-400/80' : 'text-gray-500';
      const label = hidden ? '已隱藏，未計入：' : '計算用：';
      return '<span class="item-fx block text-[11px] ' + tone + ' mt-1 font-mono-num" title="顯示此裝備的計算資料；最終效果仍受取得順序、相沖與疊加規則影響。">' + label + probabilityHtml(fx || '尚無可計算效果') + '</span>';
    }
    function fmtSkillFx(fx){
      if (!fx) return '';
      const bits=[];
      const arr = (v)=> Array.isArray(v)? v.join('/') : String(v);
      if (fx.critChance) bits.push('一擊斬 '+probabilityText(fx.critChance)+' × '+arr(fx.critMult)+' 倍');
      if (fx.critBonusDmg) bits.push('一擊斬發動時固定附加 +'+arr(fx.critBonusDmg)+' 點物理傷害（不加白字、不乘倍率，護甲減傷前加入）');
      if (fx.bashChance) bits.push('狂怒擊 '+probabilityText(fx.bashChance)+' +'+arr(fx.bashDmg));
      if (fx.ias) {
        const i0 = Array.isArray(fx.ias) ? fx.ias[0] : fx.ias;
        bits.push('攻速 '+(i0<0?'':'＋')+arr(fx.ias)+'%');
      }
      if (fx.asMult) bits.push('攻速倍率 ×'+arr(fx.asMult));
      if (fx.iasCap) bits.push('攻速拉滿 500%');
      if (fx.batMul) bits.push('BAT ×'+arr(fx.batMul));
      if (fx.bonusDmg) bits.push('加攻 +'+arr(fx.bonusDmg));
      if (fx.atkPct) bits.push('攻擊力 +'+arr((Array.isArray(fx.atkPct)?fx.atkPct.map(x=>x*100):[fx.atkPct*100]))+'%');
      if (fx.attackBasePct) bits.push('基礎與主屬攻擊 +'+arr(Array.isArray(fx.attackBasePct)?fx.attackBasePct.map(value=>value*100):fx.attackBasePct*100)+'%（不含武器直接加攻）');
      if (fx.targetIasReduction) bits.push('目標攻速 −'+arr(fx.targetIasReduction)+'%（目前生效）');
      if (fx.targetArmorReduction) bits.push('目標護甲 −'+arr(fx.targetArmorReduction));
      if (fx.physicalHitPct) bits.push('獨立物理附加 '+probabilityText(fx.physicalHitChance==null?1:fx.physicalHitChance)+'機率 × 當前總攻擊'+arr(Array.isArray(fx.physicalHitPct)?fx.physicalHitPct.map(value=>value*100):fx.physicalHitPct*100)+'%（不乘暴擊）');
      if (fx.lifesteal) bits.push('吸血 '+arr((Array.isArray(fx.lifesteal)?fx.lifesteal.map(x=>x*100):[fx.lifesteal*100]))+'%');
      if (fx.str) bits.push('力量 +'+arr(fx.str));
      if (fx.agi) bits.push('敏捷 +'+arr(fx.agi));
      if (fx.intel) bits.push('智力 +'+arr(fx.intel));
      if (fx.hp) bits.push('生命 +'+arr(fx.hp));
      if (fx.armor) bits.push('護甲 +'+arr(fx.armor));
      if (fx.evasion) bits.push('閃避 '+probabilityText(fx.evasion));
      if (fx.blockAmt) {
        bits.push('格擋 '+probabilityText(fx.blockChance==null?1:fx.blockChance)+'，抵銷 '+arr(fx.blockAmt)+' 點物理傷害（同時發動取後者、不累加；護甲減傷前）');
      }
      if (fx.magicRes) bits.push('魔抗 '+arr((Array.isArray(fx.magicRes)?fx.magicRes.map(x=>x*100):[fx.magicRes*100]))+'%');
      if (fx.onHitDmg) bits.push('普攻附加 '+probabilityText(fx.onHitChance==null?1:fx.onHitChance)+' × '+arr(fx.onHitDmg)+(fx.onHitTrue?'（真實）':''));
      if (fx.trueHitDmg) bits.push('每擊真傷 '+probabilityText(fx.trueHitChance==null?1:fx.trueHitChance)+' × '+arr(fx.trueHitDmg));
      if (fx.cleaveDmg) bits.push('粉碎波 '+probabilityText(fx.cleaveChance==null?1:fx.cleaveChance)+' × '+arr(fx.cleaveDmg)+'（吃魔抗、不相沖）');
      if (fx.orbDmg) bits.push('法球 '+probabilityText(fx.orbChance==null?1:fx.orbChance)+' × '+arr(fx.orbDmg));
      if (fx.orbOverrides) bits.push('優先覆蓋 '+fx.orbOverrides.map(id=>ITEMS[id]?ITEMS[id].name:id).join('／')+'的法球觸發');
      if (fx.suppressesChronicPoison) bits.push('覆蓋被動毒傷害（慢性毒）');
      if (fx.becomesRanged) bits.push('變為遠攻，神息粉碎波不計傷害');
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
      const yp = yellowPoints(side);
      const spent = skillPointsSpent(side);
      const atLv = (b,g)=> (b + g*(lv-1)).toFixed(1);
      const sorted = filledSkills(h);
      let skillsHtml = sorted.map(s => {
          const fx = fmtSkillFx(s.fx);
          return '<div class="bg-[#1a1e27] border border-gray-800 rounded-lg p-2.5">'+
            '<div class="text-xs font-semibold text-amber-200">'+s.key+'　'+(s.name||'')+'　<span class="text-gray-500 font-normal">'+(s.kind||'')+(s.active?'／主動':'／被動')+'</span>'+skillPills(s)+'</div>'+
            (s.desc ? '<div class="text-[11px] text-gray-400 mt-1">'+s.desc+'</div>' : '')+
            (fx ? '<div class="text-[11px] text-emerald-300/90 mt-1 font-mono-num">計算用：'+probabilityHtml(fx)+'</div>' : '<div class="text-[11px] text-gray-500 mt-1">不計入普攻 DPS</div>')+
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
        '<p class="text-[10px] text-gray-500 mt-2">主屬每點 +1 攻擊；力量 +25 HP；敏捷 +0.3 護甲、+2% 攻速。黃點 '+yp+' = min(10, Lv'+lv+' − 技能點 '+spent+'），每點全能力 +2。</p>'+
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
      itemMetric=itemMetricsBySide[side] || state[side].objective;
      itemMetricsBySide[side]=itemMetric;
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
      const values=candidateSlotMetric(it, createItemMetricContext());
      return {dps:values.contribution, cp:values.cp, duel:values.duel};
    }
    function createItemMetricContext(){
      if (Object.hasOwn(OBJECTIVES, itemMetric)) {
        const side=modalSide;
        const snapshot=createObjectiveSnapshot(side);
        const opponent=activeItems(otherSide(side));
        const baseline=evaluateLoadoutObjective(snapshot, itemsWithSlot(side, modalSlot, null, true), opponent, itemMetric);
        return {side, slot:modalSlot, snapshot, opponent, baseline};
      }
      const side = modalSide;
      const hero = resolveHero(side);
      if (!hero) return null;
      const opponentSide = otherSide(side);
      const opponent = resolveHero(opponentSide);
      const bonuses = collectHeroBonuses(hero, side);
      const opponentBonuses = opponent ? collectHeroBonuses(opponent, opponentSide) : null;
      const level = state[side].lvl;
      const metric = ITEM_METRICS[itemMetric];
      const baseline = heroStats(hero, level, itemsWithSlot(side, modalSlot, null, true), 0, bonuses, opponentBonuses);
      return {side, slot:modalSlot, hero, level, bonuses, opponentBonuses, metric, baseline:baseline[metric.key]};
    }
    function candidateSlotMetric(it, context){
      if (!it) return null;
      if (Object.hasOwn(OBJECTIVES, itemMetric)) {
        if (!context) context=createItemMetricContext();
        const result=evaluateLoadoutObjective(context.snapshot, itemsWithSlot(context.side, context.slot, it.id, false), context.opponent, itemMetric);
        const contribution=Number.isFinite(result.score) && Number.isFinite(context.baseline.score) ? result.score-context.baseline.score : null;
        return {contribution, cp:Number.isFinite(contribution) && it.price>0 ? contribution/(it.price/1000) : null,
          duel:result.duel, reversal:result.duel?.outcome==='win' && context.baseline.duel?.outcome==='loss'};
      }
      if (!context) return {contribution:null, cp:null};
      const stats = heroStats(context.hero, context.level, itemsWithSlot(context.side, context.slot, it.id, false), 0, context.bonuses, context.opponentBonuses);
      const value = (stats[context.metric.key] - context.baseline) * context.metric.scale;
      const contribution = Number.isFinite(value) ? value : null;
      const cp = Number.isFinite(contribution) && it.price>0 ? contribution / (it.price / 1000) : null;
      return {contribution, cp};
    }
    function formatItemContribution(value, metric){
      if (!Number.isFinite(value)) return '—';
      const amount = Number(value.toFixed(metric.digits));
      return (amount>=0?'+':'') + amount.toFixed(metric.digits) + metric.unit;
    }
    function setItemMetric(metric){
      if (!Object.hasOwn(ITEM_METRICS, metric)) return;
      itemMetric = metric;
      itemMetricsBySide[modalSide]=metric;
      renderItemModal();
    }
    function setItemSort(sort){
      if (!['price','cp','contribution'].includes(sort)) return;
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
      const metric = ITEM_METRICS[itemMetric];
      const isDuel=itemMetric==='duel';
      const cpLabel = itemMetric==='dps' ? '輸出性價比' : itemMetric==='reduction' ? '減傷性價比' : metric.label+'性價比';
      const contributionLabel = itemMetric==='reduction' ? '減少來攻DPS' : metric.label+'貢獻';
      const contributionTitle = contributionLabel+'＝'+(itemMetric==='reduction' ? '空欄來攻 DPS − 裝備後來攻 DPS' : isDuel ? '裝備後取勝效率 − 空欄取勝效率（分）' : '裝備後數值 − 空欄數值');
      const cpTitle = cpLabel+'＝貢獻 ÷（價錢／1000）';
      $('item-metric').value = itemMetric;
      $('item-metric-hint').textContent = isDuel && (!resolveHero(modalSide) || !resolveHero(otherSide(modalSide)))
        ? '對攻需要雙方皆為英雄；木樁或未選英雄時對戰結果為 —，仍可按價錢排序。'
        : !Object.hasOwn(OBJECTIVES,itemMetric) && !resolveHero(modalSide)
          ? '請先選擇此側英雄，才能計算面板指標貢獻；價錢排序仍可使用。'
          : contributionTitle+'；'+cpTitle+'。'+(isDuel ? '取勝效率：勝利100÷（1＋擊殺秒數），落敗−100×對方剩血÷固定對方滿血，同歸0、僵局−100；勝利先、能贏時越快越好、落敗時對方剩血越少越好，同分勝利先比擊殺時間，再比自身剩血。貢獻是分數差，不是HP差、DPS或勝率；性價比是金額效率，不等於最快取勝。' : '')+(sort==='price' ? '價錢排序不受比較指標影響。' : '');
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
      const needMetrics = sort==='cp' || sort==='contribution' || isDuel;
      const valueMap = {};
      if (needMetrics) {
        const context = createItemMetricContext();
        list.forEach(item => { valueMap[item.id] = candidateSlotMetric(item, context); });
      }
      list.sort((first, second) => {
        const firstValue = sort==='price' ? (first.price||0) : valueMap[first.id]?.[sort];
        const secondValue = sort==='price' ? (second.price||0) : valueMap[second.id]?.[sort];
        const firstValid = Number.isFinite(firstValue);
        const secondValid = Number.isFinite(secondValue);
        if (!firstValid || !secondValid) return Number(secondValid) - Number(firstValid);
        const direction=itemSortDescending ? -1 : 1;
        if (isDuel && sort==='contribution') {
          const quality=EquipmentOptimizer.compareQuality({score:firstValue,duel:valueMap[first.id].duel},{score:secondValue,duel:valueMap[second.id].duel});
          return quality*direction || (first.price||0)-(second.price||0) || (first.id<second.id?-1:first.id>second.id?1:0);
        }
        return (firstValue - secondValue) * direction;
      });
      const addItemBtn = (it) => {
        const card = document.createElement('div');
        card.className = 'p-2 rounded-lg bg-[#1a1e27] border border-gray-800 hover:border-amber-400/50 text-left';
        card.onmouseenter = () => paintInspect(it);
        card.onmouseleave = () => paintInspect(state.inspectId ? ITEMS[state.inspectId] : null);
        const values = needMetrics ? valueMap[it.id] : null;
        const cpHtml = !values ? '' : `<div class="item-metric-values text-[11px] font-mono-num break-words ${values.contribution<0?'text-red-300':'text-amber-300'}">${isDuel ? '<span class="block">'+(values.reversal?'反勝 · ':'')+escHtml(formatDuel(values.duel))+'</span>' : ''}<span class="block" title="${escHtml(contributionTitle)}">${contributionLabel} ${formatItemContribution(values.contribution, metric)}</span><span class="block" title="${escHtml(cpTitle)}">${cpLabel} ${Number.isFinite(values.cp)?values.cp.toFixed(2):'—'}</span></div>`;
        card.dataset.itemId = it.id;
        card.innerHTML = `<button type="button" class="flex items-center gap-2 w-full text-left" aria-label="裝備 ${escHtml(it.name)}"><img src="${it.img}" alt="${it.name}" class="w-12 h-12 rounded object-cover bg-black/40" onerror="this.style.opacity=0.2">
          <span class="min-w-0"><span class="block text-sm text-white truncate">${it.name}${it.base?basePill(it.base):''}</span>
          <span class="block text-[10px] text-amber-300/80">金 ${it.price||0}　${it.shop}</span>
          ${cpHtml}
          <span class="text-[11px] text-gray-400 line-clamp-2">${it.desc}</span>
          </span></button>${itemFxLine(it)}`;
        card.querySelector('button').onclick = () => selectItemForSlot(it.id);
        box.appendChild(card);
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
    function snapLoadout(side){
      return JSON.stringify({
        slots: (state[side].slots||[]).slice(),
        hidden: (state[side].hidden||[false,false,false,false,false,false]).slice(),
        locked: ensureLocked(side).slice()
      });
    }
    function applySnap(side, json){
      const o = JSON.parse(json);
      state[side].slots = o.slots.slice();
      state[side].hidden = o.hidden.slice();
      if (o.locked) state[side].locked = o.locked.slice();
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
      stopSmartSearch();
      const list = Array.isArray(sides)?sides:[sides];
      list.forEach(s => { if (!loadoutHist[s].stack.length) pushLoadout(s); });
      fn();
      pushLoadout(list);
      updateAll();
    }
    function undoLoadout(side){
      stopSmartSearch();
      const h = loadoutHist[side];
      if (h.idx<=0) return;
      h.idx--;
      applySnap(side, h.stack[h.idx]);
      updateAll();
    }
    function redoLoadout(side){
      stopSmartSearch();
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
        ensureLocked(side);
        [state[side].slots, state[side].hidden, state[side].locked].forEach(a => a.splice(to, 0, a.splice(from, 1)[0]));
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
    function applyNamedSixPreset(){
      commitLoadout(['attacker','defender'], () => {
        state.attacker.slots = NAMED_SIX.slice();
        state.defender.slots = NAMED_SIX.slice();
        state.attacker.hidden = [false,false,false,false,false,false];
        state.defender.hidden = [false,false,false,false,false,false];
      });
    }

    const SMART_GOLD_MAX = 60000;
    let smartTimer = null;
    function ensureLocked(side){
      if (!state[side].locked || state[side].locked.length!==6) state[side].locked = [false,false,false,false,false,false];
      return state[side].locked;
    }
    function itemsFromIds(slots, hidden){
      const hid = hidden || [];
      return slots.map((id, i) => (id && !hid[i] && ITEMS[id]) ? ITEMS[id] : null);
    }
    function scoreLoadout(side, slots, hidden){
      const mine = itemsFromIds(slots, hidden);
      return evaluateLoadoutObjective(createObjectiveSnapshot(side), mine, activeItems(otherSide(side)), state[side].objective).score;
    }
    function syncSmartUi(side){
      const pre = side==='attacker' ? 'atk' : 'def';
      const objective=state[side].objective;
      document.querySelectorAll('[data-objective-side="'+side+'"]').forEach(button => {
        const selected=button.dataset.objective===objective;
        button.className='min-h-11 px-3 py-1.5 rounded text-xs border '+(selected ? 'bg-amber-500/25 border-amber-400/50 text-amber-200' : 'bg-gray-800 border-gray-700 text-gray-400');
        button.setAttribute('aria-pressed',String(selected));
      });
      if ($(pre+'-smart-label')) $(pre+'-smart-label').textContent='智能出裝（'+OBJECTIVES[objective]+'）';
      const on = $(pre+'-smart-on');
      const sl = $(pre+'-smart-gold');
      const lab = $(pre+'-smart-gold-val');
      const note = $(pre+'-smart-note');
      if (on) on.checked = !!state[side].smartOn;
      const g = Math.max(0, Math.min(SMART_GOLD_MAX, Math.round(state[side].smartGold||0)));
      state[side].smartGold = g;
      if (sl) sl.value = g;
      if (lab && document.activeElement!==lab) lab.value = g;
      const locked = ensureLocked(side);
      const openN = locked.filter(value => !value).length;
      const lockedGold = EquipmentOptimizer.equipmentCost(state[side].slots.map((id,index) => locked[index] ? id : null),ITEMS);
      const remaining = $(pre+'-smart-remaining');
      if (remaining) remaining.textContent = Math.max(0,g-lockedGold)+' 金';
      if (note) note.textContent = OBJECTIVES[objective]+'：固定對方目前裝備，僅搜尋此側。總預算 '+g+' 金，已鎖定 '+lockedGold+' 金（含隱藏裝備），未鎖 '+openN+' 欄可用 '+Math.max(0,g-lockedGold)+' 金。'+(lockedGold>g ? '鎖定裝備已超出預算 '+(lockedGold-g)+' 金；請提高預算或解除鎖定。' : '')+'完整搜尋不限制候選。'+(objective==='duel' ? '取勝效率為排序分數：胜利100÷（1＋擊殺秒數），落敗−100×對方剩血÷固定對方滿血，同歸0、僵局−100。能贏時越快越好，落敗時對方剩血越少越好；同分勝利先比擊殺時間，再比自己剩血，不是DPS或勝率。完整對攻搜尋可能較慢，可停止。' : '');
      const status=smartStatus[side];
      const progress=$(pre+'-smart-status');
      if (progress){
        const labels={waiting:'等待搜尋',quick:'快速搜尋：目前最佳，尚未證明最優',exact:'完整搜尋：目前最佳，尚未證明最優',optimal:'已證明最優',stopped:'已停止：尚未證明最優',error:'搜尋失敗'};
        progress.textContent=status ? (labels[status.phase]||'尚未搜尋')+' · '+((status.elapsed||0)/1000).toFixed(1)+' 秒 · '+(status.evaluations||0).toLocaleString()+' 組／'+(status.visited||0).toLocaleString()+' 節點'+(status.fallback?'（分段運算）':'')+(status.best ? ' · 對攻結果：'+formatDuel(status.best.combatDuel??status.best.duel) : '')+(status.message?' · '+status.message:'') : '尚未搜尋';
      }
      const stop=$(pre+'-smart-stop'),restart=$(pre+'-smart-restart');
      if (stop) stop.disabled=!(smartLastSide===side && (smartJob || smartTimer));
      if (restart) restart.disabled=!state[side].smartOn;
      const lockButton = $(pre+'-lock-shoes-water');
      if (lockButton) {
        const shoesLocked = isShoesAndMagicWaterLocked(side);
        lockButton.textContent = shoesLocked ? '取消鎖定' : '鎖定鞋和魔水';
        lockButton.title = shoesLocked ? '解除第5、6格鎖定，並清空這兩格' : '第5格放入百里長靴、第6格放入抗魔法藥劑，並鎖定及顯示這兩格';
        lockButton.setAttribute('aria-pressed', String(shoesLocked));
      }
    }
    function toggleSmart(side){
      const pre = side==='attacker' ? 'atk' : 'def';
      const on = $(pre+'-smart-on');
      state[side].smartOn = !!(on && on.checked);
      if (state[side].smartOn) smartOptimize(side);
      else { stopSmartSearch(side); syncSmartUi(side); saveSetup(); }
    }
    function onSmartGoldInput(side, input){
      const pre = side==='attacker' ? 'atk' : 'def';
      const source = input || $(pre+'-smart-gold');
      const value = Number(source.value);
      state[side].smartGold = Math.max(0, Math.min(SMART_GOLD_MAX, Number.isFinite(value) ? Math.round(value) : 0));
      source.value = state[side].smartGold;
      syncSmartUi(side);
      saveSetup();
      if (state[side].smartOn) queueSmartOptimize(side);
    }
    function isShoesAndMagicWaterLocked(side){
      const loadout = state[side];
      const locked = ensureLocked(side);
      return loadout.slots[4]==='baili' && loadout.slots[5]==='kangmo' && locked[4] && locked[5];
    }
    function lockShoesAndMagicWater(side){
      const unlock = isShoesAndMagicWaterLocked(side);
      pushLoadout(side);
      commitLoadout(side, () => {
        const loadout = state[side];
        const locked = ensureLocked(side);
        if (!loadout.hidden) loadout.hidden = [false,false,false,false,false,false];
        ['baili','kangmo'].forEach((itemId, offset) => {
          const slot = 4 + offset;
          loadout.slots[slot] = unlock ? null : itemId;
          loadout.hidden[slot] = false;
          locked[slot] = !unlock;
        });
      });
    }
    function toggleLockSlot(side, i){
      const locked = ensureLocked(side);
      locked[i] = !locked[i];
      if (state[side].smartOn) smartOptimize(side);
      else updateAll();
    }
    const smartStatus = {attacker:null, defender:null};
    const smartCache = new Map();
    let smartJob = null, smartSequence = 0, smartApplying = false, smartLastSide = null;
    function smartRequest(side){
      return {
        side, objective:state[side].objective, context:createObjectiveSnapshot(side), catalog:Object.values(ITEMS),
        slots:state[side].slots.slice(), locked:ensureLocked(side).slice(),
        hidden:(state[side].hidden || Array(6).fill(false)).slice(),
        budget:Math.max(0,state[side].smartGold|0), top:70,
        opponentItems:activeItems(otherSide(side))
      };
    }
    function smartContextKey(request){
      return JSON.stringify({side:request.side,objective:request.objective,context:request.context,opponent:request.opponentItems,
        locked:request.locked,slots:request.slots.map((id,index) => request.locked[index] ? id : null),
        hidden:request.hidden.map((value,index) => request.locked[index] && value)});
    }
    function smartFingerprint(request){
      return smartContextKey(request)+'|'+request.budget+'|'+request.top;
    }
    function stopSmartSearch(side){
      if (side && smartLastSide!==side) return;
      clearTimeout(smartTimer);
      smartTimer=null;
      if (smartJob){
        smartJob.worker?.terminate();
        clearTimeout(smartJob.timer);
        clearTimeout(smartJob.startupTimer);
        const status=smartStatus[smartJob.side];
        if (status && status.phase!=='optimal' && status.phase!=='error') status.phase='stopped';
        smartJob=null;
      }
      if (smartLastSide && smartStatus[smartLastSide]?.phase==='waiting') smartStatus[smartLastSide].phase='stopped';
      smartLastSide=null;
      ['attacker','defender'].forEach(syncSmartUi);
    }
    function queueSmartOptimize(side){
      stopSmartSearch();
      if (!state[side].smartOn) return;
      smartLastSide=side;
      smartStatus[side]={phase:'waiting',key:smartFingerprint(smartRequest(side)),elapsed:0,evaluations:0};
      smartTimer=setTimeout(() => {smartTimer=null;smartOptimize(side);},140);
      syncSmartUi(side);
    }
    function refreshSmartSearch(){
      for (const side of ['attacker','defender']){
        const status=smartStatus[side];
        if (!status) continue;
        const sameContext=status.key===smartFingerprint(smartRequest(side));
        const sameLoadout=status.phase!=='optimal' || (JSON.stringify(status.best?.slots)===JSON.stringify(state[side].slots) && state[side].hidden.every((value,index) => !value || ensureLocked(side)[index]));
        if (sameContext && sameLoadout) continue;
        if (!sameContext && smartLastSide===side) stopSmartSearch(side);
        status.phase='stopped';status.message='條件或對方裝備已變更；請重新搜尋';
        syncSmartUi(side);
      }
    }
    function smartCandidate(request, slots){
      if (!Array.isArray(slots) || slots.length!==6) return null;
      for (let index=0;index<6;index++){
        if (request.locked[index] && slots[index]!==request.slots[index]) return null;
        if (slots[index] && (!ITEMS[slots[index]] || (!request.locked[index] && ITEMS[slots[index]].price<=0))) return null;
      }
      const cost=EquipmentOptimizer.equipmentCost(slots,ITEMS);
      if (cost>request.budget) return null;
      const hidden=request.hidden.map((value,index) => request.locked[index] && value);
      const mine=itemsFromIds(slots,hidden);
      const result=evaluateLoadoutObjective(request.context,mine,request.opponentItems,request.objective);
      if (!Number.isFinite(result.score)) return null;
      const combatDuel=request.objective==='duel' ? result.duel : evaluateLoadoutObjective(request.context,mine,request.opponentItems,'duel').duel;
      return {slots:slots.slice(),cost,score:result.score,duel:result.duel,combatDuel};
    }
    function applySmartCandidate(job, candidate){
      if (!candidate || (job.best && !EquipmentOptimizer.better(candidate,job.best))) return;
      job.best=candidate;
      let cached=smartCache.get(job.contextKey)||[];
      cached=cached.filter(previous => !(candidate.cost<=previous.cost && EquipmentOptimizer.compareQuality(candidate,previous)>=0));
      cached.push(candidate);
      smartCache.set(job.contextKey,cached.slice(-24));
      if (smartCache.size>16) smartCache.delete(smartCache.keys().next().value);
      const side=job.side;
      const hidden=job.request.hidden.map((value,index) => job.request.locked[index] && value);
      if (JSON.stringify(state[side].slots)===JSON.stringify(candidate.slots) && JSON.stringify(state[side].hidden)===JSON.stringify(hidden)) return;
      state[side].slots=candidate.slots.slice();
      state[side].hidden=hidden;
      const history=loadoutHist[side];
      if (job.historyIndex==null){pushLoadout(side);job.historyIndex=history.idx;}
      else history.stack[job.historyIndex]=snapLoadout(side);
      smartApplying=true;
      try {updateAll();} finally {smartApplying=false;}
    }
    function receiveSmartResult(job, result){
      if (smartJob!==job) return;
      if (job.key!==smartFingerprint(smartRequest(job.side))){stopSmartSearch();return;}
      const candidate=smartCandidate(job.request,result.best?.slots);
      if (!candidate){failSmartSearch(job,'搜尋回傳無效的裝備組合');return;}
      smartStatus[job.side]={...result,best:candidate,key:job.key,fallback:job.fallback};
      applySmartCandidate(job,candidate);
      if (result.done){
        job.worker?.terminate();clearTimeout(job.timer);clearTimeout(job.startupTimer);
        smartJob=null;
      }
      syncSmartUi(job.side);
    }
    function failSmartSearch(job,message){
      if (smartJob!==job) return;
      stopSmartSearch();
      smartStatus[job.side]={phase:'error',key:job.key,message,elapsed:performance.now()-job.started,evaluations:smartStatus[job.side]?.evaluations||0};
      syncSmartUi(job.side);
    }
    function startSmartFallback(job){
      if (smartJob!==job || job.fallback) return;
      job.worker?.terminate();clearTimeout(job.startupTimer);
      job.fallback=true;
      try {
        const search=EquipmentOptimizer.create(job.request);
        let lastReport=-Infinity;
        const advance=() => {
          if (smartJob!==job) return;
          try {
            const result=search.step(6),now=performance.now();
            if (result.done || now-lastReport>=200){receiveSmartResult(job,result);lastReport=now;}
            if (smartJob===job && !result.done) job.timer=setTimeout(advance,0);
          } catch(error){failSmartSearch(job,String(error.message||error));}
        };
        job.timer=setTimeout(advance,0);
      } catch(error){failSmartSearch(job,String(error.message||error));}
    }
    function smartOptimize(side){
      if (!state[side].smartOn) return;
      stopSmartSearch();
      if (!resolveHero(side) || (state[side].objective==='duel' && !resolveHero(otherSide(side)))) {
        smartStatus[side]={phase:'error',message:'請選擇此側英雄；對攻獲勝需要雙方皆為英雄。'};
        syncSmartUi(side);saveSetup();return;
      }
      const request=smartRequest(side),contextKey=smartContextKey(request),key=smartFingerprint(request);
      const lockedGold=EquipmentOptimizer.equipmentCost(request.slots.map((id,index) => request.locked[index] ? id : null),ITEMS);
      if (lockedGold>request.budget){
        smartStatus[side]={phase:'error',key,message:'已鎖定裝備共 '+lockedGold+' 金，超過總預算 '+request.budget+' 金；請提高預算或解除鎖定。'};
        syncSmartUi(side);saveSetup();return;
      }
      request.seeds=(smartCache.get(contextKey)||[]).filter(candidate => candidate.cost<=request.budget).map(candidate => candidate.slots);
      pushLoadout(side);
      const job={id:++smartSequence,side,request,contextKey,key,started:performance.now(),best:null,historyIndex:null,fallback:false};
      smartJob=job;smartLastSide=side;
      smartStatus[side]={phase:'quick',key,elapsed:0,evaluations:0};
      const initial=request.slots.map((id,index) => request.locked[index] ? id : null);
      let seed=null;
      for (const slots of [initial,request.slots,...request.seeds]){
        const candidate=smartCandidate(request,slots);
        if (candidate && EquipmentOptimizer.better(candidate,seed)) seed=candidate;
      }
      applySmartCandidate(job,seed);
      syncSmartUi(side);
      try {
        job.worker=new Worker('js/optimizer-worker.js');
        job.worker.onmessage=event => {
          if (smartJob!==job) return;
          if (event.data.ready){clearTimeout(job.startupTimer);return;}
          if (event.data.id!==job.id) return;
          if (event.data.error) failSmartSearch(job,event.data.error);
          else receiveSmartResult(job,event.data.result);
        };
        job.worker.onerror=event => {event.preventDefault();startSmartFallback(job);};
        job.startupTimer=setTimeout(() => startSmartFallback(job),3000);
        job.worker.postMessage({id:job.id,request});
      } catch(error){startSmartFallback(job);}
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
        const locked = !!(ensureLocked(side)[i]);
        card.className = 'wc3-slot slot-card' + (hidden ? ' is-hidden' : '') + (locked ? ' is-locked' : '');
        card.dataset.slot = i;
        const val = valueBySlot && valueBySlot[i];
        const objective=state[side].objective;
        const metric=ITEM_METRICS[objective];
        let valueHtml = '';
        if (val) {
          const tone = val.dps<0 ? 'text-red-300' : objective==='reduction' ? 'text-sky-300' : 'text-amber-300';
          const label=objective==='reduction' ? '減少來攻DPS' : metric.label+'貢獻';
          const title=objective==='reduction' ? '空欄來攻DPS − 裝備後來攻DPS' : objective==='duel' ? '裝備後取勝效率 − 空欄取勝效率（分）' : '裝備後自身DPS − 空欄自身DPS';
          valueHtml=(objective==='duel' ? `<span class="block text-[11px] ${tone}">${val.reversal?'反勝 · ':''}${escHtml(formatDuel(val.duel))}</span>` : '')
            + `<span class="slot-value font-mono-num ${tone}" title="${title}"><span>${label}</span><b>${formatItemContribution(val.dps,metric)}</b></span>`
            + `<span class="slot-value font-mono-num ${tone}" title="貢獻 ÷（金價/1000）；金額效率不等於最快取勝"><span>性價比</span><b>${Number.isFinite(val.cp)?val.cp.toFixed(1):'—'}</b></span>`;
        }
        const itemLabel = escHtml('第 '+(i+1)+' 格'+(it?' '+it.name:''));
        card.innerHTML = `<button type="button" class="slot-main${hidden?' slot-muted':''}" aria-label="${itemLabel}，${it?'更換':'選擇'}裝備">
          ${it
            ? `<img src="${it.img}" alt="" class="object-cover" onerror="this.style.opacity=0.2">
               <span class="slot-info"><span class="slot-name">${escHtml(it.name)}${hidden?'（已隱藏）':''}${it.base?basePill(it.base):''}</span>
               <span class="slot-meta block">#${i+1} · 金 ${it.price||0}</span>
               ${valueHtml}</span>`
            : `<span class="slot-placeholder bg-black/30 border border-dashed border-gray-700 flex items-center justify-center text-xl text-gray-500">＋</span>
               <span class="slot-info"><span class="slot-name block">空欄 #${i+1}</span><span class="slot-meta block">點擊選擇裝備</span></span>`}
          </button>
          ${it?'<div class="px-3 pb-2">'+itemFxLine(it, hidden)+'</div>':''}
          <div class="slot-actions">
            ${it?`<button type="button" class="slot-action" aria-label="${hidden?'顯示':'隱藏'}${itemLabel}" aria-pressed="${hidden}" onclick="toggleHideSlot('${side}',${i})">${hidden?'顯示裝備':'隱藏裝備'}</button>
            <button type="button" class="slot-action slot-drag" title="按住拖動調整取得順序（鍵盤可用方向鍵）" aria-label="${itemLabel}，按住拖動調整取得順序">⠿ 拖動</button>`:''}
            <button type="button" class="slot-action${locked?' is-on':''}" aria-pressed="${locked}" title="${locked?'解鎖此欄':'鎖定此欄，智能出裝時保留'}" onclick="event.stopPropagation();toggleLockSlot('${side}',${i})">${locked?'鎖定':'未鎖'}</button>
          </div>`;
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
    function escHtml(s){
      return String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    function basePill(base){
      if (!base) return '';
      return '<span class="base-pill" data-base="'+escHtml(base)+'">'+escHtml(base)+'</span>';
    }
    function skillPills(sk){
      return (sk.base?basePill(sk.base):'')+(sk.splash?basePill('擴散'):'');
    }
    function toggleSkillOn(side, key, on){
      if (!state[side].skillOn) state[side].skillOn = {};
      state[side].skillOn[key] = !!on;
      updateAll();
    }
    function setSkillLvl(side, key, v){
      if (!state[side].skillLvl) state[side].skillLvl = {};
      const n = +v;
      state[side].skillLvl[key] = isPointSkillKey(key) ? Math.max(0, Math.min(skillPointCap(key), n)) : Math.max(0, Math.min(1, n));
      updateAll();
    }
    function nudgeSkillLvl(side, key, d){
      setSkillLvl(side, key, ((state[side].skillLvl||{})[key]||0) + (+d||0));
    }
    function nudgeYellow(side, d){
      const cap = yellowCap(side);
      const cur = yellowPoints(side);
      state[side].yellow = Math.min(cap, Math.max(0, cur + (+d||0)));
      updateAll();
    }
    function toggleKaoshang(side, on){
      state[side].kaoshang = !!on;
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
      const spent = skillPointsSpent(side);
      const yp = yellowPoints(side);
      const cap = yellowCap(side);
      const heroLv = state[side].lvl || 1;
      const kao = !!state[side].kaoshang;
      const btnCls = 'w-8 h-8 rounded bg-[#13161d] border border-gray-600 text-amber-200 text-base leading-none disabled:opacity-30 disabled:cursor-not-allowed';
      const yellowCard = '<div class="bg-[#241c12] border border-amber-700/50 rounded-lg p-3 space-y-2">'
        + '<div class="flex flex-wrap items-center justify-between gap-2">'
        + '<div class="text-sm text-amber-200 font-semibold">黃點</div>'
        + '<div class="flex items-center gap-1" role="group" aria-label="黃點">'
        + '<button type="button" class="'+btnCls+'" '+(yp<=0?'disabled':'')+' onclick="nudgeYellow(\''+side+'\',-1)" aria-label="降低">−</button>'
        + '<span class="font-mono-num text-amber-200 text-xs w-10 text-center">'+yp+'</span>'
        + '<button type="button" class="'+btnCls+'" '+(yp>=cap?'disabled':'')+' onclick="nudgeYellow(\''+side+'\',1)" aria-label="提高">+</button>'
        + '</div></div>'
        + '<div class="text-[11px] font-mono-num text-gray-400">上限 '+cap+' ＝ min(9, 等級 '+heroLv+' − 技能 '+spent+')　每點力／敏／智各 +2</div>'
        + (spent>heroLv ? '<div class="text-[11px] text-red-300">技能點已超過等級，黃點為 0。</div>' : '')
        + '<label class="flex items-start gap-2 text-xs '+(kao?'text-emerald-300':'text-gray-400')+'">'
        + '<input type="checkbox" class="mt-0.5 accent-emerald-500" '+(kao?'checked':'')+' onchange="toggleKaoshang(\''+side+'\',this.checked)">'
        + '<span><span class="font-semibold">施予金錢犒賞全軍</span>（Z）　護甲 +15　每秒回復 2% 生命　持續 80 秒。守方開則物理 DPS 會因甲而下降；攻方開只加自己生存。</span></label>'
        + '</div>';
      box.innerHTML = yellowCard + filledSkills(h).map(sk => {
        const calc = dpsFx(sk.fx);
        const on = !!(state[side].skillOn||{})[sk.key];
        const mx = isPointSkillKey(sk.key) ? skillPointCap(sk.key) : 1;
        const lv = (state[side].skillLvl||{})[sk.key] || 0;
        const btnCls = 'w-8 h-8 rounded bg-[#13161d] border border-gray-600 text-amber-200 text-base leading-none disabled:opacity-30 disabled:cursor-not-allowed';
        const lvlCtrl = '<div class="flex items-center gap-1" role="group" aria-label="'+escHtml(sk.name)+'技能等級">'
          + '<button type="button" class="'+btnCls+'" '+(lv<=0?'disabled':'')+' onclick="nudgeSkillLvl(\''+side+'\',\''+sk.key+'\',-1)" aria-label="降低">−</button>'
          + '<span class="font-mono-num text-amber-200 text-xs w-10 text-center">Lv.'+lv+'</span>'
          + '<button type="button" class="'+btnCls+'" '+(lv>=mx?'disabled':'')+' onclick="nudgeSkillLvl(\''+side+'\',\''+sk.key+'\',1)" aria-label="提高">+</button>'
          + '</div>';
        const tog = calc
          ? '<label class="flex items-center gap-2 text-xs '+(on?'text-emerald-300':'text-gray-400')+'"><input type="checkbox" '+(on?'checked':'')+' onchange="toggleSkillOn(\''+side+'\',\''+sk.key+'\',this.checked)" class="accent-emerald-500">計入</label>'
            + (isPointSkillKey(sk.key) ? lvlCtrl : '<span class="text-[11px] text-gray-500">天生</span>')
          : (isPointSkillKey(sk.key) ? lvlCtrl : '<span class="text-xs text-gray-500">不計入普攻</span>');
        const fxline = calc ? '<div class="text-xs text-emerald-400/80 mt-2 font-mono-num">'+probabilityHtml(fmtSkillFx(sk.fx))+'</div>' : '';
        return '<div class="bg-[#191c24] border border-gray-800 rounded-lg p-3"><div class="skill-heading">'
          + '<span class="font-mono-num text-amber-300 text-sm font-bold">'+sk.key+'</span>'
          + '<div class="min-w-0 flex-1"><div class="text-sm text-white">'+escHtml(sk.name)+skillPills(sk)+'</div><div class="text-xs text-gray-500">'+escHtml(sk.kind)+(sk.active?'／主動':'／被動')+'</div></div>'
          + '<div class="skill-controls">'+tog+'</div></div>'
          + '<details class="dps-fold mt-2" data-skill-key="'+sk.key+'"'+(expanded.has(sk.key)?' open':'')+'><summary>技能說明'+(calc?'與計算效果':'')+'</summary>'
          + '<div class="skill-description text-gray-400 mt-2">'+escHtml(sk.desc||'無技能說明')+'</div>'+fxline+'</details></div>';
      }).join('');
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
        box.innerHTML = '<span class="text-red-300">吸血／霜之哀傷蓋過法球（'+escHtml(sources.map(source=>source.name).join('／'))+'無法發動）</span>';
        return;
      }
      const forced = forcedOrb(sources);
      if (forced) {
        box.classList.remove('hidden');
        const covered = sources.filter(source=>(forced.overrides||[]).includes(source.id));
        box.innerHTML = '<span class="text-emerald-300">'+escHtml(forced.name)+'優先；'+escHtml(covered.map(source=>source.name).join('／'))+'被覆蓋，寒冰暴無法發動（不可切換）</span>';
        return;
      }
      if (sources.length<=1) { box.classList.add('hidden'); box.innerHTML=''; return; }
      box.classList.remove('hidden');
      box.innerHTML = '<span class="text-gray-500 mr-1">雙法球切換（不能同時發動）：</span>' + sources.map((s,i) => {
        const on = (state[side].orbPick|0)===i;
        return '<button type="button" onclick="setOrbPick('+i+',\''+side+'\')" class="px-2 py-0.5 rounded border '+(on?'bg-emerald-500/20 text-emerald-300 border-emerald-400/50':'bg-gray-800 text-gray-400 border-gray-700')+'">'+s.name+'</button>';
      }).join('');
    }
    function groupFormulaSources(sources, keyOf){
      const groups = new Map();
      sources.forEach(source => {
        const key = keyOf(source);
        if (!groups.has(key)) groups.set(key, {source, count:0, entries:[]});
        const group = groups.get(key);
        group.count++;
        group.entries.push(source);
      });
      return Array.from(groups.values());
    }
    function formulaSourceName(group){
      return group.source.name + (group.count>1 ? ' × '+group.count : '');
    }
    function critFormulaKey(source){
      return JSON.stringify([source.name, source.rawChance, source.chance, source.mult, source.bonusDmg||0]);
    }
    function critMultiplierFormula(cex){
      if (!cex.rows.length) return '有效暴擊期望倍率 E = 1.000 倍（無暴擊來源）';
      const groups = groupFormulaSources(cex.rows, critFormulaKey);
      const terms = groups.map(group => {
        const effective = group.entries.reduce((total, source) => total+source.effective, 0);
        return (effective*100).toFixed(4)+'% × ('+(group.source.mult||1)+' − 1)（'+formulaSourceName(group)+'）';
      });
      const lines = ['有效暴擊期望倍率 E = 1 ＋ '+terms.join(' ＋ ')+' = '+cex.mult.toFixed(3)+' 倍',
        '有效機率先查 PRD，再依取得順序扣除後續暴擊覆蓋；同時發動取後者倍率。'];
      if (groups.some(group => group.count>1)) lines.push('同裝備 × 件數：先合計各件覆蓋後的有效機率，不直接將單件機率乘件數。');
      if (cex.bonusDmg) {
        const bonusTerms = groups.filter(group => group.source.bonusDmg).map(group => {
          const effective = group.entries.reduce((total, source) => total+source.effective, 0);
          return (effective*100).toFixed(4)+'% × '+group.source.bonusDmg+'（'+formulaSourceName(group)+'）';
        });
        lines.push('固定附加期望 = '+bonusTerms.join(' ＋ ')+' = '+cex.bonusDmg.toFixed(2)+'（另加傷害，不乘暴擊倍率）');
      }
      return lines.join('\n');
    }
    function critMissFormula(sources){
      return groupFormulaSources(sources, critFormulaKey).map(group =>
        '(1−'+(group.source.chance*100).toFixed(1)+'%（'+group.source.name+'）)'+(group.count>1 ? '^'+group.count : '')
      ).join(' × ') || '1';
    }
    function fillHeroPanel(prefix, h, st, items, extra, opponentBonuses){
      extra = extra || {notes:[]};
      const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
      if (!st) return;
      set(prefix+'-base-dmg', (st.whiteMin!=null && st.whiteMax!=null) ? (Math.round(st.whiteMin)+'-'+Math.round(st.whiteMax)) : (st.white||0).toFixed(0));
      set(prefix+'-bonus-dmg', '+' + (st.green||0).toFixed(0));
      set(prefix+'-avg-dmg', (st.avg||0).toFixed(1));
      set(prefix+'-cooldown', (st.cd||0).toFixed(2));
      set(prefix+'-ias', (st.ias||0).toFixed(1));
      set(prefix+'-aps', (st.aps||0).toFixed(2));
      set(prefix+'-bat', h ? (st.bat.toFixed(2)+'s') : '—');
      const skPlus = (v) => { const n=+v||0; return n ? ((n>=0?'+':'')+n.toFixed(1)) : ''; };
      set(prefix+'-str', (st.strWhite||0).toFixed(1));
      set(prefix+'-str-green', '+' + (st.strGreen||0).toFixed(1));
      set(prefix+'-agi', (st.agiWhite||0).toFixed(1));
      set(prefix+'-agi-green', '+' + (st.agiGreen||0).toFixed(1));
      set(prefix+'-int', (st.intWhite||0).toFixed(1));
      set(prefix+'-int-green', '+' + (st.intGreen||0).toFixed(1));
      set(prefix+'-total-hp', (st.hp||0).toFixed(0));
      set(prefix+'-total-mp', (st.mp||0).toFixed(0));
      set(prefix+'-hpregen', (st.hpRegen||0).toFixed(2));
      set(prefix+'-mpregen', (st.mpRegen||0).toFixed(2));
      set(prefix+'-armor', (st.armorHero!=null?st.armorHero:(st.armor||0)).toFixed(1));
      set(prefix+'-armor-skill', skPlus(st.armorSkill));
      set(prefix+'-armor-green', '+' + (st.armorGreen||0).toFixed(1));
      const red = armorRed(st.armor||0);
      set(prefix+'-phys-red', (red*100).toFixed(1));
      $(prefix+'-evasion').innerHTML = probabilityHtml(probabilityText(st.rawEva||0));
      set(prefix+'-agi-armor', '+' + (((st.agi||0)*AGI_ARMOR).toFixed(1)));
      set(prefix+'-magic-res', ((st.mres||0)*100).toFixed(1));
      set(prefix+'-magic-mult', ((1-(st.mres||0))*100).toFixed(1));
      const magicMultFormula = '法術實傷倍率 = 100% − '+(Math.round((st.mres||0)*1000000)/10000)+'% = '+((1-(st.mres||0))*100).toFixed(1)+'%';
      let orbMagicAvg = 0, cleaveMagicAvg = 0, critFormula = '';
      if (h) {
        const side = prefix==='atk' ? 'attacker' : 'defender';
        const stream = acquireStream(h, items||[], 0, state[side].timing||'early', extra.list||[]);
        const cex = expectedCritMult(stream.filter(x => x.kind==='crit'));
        set(prefix+'-crit-mult', cex.mult.toFixed(3));
        critFormula = critMultiplierFormula(cex);
        set(prefix+'-crit-hint', critFormula);
        const rawUnion = 1-stream.filter(effect=>effect.kind==='crit').reduce((none,effect)=>none*(1-effect.rawChance),1);
        $(prefix+'-crit-chance').innerHTML = (rawUnion*100).toFixed(1)+'%（有效 '+probabilityLink(cex.chance)+'）';
        const orb = (st.ls||0) > 0 ? null : pickOrb(collectOrbSources(items||[], extra.list||[]), side);
        orbMagicAvg = orb ? orb.dmg * orb.chance * (1-(cex.chance||0)) : 0;
        cleaveMagicAvg = expectedCleave(collectCleaves(items||[], extra.list||[], h)).e;
      }
      set(prefix+'-avg-magic-dmg', (orbMagicAvg + cleaveMagicAvg).toFixed(1));
      const formulaEl = $(prefix+'-panel-formula');
      if (!formulaEl) return;
      if (!h) {
        const magicFormula = '有效魔法抗性 = 手動設定 '+((st.mres||0)*100).toFixed(1)+'%\n'+magicMultFormula;
        set(prefix+'-magic-hint', magicFormula);
        formulaEl.textContent = '木樁：護甲 / 生命 / 魔抗由右側欄位直接指定，無三圍成長。\n'+magicFormula;
        set(prefix+'-hp-hint', '手動指定');
        set(prefix+'-mp-hint', '—');
        set(prefix+'-regen-hint', '—');
        set(prefix+'-armor-hint', '手動指定');
        set(prefix+'-eva-hint', '—');
        set(prefix+'-dmg-hint', '—');
        set(prefix+'-ias-hint', '—');
        set(prefix+'-crit-hint', '—');
        set(prefix+'-crit-mult', '1.000');
        set(prefix+'-crit-chance', '0.0%');
        set(prefix+'-str-hint', '—');
        set(prefix+'-agi-hint', '—');
        set(prefix+'-int-hint', '—');
        return;
      }
      const baseStr = h.baseStr + h.strPerLvl*( (prefix==='atk'?state.attacker.lvl:state.defender.lvl) -1);
      const baseAgi = h.baseAgi + h.agiPerLvl*( (prefix==='atk'?state.attacker.lvl:state.defender.lvl) -1);
      const baseInt = h.baseInt + h.intPerLvl*( (prefix==='atk'?state.attacker.lvl:state.defender.lvl) -1);
      const pN = attrLabel(h.primaryAttr);
      const notes = extra.notes || [];
      const fmtN = (v, d) => {
        const n = +v || 0;
        if (d === 0) return String(Math.trunc(n));
        const s = n.toFixed(d);
        return s.replace(/\.?0+$/, '') === String(Math.trunc(n)) ? String(Math.trunc(n)) : s;
      };
      const term = (v, name, d) => {
        const n = +v || 0;
        if (!n) return '';
        return fmtN(n, d) + '（' + name + '）';
      };
      const joinPlus = (parts) => parts.filter(Boolean).join(' ＋ ');
      const itemValueTerms = (valueOf, format, suffix='', additive=true) => {
        const groups = groupFormulaSources((items||[]).filter(item => item && valueOf(item)), item => JSON.stringify([item.id||item.name, valueOf(item)]));
        return groups.map(group => format(valueOf(group.source)) + (additive && group.count>1 ? ' × '+group.count : '') + '（' + group.source.name + suffix + (!additive && group.count>1 ? ' × '+group.count : '') + '）');
      };
      const itemTerms = (key, d) => itemValueTerms(item => item[key], value => fmtN(value, d));
      const noteTerms = (stat, d, scale) => notes.filter(n => n.stat === stat && typeof n.v === 'number' && n.v).map(n => term((scale ? n.v * scale : n.v), n.src, d));
      const hpParts = [term(h.baseHp, '基礎HP', 0), (st.str||0) ? (fmtN(st.str, 0) + '（力量）× 25') : '', ...itemTerms('hp', 0), ...noteTerms('生命', 0), ...noteTerms('HP', 0)];
      const mpParts = [(st.int||0) ? (fmtN(st.int, 0) + '（智慧）× 12') : '', term(h.baseMp||0, '基礎MP', 0), ...itemTerms('mp', 0), ...noteTerms('法力', 0), ...noteTerms('MP', 0)];
      const hrParts = [(st.str||0) ? (fmtN(st.str, 0) + '（力量）× 0.05') : '', ...itemTerms('hpRegen', 2), ...noteTerms('回血', 2)];
      if (extra.hpPctRegen) hrParts.push(fmtN((st.hp||0) * extra.hpPctRegen, 2) + '（犒賞全軍 2%HP）');
      const mpPctParts = itemValueTerms(item => item.mpRegenPct*100, value => fmtN(value, 2)+'%');
      if (extra.mpRegenPct) mpPctParts.push(fmtN(extra.mpRegenPct*100, 2) + '%（技能）');
      const mpPctText = st.mpRegenPct ? ' × (1 ＋ ' + mpPctParts.join(' ＋ ') + ')' : '';
      const mrParts = ['(' + fmtN(st.int, 0) + '（智慧）× ' + INT_MPREGEN + ' ＋ ' + BASE_MPREGEN + '（基礎回魔）)' + mpPctText, ...itemTerms('mpRegen', 2), ...noteTerms('回魔', 2)];
      const arParts = [
        term(h.baseArmor, '基礎護甲', 1),
        (st.heroAgi||0) ? (fmtN(st.heroAgi, 0) + '（英雄敏捷）÷ 3') : '',
        ((extra.agi||0)-(extra.yellowAdd||((extra.yellow||0)*2))) ? (fmtN((extra.agi||0)-(extra.yellowAdd||((extra.yellow||0)*2)), 0) + '（技能敏捷）÷ 3') : '',
        ...noteTerms('護甲', 1),
        ...itemTerms('armor', 1),
        ...itemValueTerms(item => ((item.agi||0)+(item.all||0))*AGI_ARMOR, value => fmtN(value, 1), '敏捷'),
        term((extra.yellowAdd || ((extra.yellow||0)*2)) * AGI_ARMOR, '黃點敏捷', 1),
        st.armorShred ? ('−' + fmtN(st.armorShred, 1) + '（對方減甲）') : ''
      ];
      const evaNotes = notes.filter(n => n.stat === '閃避' && n.v);
      const evaParts = [
        ...itemValueTerms(item => item.evasion, probabilityText, '', false),
        ...evaNotes.map(n => probabilityText(n.v) + '（' + n.src + '）')
      ];
      const evaSourceCount = (items||[]).filter(item => item && item.evasion).length + evaNotes.length;
      const mresParts = [fmtN((h.baseMagicRes||0)*100, 4)+'%（英雄基礎魔抗）'];
      mresParts.push(...itemValueTerms(item => item.magicRes*100, value => fmtN(value, 4)+'%'));
      const magicSkills = (extra.list||[]).filter(effect => effect.fx.magicRes).map(effect => ({value:fxAt(effect.fx.magicRes, effect.lvl), name:effect.src}));
      magicSkills.filter(effect => effect.value).forEach(effect => mresParts.push(fmtN(effect.value*100, 4)+'%（'+effect.name+'）'));
      const otherMagicRes = (extra.magicRes||0)-magicSkills.reduce((total, effect) => total+effect.value, 0);
      if (Math.abs(otherMagicRes)>1e-9) mresParts.push(fmtN(otherMagicRes*100, 4)+'%（其他技能魔抗）');
      const magicResTotal = (h.baseMagicRes||0)+(extra.magicRes||0)+(items||[]).reduce((total, item) => total+(item?.magicRes||0), 0);
      const spellRedParts = itemValueTerms(item => item.spellRed*100, value => fmtN(value, 4)+'%', '', false);
      const magicFormula = (st.spellRed
        ? '魔抗加成合計 = '+joinPlus(mresParts)+' = '+fmtN(magicResTotal*100, 4)+'%\n有效魔法抗性 = 1 − (1 − '+fmtN(magicResTotal*100, 4)+'%) × (1 − '+fmtN(st.spellRed*100, 4)+'%（'+st.spellRedSrc+'）) = '+((st.mres||0)*100).toFixed(1)+'%'
        : '有效魔法抗性 = '+joinPlus(mresParts)+' = '+((st.mres||0)*100).toFixed(1)+'%')+'\n'+magicMultFormula+(spellRedParts.length ? '\n法術減傷來源：'+spellRedParts.join(' ／ ')+'（只取最後取得來源，不累加）' : '');
      set(prefix+'-magic-hint', magicFormula);
      const wAtkParts = [
        term(st.dice, '白字骰均', 0),
        term(st.primWhite, '白字' + pN, 0),
        term(st.skillWhite, '技能加攻', 1)
      ];
      const pk = h.primaryAttr==='str' ? 'str' : h.primaryAttr==='agi' ? 'agi' : 'intel';
      const yAdd = extra.yellowAdd || ((extra.yellow||0)*2);
      const noteStat = h.primaryAttr==='str' ? '力量' : h.primaryAttr==='agi' ? '敏捷' : '智力';
      const gAtkParts = [
        ...itemTerms('dmg', 0),
        ...itemValueTerms(item => (item[pk]||0)+(item.all||0), value => fmtN(value, 0), pN),
        ...noteTerms(noteStat, 0),
        term(yAdd, '黃點' + pN, 0),
        term(st.auraAdd, '命令光環', 1),
        term(st.attackBaseAdd, '三段加攻', 1)
      ];
      const lines = [
        '有效 BAT ' + st.bat.toFixed(2) + ' 秒 ＝ 原始 BAT ' + h.bat.toFixed(2) + ' ÷ 攻速倍率 ' + (extra.asMult||1) + ' × BAT 倍率 ' + (extra.batMul||1),
        '攻擊間隔 ' + st.cd.toFixed(2) + ' 秒/下 ＝ 有效 BAT ÷ (1 ＋ ' + st.ias.toFixed(1) + '% 攻速)',
        '生命 ' + (st.hp||0).toFixed(0) + ' ＝ ' + (joinPlus(hpParts) || '0'),
        '法力 ' + (st.mp||0).toFixed(0) + ' ＝ ' + (joinPlus(mpParts) || '0'),
        '回血 ' + (st.hpRegen||0).toFixed(2) + '/秒 ＝ ' + (joinPlus(hrParts) || '0'),
        '回魔 ' + (st.mpRegen||0).toFixed(2) + '/秒 ＝ ' + (joinPlus(mrParts) || '0'),
        '護甲 ' + (st.armor||0).toFixed(1) + ' ＝ ' + (joinPlus(arParts) || '0') + '（減傷 ' + (red*100).toFixed(1) + '%）',
        '閃避 ' + ((st.eva||0)*100).toFixed(1) + '% ＝ ' + (evaParts.length ? evaParts.join(' ／ ') + (evaSourceCount > 1 ? '（取最高，不累加）' : '') : '0'),
        magicFormula,
        '白字攻 ' + (st.white||0).toFixed(0) + ' ＝ ' + (joinPlus(wAtkParts) || '0'),
        '綠字攻 ' + (st.green||0).toFixed(0) + ' ＝ ' + (joinPlus(gAtkParts) || '0'),
        '均攻 ' + (st.avg||0).toFixed(1) + ' ＝ 白字 ' + (st.white||0).toFixed(0) + ' ＋ 綠字 ' + (st.green||0).toFixed(0),
        '平均魔法攻擊 ' + (orbMagicAvg + cleaveMagicAvg).toFixed(1) + ' ＝ 法球期望 ' + orbMagicAvg.toFixed(1) + ' ＋ 粉碎波期望 ' + cleaveMagicAvg.toFixed(1) + '（已計 PRD、暴擊抑制與法球覆蓋；魔抗／閃避前，不含每秒持續傷害）',
        (st.attackBaseAdd ? ('三段加攻 ' + st.attackBaseAdd.toFixed(1) + ' ＝（' + fmtN(st.dice, 1) + '（基礎攻擊）＋ ' + fmtN(st.primary, 1) + '（全部主屬））× ' + ((extra.attackBasePct||0)*100).toFixed(0) + '%') : ''),
        (st.targetIasReduction ? ('目標技能降攻速 −' + st.targetIasReduction.toFixed(0) + '%') : ''),
        '三圍 力 白' + (st.strWhite||0).toFixed(1) + '（英雄' + baseStr.toFixed(1) + ' +技能／黃點' + ((st.strWhite||0)-baseStr).toFixed(1) + '）＋綠' + (st.strGreen||0).toFixed(1) + '（裝備）＝' + (st.str||0).toFixed(0) +
        '　敏 白' + (st.agiWhite||0).toFixed(1) + '＋綠' + (st.agiGreen||0).toFixed(1) + '＝' + (st.agi||0).toFixed(0) +
        '　智 白' + (st.intWhite||0).toFixed(1) + '＋綠' + (st.intGreen||0).toFixed(1) + '＝' + (st.int||0).toFixed(0)
      ].filter(Boolean);
      set(prefix+'-hp-hint', joinPlus(hpParts) || '—');
      set(prefix+'-mp-hint', joinPlus(mpParts) || '—');
      set(prefix+'-regen-hint', '回血 ' + (joinPlus(hrParts) || '0') + '　回魔 ' + (joinPlus(mrParts) || '0'));
      set(prefix+'-armor-hint', joinPlus(arParts) || '—');
      set(prefix+'-dmg-hint', '白 ' + (joinPlus(wAtkParts) || '0') + '　綠 ' + (joinPlus(gAtkParts) || '0'));
      const nLv = Math.max(0, (prefix==='atk'?state.attacker.lvl:state.defender.lvl) - 1);
      const yAddHint = extra.yellowAdd || ((extra.yellow||0)*2);
      const fmtP = (v) => {
        const n = +v || 0;
        if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
        return (Math.round(n * 100) / 100).toString();
      };
      const attrHint = (base, per, key, noteStat) => {
        const parts = [fmtP(base)];
        if (nLv && per) parts.push(nLv + '×' + fmtP(per));
        (notes||[]).filter(n => n.stat === noteStat && typeof n.v === 'number' && n.v).forEach(n => parts.push(fmtP(n.v) + '（' + n.src + '）'));
        if (yAddHint) parts.push(fmtP(yAddHint) + '（黃點）');
        parts.push(...itemValueTerms(item => (item[key]||0)+(item.all||0), fmtP));
        return parts.join(' ＋ ');
      };
      set(prefix+'-str-hint', attrHint(h.baseStr, h.strPerLvl, 'str', '力量'));
      set(prefix+'-agi-hint', attrHint(h.baseAgi, h.agiPerLvl, 'agi', '敏捷'));
      set(prefix+'-int-hint', attrHint(h.baseInt, h.intPerLvl, 'intel', '智力'));
      const iasTerms = [
        fmtP(st.agi * agiIasRatio) + '%（總敏捷 ' + st.agi + ' × ' + agiIasRatio + '%）',
        ...itemValueTerms(item => item.ias, value => fmtP(value)+'%', '直接攻速'),
        ...notes.filter(note => note.stat==='攻速%' && typeof note.v==='number' && note.v).map(note => fmtP(note.v) + '%（' + note.src + '）')
      ];
      const reductionSources = (opponentBonuses?.notes||[]).filter(note => note.stat==='目標降攻速%' && note.v===st.targetIasReduction).map(note => note.src);
      const reductionText = st.targetIasReduction ? ' − ' + fmtP(st.targetIasReduction) + '%（對方 ' + (reductionSources.join('／') || '技能降攻速') + '，取最高）' : '';
      const rawIas = st.agi * agiIasRatio + (extra.ias||0) + (items||[]).reduce((total, item) => total+(item?.ias||0), 0) - (st.targetIasReduction||0);
      const capSources = notes.filter(note => note.stat==='攻速上限').map(note => note.src);
      const iasFormula = '攻速 ' + st.ias.toFixed(1) + '% ＝ ' + (extra.iasCap ? (capSources.join('／') || '技能') + '直接設為 400%' : '限制 −80%～400%（' + fmtP(rawIas) + '%）') + '\n來源：' + iasTerms.join(' ＋ ') + reductionText + ' ＝ ' + fmtP(rawIas) + '%';
      const agilityFormula = '總敏捷 ' + st.agi + ' ＝ 取整（' + attrHint(h.baseAgi, h.agiPerLvl, 'agi', '敏捷') + '）';
      set(prefix+'-ias-hint', iasFormula + '\n' + agilityFormula);
      lines.splice(1, 0, iasFormula, agilityFormula, critFormula);
      $(prefix+'-eva-hint').innerHTML = probabilityHtml(evaParts.length ? (evaParts.join(' ／ ') + (evaSourceCount > 1 ? '（取最高，不累加）' : '')) : '0');
      formulaEl.innerHTML = probabilityDetailsHtml(lines.join('\n'));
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

      fillHeroPanel('atk', ah, ast, aItems, aBon, dBon);
      fillHeroPanel('def', dh, dst, dItems, dBon||{}, aBon);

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
      if ($('focus-caption')) $('focus-caption').textContent = '檢視英雄：'+atkName+' → '+defName+' 的詳細輸出（只切換檢視，不改出裝目標）';
      if (fa) fa.setAttribute('aria-pressed', !viewingDef);
      if (fd) { fd.disabled = dummyOn; fd.setAttribute('aria-pressed', !!viewingDef); }
      if ($('summary-direction')) $('summary-direction').textContent = atkName + ' → ' + defName;
      if ($('summary-switch')) $('summary-switch').disabled = dummyOn;
      ['attacker','defender'].forEach(side => {
        const help = $(side==='attacker'?'atk-cp-help':'def-cp-help');
        if (!help) return;
        const objective=state[side].objective;
        help.textContent = objective==='duel'
          ? '取勝效率：勝利100÷（1＋擊殺秒數），落敗−100×對方剩血÷固定對方滿血，同歸0、僵局−100；能贏時越快越好，落敗時對方剩血越少越好。貢獻 = 裝備後分數 − 空欄分數，不是HP差、DPS或勝率；性價比 = 貢獻 ÷（金價/1000），是金額效率，不等於最快取勝。'
          : objective==='dps'
            ? 'DPS貢獻 = 裝備後自身DPS − 空欄自身DPS；輸出性價比 = 貢獻 ÷（金價/1000），不扣回血或吸血'
            : '減少來攻DPS = 空欄來攻DPS − 裝備後來攻DPS；減傷性價比 = 貢獻 ÷（金價/1000），不扣回血或吸血';
      });

      let C_ah=ah, C_items=aItems, C_bon=aBon, C_ast=ast, C_dst=dst, C_dItems=dItems, C_dBon=dBon, C_timing=state.attacker.timing, C_side='attacker';
      if (viewingDef) {
        C_ah=dh; C_items=dItems; C_bon=dBon; C_ast=dst; C_dst=ast; C_dItems=aItems; C_dBon=aBon; C_timing=state.defender.timing||'early'; C_side='defender';
      }

      const stream = acquireStream(C_ah, C_items, 0, C_timing, C_bon.list);
      const poisonPack = pickChronicPoison(stream, C_bon.list);
      const poisonNote = poisonPack.suppressedBy && poisonPack.list.length ? '（被'+poisonPack.suppressedBy+'覆蓋，被動毒傷害為 0）' : '';
      const crits = stream.filter(x => x.kind==='crit');
      const cex = expectedCritMult(crits);
      const bashPack = expectedBash(stream);
      const bashes = bashPack.list;
      const bashE = bashPack.e;
      const trueE = crits.reduce((s,c)=> s + (c.trueDmg||0)*(c.chance||0), 0);
      const onHitE = (C_bon.list||[]).reduce((s,a)=>{
        if (!a.fx.onHitDmg || a.fx.trueHitDmg || a.fx.indepTruePerSec || a.fx.indepMagicPerSec || a.fx.poisonTruePerSec) return s;
        const ch = prdRate(fxAt(a.fx.onHitChance==null?1:a.fx.onHitChance, a.lvl));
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
      const cleavePack = expectedCleave(collectCleaves(C_items, C_bon.list, C_ah));
      const shenxiExcluded = C_items.some(item => item && !canApplyItemCleave(item, C_ah, C_bon.list));
      const cleaves = cleavePack.list;
      const cleaveE = cleavePack.e;
      const ls = C_ast.ls || 0;
      const physicalHitPack = collectPhysicalHits(C_ast.avg, C_bon.list);
      const baseHit = C_ast.avg * cex.mult + cex.bonusDmg + bashE + trueE + onHitE;
      const rawHit = baseHit + physicalHitPack.e;
      const blockTiming = state[otherSide(C_side)].timing || 'early';
      const blockedHit = blockPhysicalHit(baseHit, C_dItems, C_dBon, physicalHitPack.list, blockTiming);
      const physAfter = blockedHit.dmg * (1-physRed) * hit;
      const magicAfter = (magicPerHit + cleaveE) * (1-(C_dst.mres||0)) * hit;
      const dots = collectIndependentDots(C_bon.list, C_dst.mres, C_ast.aps, hit);
      let cloneMul = 1;
      (C_bon.list||[]).forEach(a => {
        if (!a.fx.cloneAtk) return;
        const n = fxAt(a.fx.cloneN || [1], a.lvl) || 1;
        cloneMul += n * fxAt(a.fx.cloneAtk, a.lvl);
      });
      const directional=evaluateCombatResult(createCombatSnapshot(C_side,otherSide(C_side)),C_items,C_dItems);
      const dpsP = directional.physical;
      const dpsM = directional.magic;
      const dpsPoison = directional.trueDamage;
      const dps = directional.dps;
      const atkCp = slotCpList('attacker', dItems);
      const defCp = slotCpList('defender', aItems);
      renderSlots('attacker', atkCp);
      renderSlots('defender', defCp);
      if ($('atk-gold-total')) $('atk-gold-total').textContent = '總金 ' + slotGoldTotal('attacker');
      if ($('def-gold-total')) $('def-gold-total').textContent = '總金 ' + slotGoldTotal('defender');
      if (typeof syncSmartUi==='function') { syncSmartUi('attacker'); syncSmartUi('defender'); }
      if (typeof syncUndoBtns==='function') syncUndoBtns();
      const hps = directional.hps;
      const duelResult=evaluateLoadoutObjective(createObjectiveSnapshot('attacker'),aItems,dItems,'duel');
      const rightDuelResult=dh ? evaluateLoadoutObjective(createObjectiveSnapshot('defender'),dItems,aItems,'duel') : null;
      const leftDps=duelResult.outgoing?.dps ?? computeTotalDps(aItems,dItems,'attacker','defender');
      const rightDps=dh ? (duelResult.incoming?.dps ?? computeTotalDps(dItems,aItems,'defender','attacker')) : null;
      const duel=duelResult.duel;
      const duelText=!duel ? '—（對攻需要雙方皆為英雄）' : duel.outcome==='win' ? '左方勝利' : duel.outcome==='loss' ? '右方勝利' : duel.outcome==='draw' ? '同歸於盡' : '雙方打不死';
      const duelValues={left:leftDps.toFixed(1),right:Number.isFinite(rightDps)?rightDps.toFixed(1):'—',outcome:duelText,time:duel?.time==null?'—':duel.time.toFixed(2)+' 秒',hp:duel?duel.hp.toFixed(1)+'／'+duel.opponentHp.toFixed(1)+' HP':'—','score-left':formatDuelScore(duelResult.score),'score-right':formatDuelScore(rightDuelResult?.score)};
      Object.entries(duelValues).forEach(([key,value]) => {
        for (const prefix of ['summary-duel-','res-duel-']) if ($(prefix+key)) $(prefix+key).textContent=value;
      });
      if ($('res-duel-rates')) $('res-duel-rates').textContent=duel ? '左方／右方淨失血：'+duel.loss.toFixed(1)+'／'+duel.opponentLoss.toFixed(1)+' HP/秒；回血與有效吸血已計入，恢復不超過滿血。' : '木樁只保留單向輸出計算，不計對攻結果。';
      const ttk = C_dst.hp>0 ? C_dst.hp/Math.max(dps, 0.01) : 0;

      $(C_side==='attacker'?'atk-orb-status':'def-orb-status').innerHTML = orb ? ('法球：'+escHtml(orb.name)+' '+probabilityHtml(probabilityText(orb.rawChance))+' 有效 '+probabilityLink(orbActual)+'×'+orbDmg) : (lsCoverOrb?'法球被吸血蓋過':'法球狀態：無');
      renderOrbSwitch(orbSources, orb, lsCoverOrb, C_side);

      $('res-total-dps').textContent = dps.toFixed(1);
      $('res-phys-dps').textContent = dpsP.toFixed(1);
      $('res-magic-dps').textContent = dpsM.toFixed(1);
      if ($('res-true-dps')) $('res-true-dps').textContent = dpsPoison.toFixed(1);
      if ($('res-orb-rate')) {
        if (lsCoverOrb) $('res-orb-rate').innerHTML = '法球有效發動率：'+probabilityLink(0)+'（吸血蓋過）';
        else if (!orb) $('res-orb-rate').textContent = '法球有效發動率：—（無法球）';
        else $('res-orb-rate').innerHTML = escHtml(orb.name)+' '+probabilityHtml(probabilityText(orb.rawChance))+'；有效 '+probabilityLink(orbActual)+' ＝ (1−爆擊有效 '+probabilityLink(cex.chance)+') × 期望 '+probabilityLink(orbChance)+' ×'+orbDmg;
      }
      $('res-lifesteal-hps').textContent = hps.toFixed(1);
      $('res-ttk').textContent = '預計擊殺目標時間: ' + ttk.toFixed(2) + ' 秒';
      const summaryValues = {total:dps.toFixed(1), physical:dpsP.toFixed(1), magic:dpsM.toFixed(1), true:dpsPoison.toFixed(1), hps:hps.toFixed(1), ttk:ttk.toFixed(2)};
      Object.entries(summaryValues).forEach(([key, value]) => {
        if ($('summary-'+key)) $('summary-'+key).textContent = value;
      });
      if ($('dps-pipeline')) $('dps-pipeline').textContent =
        'DPS 怎麼從攻擊力、攻速、爆擊算出來\n'+
        '① 均攻 '+C_ast.avg.toFixed(1)+'（白字+主屬+綠字）\n'+
        '② 期望單下（減甲前）= 均攻 × 爆擊期望倍率 '+cex.mult.toFixed(3)+' + 一擊斬固定附加 '+cex.bonusDmg.toFixed(1)+' + 狂怒 '+bashE.toFixed(1)+' + 真實/附加 '+ (trueE+onHitE).toFixed(1)+' + 獨立物理附加 '+physicalHitPack.e.toFixed(1)+' = '+rawHit.toFixed(1)+'\n'+
        (physicalHitPack.list.length ? ('　獨立物理附加各自接受格擋，不乘暴擊、不受法球或吸血覆蓋；格擋後期望 '+blockedHit.physicalHitAfter.toFixed(1)+'\n') : '')+
        (blockedHit.blocks.length ? ('　硬化外皮（受擊方'+(blockTiming==='late'?'裝備先、技能後':'技能先、裝備後')+'；各源獨立，同時發動取後者、不累加）：'+blockedHit.notes.join('；')+'；未發動 '+(blockedHit.none*100).toFixed(1)+'%\n') : '')+
        '③ 單下實傷 = 格擋後 '+blockedHit.dmg.toFixed(1)+' × 命中 × (1−減傷) = 物理 '+physAfter.toFixed(1)+'；粉碎波期望 '+cleaveE.toFixed(1)+' ×(1−魔抗)×命中 已計入魔法 '+magicAfter.toFixed(1)+'\n'+
        '④ 攻速：IAS '+C_ast.ias.toFixed(1)+'% → 間隔 '+C_ast.cd.toFixed(2)+'s → APS '+C_ast.aps.toFixed(2)+' = 1/間隔\n'+
        '⑤ 物理 DPS = 單下實傷 × APS'+(cloneMul>1?(' × 分身 '+cloneMul.toFixed(2)):'')+' = '+dpsP.toFixed(1)+'\n'+
        '⑥ 真傷 DPS = 慢性毒 '+poisonPack.dps.toFixed(1)+poisonNote+' + 獨立每秒 '+dots.truePerSec.toFixed(1)+' + 每擊真傷 '+dots.trueHitDps.toFixed(1)+' = '+dpsPoison.toFixed(1)+'\n'+
        '⑦ 總 DPS = 物理 '+dpsP.toFixed(1)+' + 魔法 '+dpsM.toFixed(1)+' + 真傷 '+dpsPoison.toFixed(1)+' = '+dps.toFixed(1)+'　TTK = HP '+C_dst.hp.toFixed(0)+' ÷ DPS = '+ttk.toFixed(2)+'s';
      if ($('res-total-num')) $('res-total-num').textContent = (physAfter + magicAfter).toFixed(1) + ' 單下實傷';
      if ($('res-total-den')) $('res-total-den').textContent = C_ast.cd.toFixed(2) + 's 間隔';
      if ($('res-phys-num')) $('res-phys-num').textContent = physAfter.toFixed(1) + ' 物理單下';
      if ($('res-phys-den')) $('res-phys-den').textContent = C_ast.cd.toFixed(2) + 's 間隔';
      if ($('res-magic-num')) $('res-magic-num').textContent = magicAfter.toFixed(1) + ' 法球+粉碎波'+(dots.magicPerSec?(' +火海'+dots.magicPerSec.toFixed(1)+'/s'):'');
      if ($('res-magic-den')) $('res-magic-den').textContent = C_ast.cd.toFixed(2) + 's 間隔';
      if ($('res-true-num')) $('res-true-num').textContent = dpsPoison.toFixed(1) + ' 真傷／秒';
      if ($('res-true-den')) $('res-true-den').textContent = ((poisonPack.src||dots.truePerSec||dots.trueHitDps) ? ((poisonPack.src?poisonPack.src.name:'')+(dots.notes.length?((poisonPack.src?'；':'')+dots.notes.map(n=>n.src).join('；')):'')) : '無真傷') + poisonNote;

      const tb = $('crit-breakdown-body');
      tb.innerHTML = '';
      const probabilityRows = cex.rows.concat(bashes).concat(cleaves.map(effect => ({...effect, name:'粉碎波 '+effect.name, effective:effect.chance, cleave:true})))
        .concat(orb ? [{...orb, name:'法球 '+orb.name, effective:orbActual, cleave:true}] : [])
        .concat(blockedHit.physicalHits.map(effect => ({...effect, name:'獨立物理 '+effect.name, effective:effect.chance, physical:true})))
        .concat(blockedHit.blocks.map(effect => ({...effect, name:'硬化外皮 '+effect.name, defense:true})))
        .concat([{name:'受擊方閃避（取最高）', rawChance:C_dst.rawEva||0, chance:C_dst.eva||0, effective:C_bon.neverMiss?0:Math.max(0,Math.min(0.95,C_dst.eva||0)), defense:true}])
        .concat(dots.notes.filter(note=>note.kind==='trueHit').map(note=>({...note, name:'每擊真傷 '+note.src, dmg:note.v, effective:note.chance, trueHit:true})))
        .concat((C_bon.list||[]).filter(effect=>effect.fx.onHitDmg && !effect.fx.trueHitDmg && !effect.fx.indepTruePerSec && !effect.fx.indepMagicPerSec && !effect.fx.poisonTruePerSec).map(effect=>({name:'普攻附加 '+effect.src, ...procProbability(fxAt(effect.fx.onHitChance==null?1:effect.fx.onHitChance,effect.lvl)), dmg:fxAt(effect.fx.onHitDmg,effect.lvl)})));
      probabilityRows.forEach(effect => {
        const effective = effect.effective==null ? effect.chance : effect.effective;
        const contribution = effect.defense ? '—' : effect.mult ? ((C_ast.avg*(effect.mult-1)+(effect.bonusDmg||0))*effective).toFixed(1) : ((effect.physical?effect.after:effect.dmg)*effective*(effect.physical?(1-physRed)*hit:effect.cleave?(1-(C_dst.mres||0))*hit:effect.trueHit?hit:1)).toFixed(1);
        const tr = document.createElement('tr');
        tr.innerHTML = `<td class="py-1.5 px-3 text-gray-200">${escHtml(effect.name)}</td>
          <td class="py-1.5 px-3">${probabilityHtml(probabilityText(effect.rawChance))}</td>
          <td class="py-1.5 px-3">${effect.defense ? (effect.amount ? '抵銷 '+effect.amount : '閃避') : effect.mult ? effect.mult+' 倍'+(effect.bonusDmg?' ＋ '+effect.bonusDmg+' 固定附加':'') : '+'+effect.dmg}</td>
          <td class="py-1.5 px-3 text-right">${probabilityLink(effective)}</td>
          <td class="py-1.5 px-3 text-right">${contribution}</td>`;
        tb.appendChild(tr);
      });
      if ($('crit-formula')) {
        const orderNote = C_timing==='late' ? '裝備先、技能後' : '技能先、裝備後';
        const streamRuns = [];
        stream.forEach(source => {
          const last = streamRuns[streamRuns.length-1];
          if (last && JSON.stringify(last.source)===JSON.stringify(source)) last.count++;
          else streamRuns.push({source, count:1});
        });
        const streamNames = streamRuns.map(group => (group.source.kind==='crit'?'一擊斬':group.source.kind==='bash'?'狂怒擊':'慢性毒')+' '+formulaSourceName(group)).join(' → ') || '無';
        let lines = [];
        lines.push('各來源先將原始率四捨五入至 5% 級距查 PRD 表，再以長期期望率估算以下相沖結果；不是逐次 PRD 模擬：');
        lines.push('　都沒中 → 普通傷害');
        lines.push('　只中一擊斬 → 倍率紅字（無暈）');
        lines.push('　只中狂怒擊 → 普攻＋附加＋暈眩');
        lines.push('　兩個都中 → 才看取得順序：一擊斬在前則兩者都算；一擊斬在後則狂怒擊被蓋掉（無附加）');
        lines.push('本局順序（'+orderNote+'）：'+streamNames);
        lines.push(critMultiplierFormula(cex));
        if (crits.length) {
          const groups = groupFormulaSources(cex.rows.map((source, index) => ({...source, index})), critFormulaKey);
          const terms = groups.map(group => {
            const runs = [];
            group.entries.forEach(source => {
              const last = runs[runs.length-1];
              if (last && last.index+last.count===source.index) last.count++;
              else runs.push({index:source.index, count:1});
            });
            const chance = (group.source.chance*100).toFixed(1)+'%';
            const contributions = runs.map(run => {
              const union = run.count>1 ? '(1−(1−'+chance+')^'+run.count+')' : chance;
              return union+' × '+critMissFormula(crits.slice(run.index+run.count));
            });
            const effective = group.entries.reduce((total, source) => total+source.effective, 0);
            return '　'+formulaSourceName(group)+' 原始 '+probabilityText(group.source.rawChance)+'：有效率'+(group.count>1?'合計':'')+' = '+contributions.join(' ＋ ')+' = 有效 '+(effective*100).toFixed(4)+'% → ×'+group.source.mult+(group.source.bonusDmg?' ＋ '+group.source.bonusDmg+' 固定附加（不乘倍率，護甲減傷前）':'');
          });
          lines.push('未暴擊率 = '+critMissFormula(crits)+' = 未爆 '+((cex.none||0)*100).toFixed(4)+'%');
          lines.push('任一擊斬率 = 1 − 未暴擊率 = '+(cex.chance*100).toFixed(4)+'%');
          lines = lines.concat(terms);
        }
        if (!bashes.length) {
          lines.push('狂怒擊期望附加 = 0');
        } else {
          groupFormulaSources(bashes, source => JSON.stringify([source.name, source.rawChance, source.chance, source.dmg])).forEach(group => {
            const source = group.source;
            const effective = group.entries.reduce((total, entry) => total+entry.effective, 0);
            const terms = group.entries.map(entry => (entry.chance*100).toFixed(1)+'% × (1−後續一擊斬聯集 '+((entry.cover||0)*100).toFixed(1)+'%)');
            lines.push(formulaSourceName(group)+' 單源 '+probabilityText(source.rawChance)+'；有效率'+(group.count>1?'合計':'')+' = '+terms.join(' ＋ ')+' = 有效 '+(effective*100).toFixed(4)+'%　期望 +'+(source.dmg*effective).toFixed(1));
            group.entries.forEach((entry, index) => {
              const later = groupFormulaSources(entry.laterCrits||[], critFormulaKey).map(formulaSourceName).join('、') || '無（後面沒有一擊斬，不會被蓋）';
              const earlier = groupFormulaSources(entry.earlierCrits||[], critFormulaKey).map(formulaSourceName).join('、') || '無';
              lines.push('　'+(group.count>1?'第'+(index+1)+'件：':'')+'與前面的一擊斬（'+earlier+'）同時 → 狂怒有效；與後面的一擊斬（'+later+'）同時 → 狂怒無傷害');
            });
          });
        }
        {
          const critP = cex.chance||0;
          if (!orbSources.length) {
            lines.push('法球 = 無（凍雲／昇龍亂舞）');
          } else {
            lines.push('法球：一擊斬永遠蓋法球（優先度 一擊斬＞狂怒＞法球），先買凍雲或先買長船結果相同，重撿無效');
            lines.push('有效發動率 = (1 − 爆擊有效 '+ (critP*100).toFixed(1)+'%) × 法球 PRD 期望率'+(lsCoverOrb?'；本局被吸血蓋過':''));
            const forced = forcedOrb(orbSources);
            if (forced) lines.push(forced.name+'優先覆蓋凍雲寒冰暴，不受裝備順序或手動法球選擇影響');
            orbSources.forEach(source => {
              const actual = source===orb ? source.chance * (1-critP) : 0;
              const mark = source===orb ? ' ←使用中' : lsCoverOrb ? '（被吸血蓋過）' : forced && (forced.overrides||[]).includes(source.id) ? '（被'+forced.name+'覆蓋）' : '（未選用）';
              lines.push('　'+source.name+' '+probabilityText(source.rawChance)+' ×主目標 '+source.dmg+' → 有效 '+(actual*100).toFixed(1)+'%  單下期望 '+(actual*source.dmg).toFixed(1)+mark);
            });
            lines.push('例：凍雲原始 7.8% → 期望 10.0%；長船原始 25% → 期望 24.9%；法球有效率 = (1−24.9%)×10.0% = 7.51%（顯示 7.5%，不再次查表）');
            lines.push(forced ? '本局法球由技能覆蓋規則決定，不可切換；敵方魔免則法球無傷害' : '雙物品法球不能同時發動，用數字鍵切換；敵方魔免則法球無傷害');
          }
        }
        if (shenxiExcluded) lines.push('遠戰狀態（含開大變身）：神息粉碎波不計傷害，神息的攻擊力、力量與敏捷仍生效；其他粉碎波來源不受此限制');
        if (!cleaves.length) {
          lines.push('粉碎波期望 = 0（無可生效的粉碎波來源）');
        } else {
          lines.push('粉碎波互不相沖，各源獨立骰，可同時中；吃魔抗、無視魔免、不被一擊斬壓掉');
          groupFormulaSources(cleaves, source => JSON.stringify([source.name, source.rawChance, source.chance, source.dmg])).forEach(group => {
            const source = group.source;
            lines.push('　'+formulaSourceName(group)+' '+probabilityText(source.rawChance)+' × '+source.dmg+(group.count>1?' × '+group.count:'')+' = 單下期望 '+(source.chance*source.dmg*group.count).toFixed(1));
          });
          lines.push('粉碎波合計 '+cleaveE.toFixed(1)+' × (1−魔抗 '+(((C_dst.mres||0)*100).toFixed(1))+'%) × 命中 '+(hit*100).toFixed(1)+'%');
        }
        physicalHitPack.list.forEach(effect => {
          lines.push(effect.name+' 獨立物理附加：'+probabilityText(effect.rawChance)+' × 當前總攻擊 '+C_ast.avg.toFixed(1)+' 的'+(effect.pct*100).toFixed(1)+'% = 減傷前期望 '+(effect.chance*effect.dmg).toFixed(1)+'；不乘暴擊、不受法球或吸血覆蓋，獨立吃格擋、護甲與命中');
        });
        $('crit-formula').innerHTML = probabilityDetailsHtml(lines.join('\n'));
      }
      $('formula-log-1').textContent = '三圍與裝備數值以 11.2B 資料站為準；資料站未列白字骰時用 20–26。BAT 預設 1.80（相沖表）。';
      $('formula-log-2').textContent = '所有事件來源先查 PRD 表取長期期望率，再估算相沖。兩個都中時才看取得順序：一擊斬A→狂怒→一擊斬B，與A同時狂怒有效，與B同時狂怒被蓋。';
      $('formula-log-3').textContent = '粉碎波（神息／赤炎之怒／雷霆刃／血刃亂舞／炎龍）互不相沖，各骰各算，吃魔抗、無視魔免；神息粉碎波僅近戰英雄生效，近戰持三把可同時中；義龍 T 火龍化身、長宗 T 鬼若子生效時視為遠攻，不計神息粉碎波但保留其他屬性。暴擊抑制法球但不壓粉碎波。';
      $('formula-log-4').textContent = '物理減傷 = 0.06A/(1+0.06|A|)；力 +25HP、+0.05回血；智 +12MP；回魔 = (智慧×0.06＋0.01)×(1＋Σ物品回魔加成%)；敏 +0.3甲、+2%攻速；主屬每點 +1 攻擊。慢性毒（河豚毒／梅鶯毒／蠱惑術／撕裂傷口／雷鳴豪槍）係每秒真實傷害：不乘 APS、不吃護甲格擋，通常不被暴擊／吸血／武器法球壓掉；西國無雙、松姬 W 癱瘓之矛或立花闇千代 W 寒霜刃生效時，覆蓋自身慢性毒傷害；其他獨立真傷不受影響。同組只計最後取得／學習的一個。';

      const itemBits = groupFormulaSources(C_items.filter(Boolean), item => item.id||item.name).map(group => {
        const item = group.source;
        return formulaSourceName(group)+(group.count>1?' 每件':'')+' 金'+(item.price||0)+(item.base?(' 基底'+item.base):'')+' 攻+'+(item.dmg||0)+(item.ias?(' 攻速+'+item.ias+'%'):'')+(item.critChance?(' 一擊斬'):'')+(item.blockAmt?(' 格擋'):'');
      }).join('；') || '無裝備';
      const critBits = groupFormulaSources(crits, critFormulaKey).map(group => formulaSourceName(group)+' '+probabilityText(group.source.rawChance)+'×'+group.source.mult).join('；') || '無一擊斬';
      const bashBits = groupFormulaSources(bashes, source => JSON.stringify([source.name, source.rawChance, source.chance, source.dmg])).map(group => formulaSourceName(group)+' '+probabilityText(group.source.rawChance)+' +'+group.source.dmg).join('；') || '無狂怒擊';
      const skillBits = (C_bon.notes||[]).map(n => n.src+' → '+n.stat+' +'+n.v).join('；') || '無額外技能加成';
      if ($('res-total-tip')) $('res-total-tip').textContent =
        '最終 DPS = 物理 + 魔法 + 慢性毒每秒真傷\n= ('+physAfter.toFixed(1)+' 物理 + '+magicAfter.toFixed(1)+' 法球) ÷ '+C_ast.cd.toFixed(2)+'s + 毒 '+dpsPoison.toFixed(1)+'\n裝備：'+itemBits+'\n技能：'+skillBits;
      if ($('res-phys-tip')) $('res-phys-tip').textContent =
        '物理 DPS = 單下實傷 ÷ 間隔\n單下 = 均攻 '+C_ast.avg.toFixed(1)+' × 暴擊 '+cex.mult.toFixed(3)+' + 一擊斬固定附加 '+cex.bonusDmg.toFixed(2)+'（不乘倍率，護甲減傷前） + 狂怒 '+bashE.toFixed(1)+' + 真實 '+trueE.toFixed(1)+' + 普攻附加 '+onHitE.toFixed(1)+' + 獨立物理 '+physicalHitPack.e.toFixed(1)+'（不乘暴擊，獨立格擋）\n格擋後 '+blockedHit.dmg.toFixed(1)+(blockedHit.notes.length?('（'+blockedHit.notes.join('；')+'）'):'')+'\n再 × 命中 '+(hit*100).toFixed(1)+'% × (1-護甲減傷 '+(physRed*100).toFixed(1)+'%)\n一擊斬：'+critBits+'\n狂怒擊：'+bashBits;
      if ($('res-magic-tip')) $('res-magic-tip').textContent =
        (orb||cleaves.length ? ((orb?(orb.name+' '+probabilityText(orb.rawChance)+'×'+orbDmg+'（暴擊抑制）\n'):'無法球\n')+'粉碎波：'+(groupFormulaSources(cleaves, source => JSON.stringify([source.name, source.rawChance, source.chance, source.dmg])).map(group=>formulaSourceName(group)+' '+probabilityText(group.source.rawChance)+'×'+group.source.dmg).join('；')||'無')+'\n單下魔法實傷 '+magicAfter.toFixed(1)+'（已×魔抗×命中，不相沖）') : '無法球／粉碎波。此欄不是裝備攻擊力。');
      if ($('res-true-tip')) $('res-true-tip').textContent =
        '真傷欄 = 慢性毒 '+poisonPack.dps.toFixed(1)+poisonNote+' + 獨立每秒 '+(dots.truePerSec).toFixed(1)+' + 每擊真傷×命中×APS '+dots.trueHitDps.toFixed(1)+' = '+dpsPoison.toFixed(1)+'\n慢性毒同組只計最後一個'+(poisonPack.src?('：'+poisonPack.src.name):'（無）')+(poisonNote?'\n被覆蓋的毒來源：'+poisonPack.list.map(source=>source.name).join('／'):'')+'。平手疾病／最上毒氣係獨立每秒真傷，可同慢性毒疊。稻姬蠍毒按命中、不吃護甲。唔計入魔法欄。';
      if ($('res-ls-tip')) $('res-ls-tip').textContent =
        'HPS = 物理單下實傷 '+physAfter.toFixed(1)+' × 吸血 '+(ls*100).toFixed(0)+'% × APS '+C_ast.aps.toFixed(2)+'\n護甲減傷 '+(physRed*100).toFixed(1)+'% 已計入\n來源：'+(groupFormulaSources(C_items.filter(item=>item && item.lifesteal), item=>item.id||item.name).map(group=>formulaSourceName(group)+' '+(group.source.lifesteal*100)+'%（取最高，不累加）').join('；')||'無');

      ['dps-pipeline','res-phys-tip','res-magic-tip'].forEach(id => {
        const element = $(id);
        if (element) element.innerHTML = probabilityDetailsHtml(element.textContent);
      });
      const badges = $('status-badges');
      const warns = [];
      const critItems = C_items.filter(Boolean).filter(it => it.critChance>0);
      if (C_ah.passiveBaseType==='crit' && critItems.length) warns.push('英雄一擊斬 + 裝備一擊斬同時存在（高傷覆蓋）');
      if (C_ah.passiveBaseType==='bash' && C_items.some(it => it && it.bashChance)) warns.push('英雄狂怒擊與裝備狂怒擊並存');
      if (critItems.filter(it => it.name.includes('長船')).length>1) warns.push('多把長船：獨立判定');
      badges.innerHTML = (warns.length? warns : ['無相沖警告']).map(w =>
        `<span class="px-2 py-0.5 rounded border ${warns.length?'border-amber-500/40 text-amber-200 bg-amber-950/40':'border-emerald-700/40 text-emerald-300 bg-emerald-950/30'}">${w}</span>`
      ).join('');
      refreshSmartSearch();
      saveSetup();
    }

    function onHeroChange(){ updateAll(); }

    const heroRankingUi = {
      open:false, level:1, ratio:2, heroId:null, result:null,
      cache:new Map(), job:null, returnFocus:null, bodyOverflow:'', background:[]
    };
    function cancelHeroRankingJob(){
      if (heroRankingUi.job) clearTimeout(heroRankingUi.job.timer);
      heroRankingUi.job = null;
    }
    function openHeroRanking(){
      if (heroRankingUi.open) return;
      const modal = $('hero-ranking-modal');
      heroRankingUi.returnFocus = document.activeElement;
      heroRankingUi.bodyOverflow = document.body.style.overflow;
      heroRankingUi.background = Array.from(document.body.children).filter(element => element!==modal).map(element => ({element, inert:element.inert}));
      heroRankingUi.background.forEach(({element}) => { element.inert = true; });
      document.body.style.overflow = 'hidden';
      heroRankingUi.open = true;
      heroRankingUi.level = 1;
      heroRankingUi.heroId = null;
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
      requestHeroRanking();
      $('hero-ranking-close').focus();
    }
    function closeHeroRanking(){
      if (!heroRankingUi.open) return;
      cancelHeroRankingJob();
      heroRankingUi.open = false;
      $('hero-ranking-modal').classList.add('hidden');
      $('hero-ranking-modal').setAttribute('aria-hidden', 'true');
      $('hero-ranking-content').setAttribute('aria-busy', 'false');
      heroRankingUi.background.forEach(({element, inert}) => { element.inert = inert; });
      heroRankingUi.background = [];
      document.body.style.overflow = heroRankingUi.bodyOverflow;
      if (heroRankingUi.returnFocus?.isConnected) heroRankingUi.returnFocus.focus({preventScroll:true});
    }
    function setHeroRankingLevel(level){
      if (!heroRankingUi.open || ![1,35].includes(level) || heroRankingUi.level===level) return;
      heroRankingUi.level = level;
      requestHeroRanking();
    }
    function requestHeroRanking(){
      if (!heroRankingUi.open) return;
      cancelHeroRankingJob();
      const level = heroRankingUi.level, ratio = agiIasRatio;
      const key = level+':'+ratio;
      heroRankingUi.ratio = ratio;
      heroRankingUi.result = null;
      $('hero-ranking-condition').textContent = level+' 級 · 每點敏捷攻速 +'+ratio+'% · '+Object.keys(HEROES).length+' 位英雄';
      [1,35].forEach(value => {
        const button = $('hero-ranking-level-'+value);
        button.setAttribute('aria-pressed', String(value===level));
        button.classList.toggle('focus-chip-on', value===level);
      });
      $('hero-ranking-back').classList.toggle('hidden', !heroRankingUi.heroId);
      $('hero-ranking-retry').classList.add('hidden');
      $('hero-ranking-summary').classList.add('hidden');
      const content = $('hero-ranking-content');
      content.innerHTML = '';
      content.scrollTop = 0;
      content.scrollLeft = 0;
      const cached = heroRankingUi.cache.get(key);
      if (cached) {
        heroRankingUi.result = cached;
        content.setAttribute('aria-busy', 'false');
        renderHeroRanking();
        return;
      }
      content.setAttribute('aria-busy', 'true');
      const calculator = createHeroRankingCalculator(level, ratio);
      const job = {timer:null};
      heroRankingUi.job = job;
      $('hero-ranking-status').textContent = '計算中：0 / '+calculator.total+' 組（0%）';
      const run = () => {
        if (!heroRankingUi.open || heroRankingUi.job!==job) return;
        try {
          const progress = calculator.step(8);
          $('hero-ranking-status').textContent = '計算中：'+progress.completed+' / '+progress.total+' 組（'+Math.floor(progress.completed/progress.total*100)+'%）';
          if (progress.done) {
            heroRankingUi.cache.set(key, progress);
            heroRankingUi.result = progress;
            heroRankingUi.job = null;
            content.setAttribute('aria-busy', 'false');
            renderHeroRanking();
          } else job.timer = setTimeout(run, 0);
        } catch (error) {
          heroRankingUi.job = null;
          content.setAttribute('aria-busy', 'false');
          $('hero-ranking-status').textContent = '計算失敗：'+error.message;
          $('hero-ranking-retry').classList.remove('hidden');
        }
      };
      job.timer = setTimeout(run, 0);
    }
    function heroRankingRecord(row){
      return row.wins+' 勝 '+row.draws+' 平 '+row.losses+' 負';
    }
    function heroRankingNumber(value, digits=1){
      return Number.isFinite(value) ? value.toFixed(digits) : '—';
    }
    function renderHeroRanking(){
      const result = heroRankingUi.result;
      if (!heroRankingUi.open || !result) return;
      const content = $('hero-ranking-content');
      const summary = $('hero-ranking-summary');
      const row = result.rows.find(entry => entry.hero.id===heroRankingUi.heroId);
      $('hero-ranking-status').textContent = '已完成 '+result.total.toLocaleString()+' 組 · '+result.rows.length+' 位英雄 · 每人 '+(result.rows.length-1)+' 場';
      $('hero-ranking-back').classList.toggle('hidden', !row);
      summary.classList.toggle('hidden', !row);
      if (row) {
        const stats = row.stats;
        summary.innerHTML = '<h3 id="hero-ranking-detail-title" tabindex="-1" class="text-sm font-semibold text-amber-200">'+escHtml(row.hero.name)+' · 第 '+row.rank+' 名 · '+heroRankingRecord(row)+'</h3>'+
          '<p class="mt-1 text-gray-300 leading-relaxed">'+escHtml(row.hero.faction)+' · 力量 '+stats.str+'／敏捷 '+stats.agi+'／智慧 '+stats.int+' · 生命 '+heroRankingNumber(stats.hp)+' · 護甲 '+heroRankingNumber(stats.armor,2)+' · 平均攻擊 '+heroRankingNumber(stats.avg)+' · 每秒攻擊 '+heroRankingNumber(stats.aps,2)+' · 回血 '+heroRankingNumber(stats.hpRegen,2)+'/秒 · 魔抗 '+heroRankingNumber(stats.mres*100,0)+'%</p>';
        const opponents = new Map(row.matches.map(match => [match.opponentId, match]));
        const body = result.rows.filter(entry => entry.hero.id!==row.hero.id).map(opponent => {
          const match = opponents.get(opponent.hero.id);
          const outcome = {win:'勝', loss:'負', draw:'平（同歸於盡）', stalemate:'平（雙方打不死）'}[match.outcome];
          const color = match.outcome==='win' ? 'text-emerald-300' : match.outcome==='loss' ? 'text-red-300' : 'text-gray-300';
          return '<tr><td>'+opponent.rank+'</td><th scope="row" class="hero-ranking-name">'+escHtml(opponent.hero.name)+'</th><td class="'+color+'">'+outcome+'</td><td>'+heroRankingNumber(match.time,2)+'</td><td>'+heroRankingNumber(match.hp)+'</td><td>'+heroRankingNumber(match.opponentHp)+'</td><td>'+heroRankingNumber(match.dps,2)+'</td><td>'+heroRankingNumber(match.opponentDps,2)+'</td></tr>';
        }).join('');
        content.innerHTML = '<table class="hero-ranking-table hero-ranking-matchups"><caption class="sr-only">'+escHtml(row.hero.name)+' 對戰明細，依對手排名排列</caption><thead><tr><th scope="col">對手名次</th><th scope="col">對手</th><th scope="col">勝負</th><th scope="col">結束秒數</th><th scope="col">自己剩血</th><th scope="col">對手剩血</th><th scope="col">自己 DPS</th><th scope="col">對手 DPS</th></tr></thead><tbody>'+body+'</tbody></table>';
      } else {
        const body = result.rows.map(entry => '<tr><td>'+entry.rank+'</td><th scope="row" class="hero-ranking-name"><button type="button" data-ranking-hero="'+escHtml(entry.hero.id)+'">'+escHtml(entry.hero.name)+'</button></th><td>'+escHtml(entry.hero.faction)+'</td><td class="font-mono-num">'+heroRankingRecord(entry)+'</td></tr>').join('');
        content.innerHTML = '<table class="hero-ranking-table"><caption class="sr-only">'+result.level+' 級空裝英雄勝平負排名</caption><thead><tr><th scope="col">名次</th><th scope="col">英雄（點擊查看對戰）</th><th scope="col">陣營</th><th scope="col">戰績</th></tr></thead><tbody>'+body+'</tbody></table>';
      }
      content.scrollTop = 0;
      content.scrollLeft = 0;
    }
    function showHeroRankingDetail(heroId){
      if (!heroRankingUi.open || !heroRankingUi.result?.rows.some(row => row.hero.id===heroId)) return;
      heroRankingUi.heroId = heroId;
      renderHeroRanking();
      $('hero-ranking-detail-title').focus();
    }
    function backToHeroRanking(){
      if (!heroRankingUi.open) return;
      const heroId = heroRankingUi.heroId;
      heroRankingUi.heroId = null;
      $('hero-ranking-back').classList.add('hidden');
      renderHeroRanking();
      const button = Array.from($('hero-ranking-content').querySelectorAll('[data-ranking-hero]')).find(element => element.dataset.rankingHero===heroId);
      (button || $('hero-ranking-level-'+heroRankingUi.level)).focus({preventScroll:true});
    }
    function initHeroRanking(){
      const modal = $('hero-ranking-modal');
      $('hero-ranking-content').addEventListener('click', event => {
        const button = event.target.closest('[data-ranking-hero]');
        if (button) showHeroRankingDetail(button.dataset.rankingHero);
      });
      document.addEventListener('keydown', event => {
        if (!heroRankingUi.open) return;
        if (event.key==='Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeHeroRanking();
        } else if (event.key==='Tab') {
          const focusable = Array.from(modal.querySelectorAll('button:not(:disabled), [tabindex="0"]')).filter(element => element.getClientRects().length);
          const first = focusable[0], last = focusable[focusable.length-1];
          const active = document.activeElement;
          if (event.shiftKey && (active===first || !focusable.includes(active))) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && (active===last || !focusable.includes(active))) {
            event.preventDefault();
            first.focus();
          }
        }
      }, true);
      document.addEventListener('focusin', event => {
        if (heroRankingUi.open && !modal.contains(event.target)) $('hero-ranking-close').focus();
      });
    }
    document.addEventListener('DOMContentLoaded', initHeroRanking);
    document.addEventListener('DOMContentLoaded', () => {
      if (!loadSetup()) {
        state.attacker.heroId = defaultHero('織田軍', '本多忠勝');
        state.defender.heroId = defaultHero('聯合軍', '真田幸村');
        state.attacker.slots = DEFAULT_LOADOUT.slice();
        state.defender.slots = DEFAULT_LOADOUT.slice();
        state.attacker.hidden = [false,false,false,false,false,false];
        state.defender.hidden = [false,false,false,false,false,false];
      }
      renderPrdReference();
      $('hero-search').addEventListener('input', renderHeroModal);
      if ($('item-search')) $('item-search').addEventListener('input', renderItemModal);
      pushLoadout(['attacker','defender']);
      updateAll();
    });
