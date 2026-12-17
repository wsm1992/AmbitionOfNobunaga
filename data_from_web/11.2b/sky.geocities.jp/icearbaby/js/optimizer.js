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
  const compareQuality = (left, right) => left.score-right.score ||
    (left.duel?.outcome==='win' && right.duel?.outcome==='win'
      ? right.duel.time-left.duel.time || left.duel.hp-right.duel.hp : 0);
  const compareCandidates = (left, right) => compareQuality(right,left) ||
    left.cost-right.cost || compareIds(left.slots,right.slots);
  const better = (candidate, current) => !current || compareCandidates(candidate,current)<0;
  const equipmentCost = (slots, byId) => slots.reduce((total,id) => total+(byId[id]?.price||0),0);
  const plain = item => !item || !['critChance','bashChance','poisonTruePerSec','isOrb','orbDmg','orbMagic','orbAoe','commandAura','spellRed','blockAmt'].some(key => item[key]);
  const blankItem = () => ({dmg:0,str:0,agi:0,intel:0,all:0,ias:0,armor:0,hp:0,magicRes:0});
  const sumMetrics = {
    dmg:item => item.dmg||0, str:item => (item.str||0)+(item.all||0),
    agi:item => (item.agi||0)+(item.all||0), intel:item => (item.intel||0)+(item.all||0),
    ias:item => item.ias||0, armor:item => item.armor||0, magicRes:item => item.magicRes||0,
    hp:item => item.hp||0, hpRegen:item => item.hpRegen||0,
    bash:item => prdRate(item.bashChance||0)*(item.bashDmg||0),
    cleave:item => prdRate(item.cleaveChance==null?1:item.cleaveChance)*(item.cleaveDmg||0)
  };
  const orbValue = item => prdRate(item.orbChance==null ? 1 : item.orbChance) * itemOrbDamage(item);

  function create(request){
    const objective = request.objective || (request.side==='attacker' ? 'dps' : 'reduction');
    const contexts = request.context;
    const optimizeAttack = objective!=='reduction';
    const context = optimizeAttack ? contexts.outgoing : contexts.incoming;
    const catalog = request.catalog.filter(item => item && Number.isFinite(item.price) && item.price>0);
    const byId = Object.fromEntries(request.catalog.filter(Boolean).map(item => [item.id,item]));
    const locked = request.locked.slice();
    const hidden = request.hidden.map((value,index) => locked[index] && !!value);
    const initial = request.slots.map((id,index) => locked[index] ? id : null);
    const open = initial.map((id,index) => index).filter(index => !locked[index]);
    const budget = Math.max(0, request.budget);
    const top = Math.max(1, Math.min(catalog.length, Math.round(request.top)||70));
    const itemsOf = slots => slots.map((id,index) => hidden[index] ? null : (byId[id]||null));
    const evaluate = slots => evaluateLoadoutObjective(contexts, itemsOf(slots), request.opponentItems, objective);
    const score = slots => evaluate(slots).score;
    const costOf = slots => equipmentCost(slots,byId);
    const lockedCost = costOf(initial);
    if (lockedCost>budget) throw new Error('已鎖定裝備共 '+lockedCost+' 金，超過總預算 '+budget+' 金；請提高預算或解除鎖定');
    let best = null, evaluations = 0, visited = 0, phase = 'quick', done = false;
    const summaryCache = new Map();
    const comparable = catalog.filter(item => item.price<=budget-lockedCost);
    const primaryKey = context.attacker?.primaryAttr==='int' ? 'intel' : context.attacker?.primaryAttr;
    const overriddenOrbs = new Set((context.attackerBonuses?.list||[]).flatMap(effect=>effect.fx.orbOverrides||[]));
    const effectValue = (item, key) => (key==='cleaveDmg' || key==='cleaveChance') && !canApplyItemCleave(item, context.attacker, context.attackerBonuses?.list)
      ? 0 : (key==='orbChance' || key==='cleaveChance') && item[key]==null ? 1 : item[key]||0;
    const effectSignature = item => objective==='duel'
      ? [item.isOrb ? item.id : '',overriddenOrbs.has(item.id)?item.id:'',...['dmg','str','agi','intel','all','ias','armor','hp','hpRegen','evasion','magicRes','spellRed','blockAmt','blockChance','commandAura','lifesteal','critChance','critMult','bashChance','bashDmg','poisonTruePerSec','isOrb','orbDmg','orbMagic','orbAoe','orbChance','cleaveDmg','cleaveChance'].map(key => effectValue(item, key))]
      : optimizeAttack
        ? [(item[primaryKey]||0)+(item.all||0),(item.agi||0)+(item.all||0),item.isOrb ? item.id : '',overriddenOrbs.has(item.id)?item.id:'',...['dmg','ias','commandAura','lifesteal','critChance','critMult','bashChance','bashDmg','poisonTruePerSec','isOrb','orbDmg','orbMagic','orbAoe','orbChance','cleaveDmg','cleaveChance'].map(key => effectValue(item, key))]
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
    const safeCatalog = catalog.concat(itemsOf(initial).filter(Boolean),request.opponentItems.filter(Boolean)).every(item => Object.values(sumMetrics).every(metric => Number.isFinite(metric(item)) && metric(item)>=0) &&
      ['critChance','bashChance','blockChance'].every(key => (item[key]||0)>=0 && (item[key]||0)<=1) &&
      ['critMult','bashDmg','poisonTruePerSec','blockAmt','commandAura','spellRed','lifesteal','evasion'].every(key => Number.isFinite(item[key]||0) && (item[key]||0)>=0) && (item.spellRed||0)<=1 && (item.lifesteal||0)<=1 &&
      (!item.critChance || item.critMult>=1) && orbValue(item)>=0 && Number.isFinite(orbValue(item)));
    function consider(slots){
      const cost = costOf(slots);
      if (cost>budget || slots.some((id,index) => locked[index] ? id!==initial[index] : id && !byId[id])) return null;
      const result = evaluate(slots);
      evaluations++;
      if (!Number.isFinite(result.score)) throw new Error('裝備組合的評分不是有效數值');
      const candidate = {slots:slots.slice(),cost,score:result.score,duel:result.duel};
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
        available.forEach(item => { const value=name==='cleave' && !canApplyItemCleave(item, context.attacker, context.attackerBonuses?.list) ? 0 : metric(item); maximum=Math.max(maximum,value); ratio=Math.max(ratio,value/item.price); });
        result[name] = Math.min(remaining*maximum, gold*ratio);
      });
      for (const key of ['critChance','critMult','blockChance','blockAmt','commandAura','spellRed','poisonTruePerSec','lifesteal']) {
        result[key]=Math.max(0,...available.map(item => key==='critChance' || key==='blockChance' ? prdRate(item[key]||0) : item[key]||0));
      }
      result.orb=Math.max(0,...available.map(orbValue));
      if (summaryCache.size>4096) summaryCache.clear();
      summaryCache.set(key,result);
      return result;
    }
    function statRanges(hero,level,items,bonuses,opponent,extension){
      const current=heroStats(hero,level,items,0,bonuses,opponent,context.agilityRatio);
      if (!extension.count) return {avg:point(current.avg),aps:point(current.aps),armor:point(current.armor),eva:point(current.eva),magic:point(1-current.mres),hp:point(current.hp),regen:point(current.hpRegen),ls:point(current.ls)};
      const extra=blankItem();
      ['dmg','str','agi','intel','ias','armor','magicRes','hp','hpRegen'].forEach(key => { extra[key]=extension[key]+margin(extension[key]); });
      extra.lifesteal=extension.lifesteal;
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
        magic:multiply([1-rawMagic-extension.magicRes-margin(extension.magicRes),1-rawMagic],[1-spellMax,1]),
        hp:[current.hp,upper.hp], regen:[current.hpRegen,upper.hpRegen], ls:[current.ls,Math.max(current.ls,extension.lifesteal)]
      };
    }
    function damageRanges(context, mine, future, optimizeAttack){
      if (!safeCatalog || !context.attacker || context.agilityRatio<0) return null;
      const attackItems=optimizeAttack ? mine : request.opponentItems;
      const defenseItems=optimizeAttack ? request.opponentItems : mine;
      const noFuture={count:0};
      const attackFuture=optimizeAttack ? future : noFuture;
      const defenseFuture=optimizeAttack ? noFuture : future;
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
        (attackBon.attackBasePct||0)<-1 || attack.avg[0]<0 || attack.aps[0]<0) return null;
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
      if (base[0]<0 || packets.list.some(effect => effect.chance<0 || effect.chance>1 || effect.pct<0)) return null;
      const blocks=(defenseBon?.blockSources||[]).concat(defenseItems.filter(item => item?.blockAmt && item.blockChance).map(item => ({amount:item.blockAmt,chance:prdRate(item.blockChance)})));
      if (blocks.some(effect => effect.amount<0 || effect.chance<0 || effect.chance>1)) return null;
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
      if (clones<0) return null;
      const ownerPhysical=multiply(multiply(multiply(physical,mitigation),hit),attack.aps);
      const hps=multiply(ownerPhysical,attack.ls);
      physical=scale(ownerPhysical,clones);
      const cleave=expectedCleave(collectCleaves(attackItems,attackBon.list,context.attacker)).e;
      const magicHit=add(orbRange,[cleave,cleave+(attackFuture.cleave||0)]);
      const dots=collectIndependentDots(attackBon.list,0,1,1);
      const magic=multiply(add(multiply(multiply(magicHit,hit),attack.aps),point(dots.magicPerSec)),defense.magic);
      const damage=add(physical,magic,poisonRange,point(dots.truePerSec),scale(multiply(attack.aps,hit),dots.trueHit));
      if (!damage.every(Number.isFinite)) return null;
      return {damage, hps, attack, defense};
    }
    function damageBound(slots,depth,gold){
      const future=summary(open.length-depth,gold);
      if (!future.count) return score(slots);
      const mine=itemsOf(slots);
      if (objective!=='duel') {
        const range=damageRanges(context,mine,future,optimizeAttack);
        if (!range) return Infinity;
        const upper=optimizeAttack ? range.damage[1] : -range.damage[0];
        return upper+margin(upper);
      }
      const outgoing=damageRanges(contexts.outgoing,mine,future,true);
      const incoming=damageRanges(contexts.incoming,mine,future,false);
      if (!outgoing || !incoming) return Infinity;
      const hp=outgoing.attack.hp[1]+margin(outgoing.attack.hp[1]);
      const opponentHp=incoming.attack.hp[0];
      const referenceHp=contexts.duelReferenceHp??opponentHp;
      const lossMargin=margin(Math.max(Math.abs(incoming.damage[0]),Math.abs(outgoing.attack.regen[1]),Math.abs(outgoing.hps[1])));
      const opponentLossMargin=margin(Math.max(Math.abs(outgoing.damage[1]),Math.abs(incoming.attack.regen[0]),Math.abs(incoming.hps[0])));
      const loss=Math.max(0,incoming.damage[0]-outgoing.attack.regen[1]-outgoing.hps[1]-lossMargin);
      const opponentLoss=Math.max(0,outgoing.damage[1]-incoming.attack.regen[0]-incoming.hps[0]+opponentLossMargin);
      if (![hp,opponentHp,referenceHp,loss,opponentLoss].every(Number.isFinite) || hp<=0 || opponentHp<=0 || referenceHp<=0) return Infinity;
      const death=loss>0 ? hp/loss : Infinity;
      const opponentDeath=opponentLoss>0 ? opponentHp/opponentLoss : Infinity;
      if (Number.isFinite(death) && Number.isFinite(opponentDeath) && Math.abs(death-opponentDeath)<=1e-7*Math.max(1,death,opponentDeath)) return 100;
      const optimistic=duelFromRates(hp,opponentHp,loss,opponentLoss,referenceHp);
      if (!optimistic) return Infinity;
      if (optimistic.outcome==='draw') return 100;
      return optimistic.score+margin(Math.max(100,Math.abs(optimistic.score)));
    }
    function* run(){
      consider(initial);
      for (const seed of [request.slots,...(request.seeds||[])]) { consider(seed); yield; }
      let greedy=initial.slice(),remaining=budget-lockedCost;
      for (const slot of open){
        const baseCandidate=consider(greedy),base=baseCandidate.score,ranked=[];
        for (const item of choices){
          if (item.price>remaining) continue;
          greedy[slot]=item.id;
          const candidate=consider(greedy);
          ranked.push({...candidate,id:item.id,price:item.price,cp:(candidate.score-base)/item.price});
          yield;
        }
        greedy[slot]=null;
        ranked.sort((left,right) => right.cp-left.cp || compareCandidates(left,right));
        const pick=ranked.slice(0,top).sort(compareCandidates)[0];
        if (pick && compareQuality(pick,baseCandidate)>0){greedy[slot]=pick.id;remaining-=pick.price;}
      }
      let beam=[consider(initial)];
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
          ranked.sort((left,right) => right.cp-left.cp || compareCandidates(left,right));
          expanded.push(parent,...ranked.slice(0,top));
        }
        expanded.sort(compareCandidates);
        beam=expanded.slice(0,64);
        yield;
      }
      phase='exact';
      const ordered=choices.slice().sort((left,right) => {
        const leftSlots=initial.slice(),rightSlots=initial.slice();
        if (!open.length) return 0;
        leftSlots[open[0]]=left.id;rightSlots[open[0]]=right.id;
        return compareCandidates({...evaluate(leftSlots),slots:leftSlots,cost:left.price},{...evaluate(rightSlots),slots:rightSlots,cost:right.price});
      });
      const stack=[{slots:initial.slice(),depth:0,cost:lockedCost,lastPlain:''}];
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
  return {create,better,compareQuality,equipmentCost};
})();
