const EquipmentOptimizer = (() => {
  const point = value => [value, value];
  const add = (...ranges) => ranges.reduce((total, range) => [total[0]+range[0], total[1]+range[1]], [0,0]);
  const multiply = (left, right) => {
    const values = [left[0]*right[0], left[0]*right[1], left[1]*right[0], left[1]*right[1]];
    return [Math.min(...values), Math.max(...values)];
  };
  const scale = (range, value) => multiply(range, point(value));
  const margin = value => 1e-8 * Math.max(1, Math.abs(value));
  const compareIds = (left, right) => {
    const leftKey = left.map(id => id || '').join('|');
    const rightKey = right.map(id => id || '').join('|');
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
  };
  const better = (candidate, current) => !current || candidate.score > current.score ||
    (candidate.score === current.score && (candidate.cost < current.cost ||
      (candidate.cost === current.cost && compareIds(candidate.slots, current.slots) < 0)));
  const plain = item => !item || !['critChance','bashChance','poisonTruePerSec','isOrb','orbDmg','orbMagic','orbAoe','commandAura','spellRed','blockAmt'].some(key => item[key]);
  const blankItem = () => ({dmg:0,str:0,agi:0,intel:0,all:0,ias:0,armor:0,hp:0,magicRes:0});
  const sumMetrics = {
    dmg:item => item.dmg||0, str:item => (item.str||0)+(item.all||0),
    agi:item => (item.agi||0)+(item.all||0), intel:item => (item.intel||0)+(item.all||0),
    ias:item => item.ias||0, armor:item => item.armor||0, magicRes:item => item.magicRes||0,
    bash:item => prdRate(item.bashChance||0)*(item.bashDmg||0),
    cleave:item => prdRate(item.cleaveChance==null?1:item.cleaveChance)*(item.cleaveDmg||0)
  };
  const orbValue = item => prdRate(item.orbChance==null ? 1 : item.orbChance) * itemOrbDamage(item);

  function create(request){
    const context = request.context;
    const side = request.side;
    const catalog = request.catalog.filter(item => item && Number.isFinite(item.price) && item.price>0);
    const byId = Object.fromEntries(catalog.map(item => [item.id,item]));
    const locked = request.locked.slice();
    const hidden = request.hidden.map((value,index) => locked[index] && !!value);
    const initial = request.slots.map((id,index) => locked[index] ? id : null);
    const open = initial.map((id,index) => index).filter(index => !locked[index]);
    const budget = Math.max(0, request.budget);
    const top = Math.max(1, Math.min(catalog.length, Math.round(request.top)||70));
    const itemsOf = slots => slots.map((id,index) => hidden[index] ? null : (byId[id]||null));
    const score = slots => side==='attacker'
      ? evaluateCombatDps(context, itemsOf(slots), request.opponentItems)
      : -evaluateCombatDps(context, request.opponentItems, itemsOf(slots));
    const costOf = slots => open.reduce((total,index) => total+(byId[slots[index]]?.price||0),0);
    let best = null, evaluations = 0, visited = 0, phase = 'quick', done = false;
    const summaryCache = new Map();
    const comparable = catalog.filter(item => item.price<=budget);
    const primaryKey = context.attacker?.primaryAttr==='int' ? 'intel' : context.attacker?.primaryAttr;
    const overriddenOrbs = new Set((context.attackerBonuses?.list||[]).flatMap(effect=>effect.fx.orbOverrides||[]));
    const effectSignature = item => side==='attacker'
      ? [(item[primaryKey]||0)+(item.all||0),(item.agi||0)+(item.all||0),overriddenOrbs.has(item.id)?item.id:'',...['dmg','ias','commandAura','lifesteal','critChance','critMult','bashChance','bashDmg','poisonTruePerSec','isOrb','orbDmg','orbMagic','orbAoe','orbChance','cleaveDmg','cleaveChance'].map(key => item[key]||0)]
      : [context.defender ? (item.agi||0)+(item.all||0) : 0,...(context.defender ? ['armor','evasion','magicRes','spellRed'] : []).map(key => item[key]||0),item.blockAmt||0,item.blockChance||0];
    const emptySignature=JSON.stringify(effectSignature({}));
    const aliases = new Map();
    comparable.forEach(item => {
      const signature = JSON.stringify(effectSignature(item));
      if (signature===emptySignature) return;
      const previous = aliases.get(signature);
      if (!previous || item.price<previous.price || (item.price===previous.price && item.id<previous.id)) aliases.set(signature,item);
    });
    const choices = Array.from(aliases.values()).sort((left,right) => left.price-right.price || (left.id<right.id ? -1 : 1));
    const safeCatalog = catalog.concat(request.opponentItems.filter(Boolean)).every(item => Object.values(sumMetrics).every(metric => Number.isFinite(metric(item)) && metric(item)>=0) &&
      ['critChance','bashChance','blockChance'].every(key => (item[key]||0)>=0 && (item[key]||0)<=1) &&
      ['critMult','bashDmg','poisonTruePerSec','blockAmt','commandAura','spellRed'].every(key => Number.isFinite(item[key]||0) && (item[key]||0)>=0) &&
      (!item.critChance || item.critMult>=1) && orbValue(item)>=0 && Number.isFinite(orbValue(item)));
    function consider(slots){
      const cost = costOf(slots);
      if (cost>budget || slots.some((id,index) => locked[index] ? id!==initial[index] : id && !byId[id])) return null;
      const value = score(slots);
      evaluations++;
      if (!Number.isFinite(value)) throw new Error('裝備組合的 DPS 不是有效數值');
      const candidate = {slots:slots.slice(),cost,score:value};
      if (better(candidate,best)) best=candidate;
      return candidate;
    }
    function summary(remaining,gold){
      const key = remaining+':'+gold;
      if (summaryCache.has(key)) return summaryCache.get(key);
      const available = remaining ? choices.filter(item => item.price<=gold) : [];
      const result = {count:available.length ? remaining : 0};
      Object.entries(sumMetrics).forEach(([name,metric]) => {
        let maximum=0, ratio=0;
        available.forEach(item => { const value=metric(item); maximum=Math.max(maximum,value); ratio=Math.max(ratio,value/item.price); });
        result[name] = Math.min(remaining*maximum, gold*ratio);
      });
      for (const key of ['critChance','critMult','blockChance','blockAmt','commandAura','spellRed','poisonTruePerSec']) {
        result[key]=Math.max(0,...available.map(item => key==='critChance' || key==='blockChance' ? prdRate(item[key]||0) : item[key]||0));
      }
      result.orb=Math.max(0,...available.map(orbValue));
      if (summaryCache.size>4096) summaryCache.clear();
      summaryCache.set(key,result);
      return result;
    }
    function statRanges(hero,level,items,bonuses,opponent,extension){
      const current=heroStats(hero,level,items,0,bonuses,opponent,context.agilityRatio);
      if (!extension.count) return {avg:point(current.avg),aps:point(current.aps),armor:point(current.armor),eva:point(current.eva),magic:point(1-current.mres)};
      const extra=blankItem();
      ['dmg','str','agi','intel','ias','armor','magicRes'].forEach(key => { extra[key]=extension[key]+margin(extension[key]); });
      const upper=heroStats(hero,level,items.concat(extra),0,bonuses,opponent,context.agilityRatio);
      const auraMax=Math.max(extension.commandAura,...items.filter(Boolean).map(item => item.commandAura||0),0);
      const auraRange=scale([0,auraMax],current.white);
      const rawMagic=(hero.baseMagicRes||0)+(bonuses.magicRes||0)+items.reduce((total,item) => total+(item?.magicRes||0),0);
      const spellMax=Math.max(extension.spellRed,...items.filter(Boolean).map(item => item.spellRed||0),0);
      return {
        avg:add([Math.min(current.avg-current.auraAdd,upper.avg-upper.auraAdd),Math.max(current.avg-current.auraAdd,upper.avg-upper.auraAdd)],auraRange),
        aps:[Math.min(current.aps,upper.aps),Math.max(current.aps,upper.aps)],
        armor:[Math.min(current.armor,upper.armor),Math.max(current.armor,upper.armor)],
        eva:[current.eva,Math.max(current.eva,...choices.filter(item => item.price<=budget).map(item => prdRate(item.evasion||0)))],
        magic:multiply([1-rawMagic-extension.magicRes-margin(extension.magicRes),1-rawMagic],[1-spellMax,1])
      };
    }
    function damageBound(slots,depth,gold){
      if (!safeCatalog || !context.attacker || context.agilityRatio<0) return Infinity;
      const future=summary(open.length-depth,gold);
      if (!future.count) return score(slots);
      const mine=itemsOf(slots);
      const attackItems=side==='attacker' ? mine : request.opponentItems;
      const defenseItems=side==='defender' ? mine : request.opponentItems;
      const noFuture={count:0};
      const attackFuture=side==='attacker' ? future : noFuture;
      const defenseFuture=side==='defender' ? future : noFuture;
      const attackBon=context.attackerBonuses, defenseBon=context.defenderBonuses;
      const attack=statRanges(context.attacker,context.attackerLevel,attackItems,attackBon,defenseBon,attackFuture);
      const defense=context.defender ? statRanges(context.defender,context.defenderLevel,defenseItems,defenseBon,attackBon,defenseFuture) : {
        armor:point(context.dummy.armor),eva:point(context.dummy.eva),magic:point(1-context.dummy.mres)
      };
      const stream=acquireStream(context.attacker,attackItems,0,context.attackerTiming,attackBon.list);
      const crits=stream.filter(effect => effect.kind==='crit');
      const crit=expectedCritMult(crits);
      if (crits.some(effect => effect.chance<0 || effect.chance>1 || effect.mult<1) ||
        stream.some(effect => effect.kind==='bash' && (effect.chance<0 || effect.chance>1 || effect.dmg<0)) ||
        (attackBon.attackBasePct||0)<-1 || attack.avg[0]<0 || attack.aps[0]<0) return Infinity;
      let critRange=point(crit.mult),critBonusRange=point(crit.bonusDmg),bashRange=point(expectedBash(stream).e);
      const poisonPack=pickChronicPoison(stream,attackBon.list);
      let poisonRange=point(poisonPack.dps);
      let orbRange;
      const orbs=collectOrbSources(attackItems,attackBon.list);
      if (attackFuture.count){
        const optimistic=crits.concat(Array.from({length:attackFuture.count},() => ({chance:attackFuture.critChance,mult:Math.max(1,attackFuture.critMult)}))).sort((left,right) => left.mult-right.mult);
        critRange=[1,expectedCritMult(optimistic).mult];
        critBonusRange=[0,crits.reduce((total,effect) => total+effect.chance*(effect.bonusDmg||0),0)];
        bashRange=[0,stream.filter(effect => effect.kind==='bash').reduce((total,effect) => total+effect.chance*effect.dmg,0)+attackFuture.bash];
        poisonRange=poisonPack.suppressedBy ? point(0) : [0,Math.max(attackFuture.poisonTruePerSec,...stream.filter(effect => effect.kind==='poison').map(effect => effect.dps),0)];
        orbRange=[0,Math.max(attackFuture.orb,...orbs.map(effect => effect.chance*effect.dmg),0)*(1-crit.chance)];
      } else {
        const stats=heroStats(context.attacker,context.attackerLevel,attackItems,0,attackBon,defenseBon,context.agilityRatio);
        const orb=stats.ls>0 ? null : pickOrb(orbs,null,context.orbSelection);
        orbRange=point(orb ? orb.chance*orb.dmg*(1-crit.chance) : 0);
      }
      const trueHit=crits.reduce((total,effect) => total+(effect.trueDmg||0)*effect.chance,0);
      const onHit=(attackBon.list||[]).reduce((total,effect) => {
        const fx=effect.fx;
        if (!fx.onHitDmg || fx.trueHitDmg || fx.indepTruePerSec || fx.indepMagicPerSec || fx.poisonTruePerSec) return total;
        return total+prdRate(fxAt(fx.onHitChance==null?1:fx.onHitChance,effect.lvl))*fxAt(fx.onHitDmg,effect.lvl);
      },0);
      const base=add(multiply(attack.avg,critRange),critBonusRange,bashRange,point(trueHit+onHit));
      const packets=collectPhysicalHits(1,attackBon.list);
      if (base[0]<0 || packets.list.some(effect => effect.chance<0 || effect.chance>1 || effect.pct<0)) return Infinity;
      const blocks=(defenseBon?.blockSources||[]).concat(defenseItems.filter(item => item?.blockAmt && item.blockChance).map(item => ({amount:item.blockAmt,chance:prdRate(item.blockChance)})));
      if (blocks.some(effect => effect.amount<0 || effect.chance<0 || effect.chance>1)) return Infinity;
      const blockRange=damage => {
        if (!defenseFuture.count) return [blockPhysicalHit(damage[0],defenseItems,defenseBon,[],context.defenderTiming).dmg,blockPhysicalHit(damage[1],defenseItems,defenseBon,[],context.defenderTiming).dmg];
        const none=blocks.reduce((product,effect) => product*(1-effect.chance),1)*Math.pow(1-defenseFuture.blockChance,defenseFuture.count);
        const amount=Math.max(defenseFuture.blockAmt,...blocks.map(effect => effect.amount),0);
        return [none*damage[0]+(1-none)*Math.max(0,damage[0]-amount),damage[1]];
      };
      let physical=blockRange(base);
      packets.list.forEach(effect => { physical=add(physical,scale(blockRange(scale(attack.avg,effect.pct)),effect.chance)); });
      const armorValues=[armorRed(defense.armor[0]),armorRed(defense.armor[1])];
      if (defense.armor[0]<=0 && defense.armor[1]>=0) armorValues.push(armorRed(0));
      const mitigation=[1-Math.max(...armorValues),1-Math.min(...armorValues)];
      const hit=attackBon.neverMiss ? [1,1] : defense.eva.map(value => 1-Math.max(0,Math.min(0.95,value))).reverse();
      let clones=1;
      (attackBon.list||[]).forEach(effect => { if (effect.fx.cloneAtk) clones+=(fxAt(effect.fx.cloneN||[1],effect.lvl)||1)*fxAt(effect.fx.cloneAtk,effect.lvl); });
      physical=scale(multiply(multiply(multiply(physical,mitigation),hit),attack.aps),clones);
      const cleave=expectedCleave(collectCleaves(attackItems,attackBon.list)).e;
      const magicHit=add(orbRange,[cleave,cleave+(attackFuture.cleave||0)]);
      const dots=collectIndependentDots(attackBon.list,0,1,1);
      const magic=multiply(add(multiply(multiply(magicHit,hit),attack.aps),point(dots.magicPerSec)),defense.magic);
      const damage=add(physical,magic,poisonRange,point(dots.truePerSec),scale(multiply(attack.aps,hit),dots.trueHit));
      if (!damage.every(Number.isFinite)) return Infinity;
      const upper=side==='attacker' ? damage[1] : -damage[0];
      return upper+margin(upper);
    }
    function* run(){
      consider(initial);
      for (const seed of [request.slots,...(request.seeds||[])]) { consider(seed); yield; }
      let greedy=initial.slice(),remaining=budget;
      for (const slot of open){
        const base=score(greedy),ranked=[];
        for (const item of choices){
          if (item.price>remaining) continue;
          greedy[slot]=item.id;
          const candidate=consider(greedy);
          ranked.push({...candidate,id:item.id,price:item.price,cp:(candidate.score-base)/item.price});
          yield;
        }
        greedy[slot]=null;
        ranked.sort((left,right) => right.cp-left.cp || (left.id<right.id ? -1 : 1));
        const pick=ranked.slice(0,top).sort((left,right) => right.score-left.score || left.price-right.price)[0];
        if (pick && pick.score>base){greedy[slot]=pick.id;remaining-=pick.price;}
      }
      let beam=[{slots:initial.slice(),cost:0,score:score(initial)}];
      for (const slot of open){
        const expanded=[];
        for (const parent of beam){
          const ranked=[];
          for (const item of choices){
            if (parent.cost+item.price>budget) continue;
            const slots=parent.slots.slice();slots[slot]=item.id;
            const candidate=consider(slots);
            ranked.push({...candidate,cp:(candidate.score-parent.score)/item.price});
            yield;
          }
          ranked.sort((left,right) => right.cp-left.cp || compareIds(left.slots,right.slots));
          expanded.push(parent,...ranked.slice(0,top));
        }
        expanded.sort((left,right) => right.score-left.score || left.cost-right.cost || compareIds(left.slots,right.slots));
        beam=expanded.slice(0,64);
        yield;
      }
      phase='exact';
      const ordered=choices.slice().sort((left,right) => {
        const leftSlots=initial.slice(),rightSlots=initial.slice();
        if (!open.length) return 0;
        leftSlots[open[0]]=left.id;rightSlots[open[0]]=right.id;
        return score(rightSlots)-score(leftSlots) || left.price-right.price || (left.id<right.id ? -1 : 1);
      });
      const stack=[{slots:initial.slice(),depth:0,cost:0,lastPlain:''}];
      while(stack.length){
        const node=stack.pop();visited++;
        const upper=damageBound(node.slots,node.depth,budget-node.cost);
        if (upper<best.score-margin(best.score)) {yield;continue;}
        consider(node.slots);
        if (node.depth<open.length){
          const slot=open[node.depth];
          for (const item of [null,...ordered].reverse()){
            const price=item?.price||0,id=item?.id||null,isPlain=plain(item);
            if (node.cost+price>budget || (isPlain && (id||'')<node.lastPlain)) continue;
            const slots=node.slots.slice();slots[slot]=id;
            stack.push({slots,depth:node.depth+1,cost:node.cost+price,lastPlain:isPlain ? (id||'') : node.lastPlain});
          }
        }
        yield;
      }
      done=true;phase='optimal';
    }
    const generator=run();
    const started=performance.now();
    return {
      step(milliseconds=8){
        const until=performance.now()+milliseconds;
        do { if (generator.next().done) {done=true;break;} } while(performance.now()<until);
        return this.result();
      },
      result(){return {best,visited,evaluations,phase,done,elapsed:performance.now()-started};},
      bound:damageBound,
      score,
      initial:initial.slice(),
      open:open.slice()
    };
  }
  return {create,better};
})();
