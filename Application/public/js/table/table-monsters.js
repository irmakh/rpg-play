// Written by Irmak Hakman — 2026-12-07 02:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Monster stat rendering (same logic as monsters.js) ───────────────────────
let _currentMonsterData = null;

function _plainEntry(s) {
  return String(s || '').replace(/\{@(\w+)\s([^}]*)\}/g, (_, tag, content) => {
    const p = content.split('|');
    switch (tag) {
      case 'hit': return (parseInt(p[0]) >= 0 ? '+' : '') + p[0];
      case 'damage': case 'dice': return p[0];
      case 'dc': return 'DC ' + p[0];
      case 'h': return '\nHit: ';
      case 'atk': case 'atkr': return '';
      case 'recharge': return '(Recharge ' + p[0] + '–6)';
      default: return p[0] || content;
    }
  }).replace(/\{@\w+\}/g, '')
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/**
 * Pulls a typed damage string out of a 5etools action entry.
 *
 * Stat-block prose reads "…{@h}7 ({@damage 1d10 + 2}) piercing damage plus 3
 * ({@damage 1d6}) fire damage." — the dice are in the tag and the TYPE follows
 * the closing brace. Every tag is captured with its type, so the above becomes
 * "1d10+2 piercing, 1d6 fire" and both parts roll. Previously only the first
 * tag was read and the fire damage was silently dropped.
 *
 * Versatile weapons phrase the ALTERNATIVE as "…slashing damage, or 8
 * ({@damage 1d10 + 3}) slashing damage if used with two hands" — that second
 * tag is a substitute, not an addition, so a tag introduced by "or" is skipped.
 */
function _monsterDamageStr(entryText) {
  const text = String(entryText || '');
  const parts = [];
  const re = /\{@damage\s+([^}]+)\}/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const before = text.slice(Math.max(0, m.index - 24), m.index);
    if (/\bor\b[^.]*\($/i.test(before)) continue;      // versatile alternative
    const dice = m[1].split('|')[0].replace(/\s+/g, '');
    if (!/^\d*d\d+/i.test(dice) && !/^\d+$/.test(dice)) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 48);
    const t = after.match(/^\s*\)?\s*([A-Za-z]+)\s+damage/);
    parts.push(t ? `${dice} ${t[1].toLowerCase()}` : dice);
  }
  if (parts.length) return parts.join(', ');
  const plain = text.match(/\d+d\d+\s*(?:[+-]\s*\d+)?/i);
  return plain ? plain[0].replace(/\s+/g, '') : '';
}

async function rollMonsterDamage(section, idx, dmgStr) {
  const items = (_currentMonsterData && _currentMonsterData[section]) || [];
  const item = items[idx];
  const label = (item ? item.name : '') || 'Damage';
  let description = '';
  if (item) {
    const entryText = [].concat(item.entries || []).join(' ');
    description = _plainEntry(entryText).slice(0, 150);
  }
  rollDamageStr(label + ' Dmg', dmgStr, description);
}

async function useMonsterAction(section, idx) {
  if (!_currentMonsterData) return;
  const items = _currentMonsterData[section] || [];
  const item = items[idx];
  if (!item) return;
  // In combat a stat block's action, bonus action or reaction uses it (v395).
  const tok = typeof turnRollerToken === 'function' ? turnRollerToken() : null;
  if (section === 'legendary') {
    // v399: a legendary action spends what it costs ("Costs 2 Actions") from
    // the monster's legendary actions; asks first when not enough are left.
    const max = tokLegendaryMax(tok);
    const cost = legendaryCost(item.name);
    if (tok && max && inCombatNow()) {
      const why = legendaryProblem(tok.turnUse, cost, max);
      if (why && !confirm(why + '\n\nUse ' + (item.name || 'it') + ' anyway?')) return;
      turnUseSpend(tok, Array(cost).fill('legendary'));
    }
  } else {
    const keys = tok ? actionTurnCost(section, isTokensTurn(tok)) : [];
    if (!turnUseAsk(tok, keys, `Use ${item.name || 'it'}`)) return;
    turnUseSpend(tok, keys);
  }
  const sender = (_currentMonsterData.label || _currentMonsterData.name || 'Monster').slice(0, 40);
  const rawText = [].concat(item.entries || []).map(e => {
    if (typeof e === 'string') return _plainEntry(e);
    if (e && e.type === 'list' && Array.isArray(e.items))
      return e.items.map(i => '• ' + _plainEntry(typeof i === 'string' ? i : (i.name || ''))).join('\n');
    return '';
  }).filter(Boolean).join('\n');
  // Shared info-card poster (table-chat.js) — keeps formatting and line breaks
  // identical to the player-action and spell "send to chat" features.
  postChatInfoCard({ name: item.name, text: rawText, sender });
}

function renderMonsterActionsPanel(data, tok) {
  const hasAny = (data.action?.length || 0) + (data.bonus?.length || 0) +
    (data.reaction?.length || 0) + (data.legendary?.length || 0) > 0;
  if (!hasAny) return '';

  _currentMonsterData = {
    name: data.name || 'Monster',
    label: tok?.label || '',
    action: data.action || [],
    bonus: data.bonus || [],
    reaction: data.reaction || [],
    legendary: data.legendary || []
  };

  if (!_sideOpenSections.has('monster-actions')) _sideOpenSections.add('monster-actions');

  function rActionItem(item, section, idx) {
    const entryText = [].concat(item.entries || []).join(' ');
    const atkMatch = entryText.match(/\{@hit\s([+-]?\d+)\}/i);
    const dmgStr = _monsterDamageStr(entryText);
    const sn = escJs(item.name || '');
    const useBtn = `<button class="btn sm" onclick="useMonsterAction('${section}',${idx})" style="font-size:calc(10px * var(--fs, 1));padding:1px calc(5px*var(--fs, 1));flex-shrink:0;background:rgba(100,150,255,.18);color:#aaf">Use</button>`;

    if (atkMatch) {
      const bonus = parseInt(atkMatch[1]);
      const dmgRow = dmgStr
        ? `<div class="qroll-row" onclick="rollMonsterDamage('${section}',${idx},'${escJs(dmgStr)}')" style="padding-left:calc(20px*var(--fs, 1));background:rgba(0,0,0,.15)"><span style="font-size:calc(11px * var(--fs, 1));color:var(--ash)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-chevron-right"></use></svg> Damage</span><span class="qroll-val" style="color:#ff9966;font-size:calc(13px * var(--fs, 1))">${esc(dmgStr)}</span></div>`
        : '';
      return `<div style="display:flex;align-items:center;gap:calc(2px*var(--fs, 1))"><div class="qroll-row" style="flex:1;min-width:0;margin:0" onclick="qroll('${sn} atk','${bonus}')" title="${esc(entryText.slice(0, 120))}"><span>${parseEntry(item.name || '')}</span><span class="qroll-val">${bonus >= 0 ? '+' : ''}${bonus}</span></div>${useBtn}</div>${dmgRow}`;
    }

    return `<div style="display:flex;align-items:center;gap:calc(2px*var(--fs, 1));padding:calc(2px*var(--fs, 1)) calc(4px*var(--fs, 1))"><span style="flex:1;font-size:calc(11px * var(--fs, 1));color:var(--bone);font-weight:bold;font-style:italic">${parseEntry(item.name || '')}</span>${useBtn}</div>`;
  }

  const HR2 = '<hr style="border:none;border-top:1px solid var(--rule-hi);margin:calc(4px*var(--fs, 1)) 0">';

  function rActionGroup(items, title, section) {
    if (!items || !items.length) return '';
    return `${HR2}<div style="font-size:calc(10px * var(--fs, 1));color:var(--bone);text-transform:uppercase;font-weight:bold;letter-spacing:.5px;margin-bottom:calc(2px*var(--fs, 1))">${title}</div>` +
      items.map((item, idx) => rActionItem(item, section, idx)).join('');
  }

  const content =
    rActionGroup(data.action, 'Actions', 'action') +
    rActionGroup(data.bonus, 'Bonus Actions', 'bonus') +
    rActionGroup(data.reaction, 'Reactions', 'reaction') +
    rActionGroup(data.legendary, 'Legendary', 'legendary');

  return `<div class="qroll-section">
    <div class="qroll-section-hdr" onclick="toggleSideSection('monster-actions')">
      <span style="color:var(--blood)">Actions</span>
      <span id="side-sec-monster-actions-arrow">${_sideSecArrow('monster-actions')}</span>
    </div>
    <div id="side-sec-monster-actions" class="qroll-rows" style="${_sideSecStyle('monster-actions')}">${content}</div>
  </div>`;
}


// ── Monster spellcasting (DM, v329) ──────────────────────────────────────────
// The monster's spells cast through the shared pop-up (openMonsterSpellCast in
// js/lib/spell-cast.js); each token keeps its own spent uses (tok.spellUses),
// spent by POST /api/table/tokens/:id/cast and given back by the Rest buttons.
let _sideMonsterCast = null;   // { tok, data } of the monster in the panel

function _monsterSpellsHTML(data, tok) {
  if (!isDM() || !tok || !monsterSpellcasting(data).groups.length
      || typeof openMonsterSpellCast !== 'function') return '';
  _sideMonsterCast = { tok, data };
  const rows = monsterSpellUsage(data, tok.spellUses).map(u =>
    `<div class="rp-slot-row${u.left ? '' : ' spent'}"><span class="rp-slot-lvl rp-mon-sp-lbl">${esc(u.label)}</span>`
    + `<span class="rp-slot-count"><b>${u.left}</b> of ${u.max} left</span></div>`).join('');
  return `<div class="rp-flat-hdr">Spellcasting</div>`
    + `<div class="rp-cast-bar rp-mon-cast">`
    + `<button type="button" class="spc-open" onclick="openTableMonsterCast()"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-star"></use></svg> Cast a Spell</button>`
    + `<button type="button" class="btn sm" onclick="restMonsterSpells()" title="This monster gets every spell use back">Rest</button>`
    + `<button type="button" class="btn sm" onclick="restAllMonsterSpells()" title="Every monster on the table gets its spell uses back">Rest all monsters</button>`
    + `</div>`
    + (rows ? `<div class="rp-slot-list">${rows}</div>` : '');
}

function openTableMonsterCast() {
  const m = _sideMonsterCast;
  if (!m) return;
  const tok = tokens.find(t => t.id === m.tok.id) || m.tok;
  openMonsterSpellCast({
    tokenId: tok.id, data: m.data, spellUses: tok.spellUses,
    headers: () => authHeaders(),
    turn: typeof turnUseCastOpt === 'function' ? turnUseCastOpt(tok) : undefined,
    onDone: (out) => _monsterUsesChanged(tok.id, out && out.spellUses),
  });
}

function _monsterUsesChanged(id, uses) {
  const t = tokens.find(x => x.id === id);
  if (t) t.spellUses = uses || '';
  if (_sideQrollTokenId === id) { _sideQrollTokenId = null; loadSideQroll(); }
}

async function restMonsterSpells() {
  const m = _sideMonsterCast;
  if (!m) return;
  try {
    const r = await fetch(`/api/table/tokens/${encodeURIComponent(m.tok.id)}/spell-rest`, { method: 'POST', headers: authHeaders() });
    if (!r.ok) { showToast('Could not reset the spells.', true); return; }
    _monsterUsesChanged(m.tok.id, '');
    showToast('Spell uses restored.');
  } catch { showToast('Network error.', true); }
}

async function restAllMonsterSpells() {
  if (!await showConfirm('Give every monster on the table all its spell uses back (a long rest)?')) return;
  try {
    const r = await fetch('/api/table/spell-rest', { method: 'POST', headers: authHeaders() });
    if (!r.ok) { showToast('Could not reset the spells.', true); return; }
    const out = await r.json().catch(() => ({}));
    for (const t of tokens) if (t.type === 'monster') t.spellUses = '';
    if (_sideMonsterCast) { _sideQrollTokenId = null; loadSideQroll(); }
    showToast(`Spell uses restored for ${out.rested || 0} monster${out.rested === 1 ? '' : 's'}.`);
  } catch { showToast('Network error.', true); }
}

function renderMonsterFullStats(data, tok) {
  // ── Shared data ──
  const SZ={T:'Tiny',S:'Small',M:'Medium',L:'Large',H:'Huge',G:'Gargantuan'};
  const AL={L:'Lawful',N:'Neutral',C:'Chaotic',G:'Good',E:'Evil',U:'Unaligned',A:'Any'};
  const size=(data.size||[]).map(s=>SZ[s]||s).join('/');
  const typeStr=typeof data.type==='string'?data.type:data.type?(data.type.type||'')+(data.type.tags&&data.type.tags.length?' ('+data.type.tags.join(', ')+')':''):'';
  const align=(data.alignment||[]).map(a=>AL[a]||a).join(' ');
  const cr=(data.cr&&typeof data.cr==='object')?data.cr.cr:(data.cr||'—');
  const acStr=!data.ac?'—':[].concat(data.ac).map(a=>typeof a==='number'?a:typeof a==='object'?String(a.ac||'')+([].concat(a.from||[]).length?' ('+[].concat(a.from).join(', ')+')':''):a).join(', ');
  const hpStr=!data.hp?'—':data.hp.average!==undefined?String(data.hp.average)+(data.hp.formula?' ('+data.hp.formula+')':''):String(data.hp);
  const speedParts=[];
  if(data.speed){if(data.speed.walk)speedParts.push(data.speed.walk+' ft.');if(data.speed.fly)speedParts.push('fly '+data.speed.fly+' ft.');if(data.speed.swim)speedParts.push('swim '+data.speed.swim+' ft.');if(data.speed.climb)speedParts.push('climb '+data.speed.climb+' ft.');}
  const speedStr=speedParts.join(', ')||'—';
  const scores=['str','dex','con','int','wis','cha'],snames=['STR','DEX','CON','INT','WIS','CHA'];
  const immuneStr=[].concat(data.immune||[]).map(i=>typeof i==='string'?i:[].concat(i.immune||[]).join('/')).join(', ');
  const resistStr=[].concat(data.resist||[]).map(i=>typeof i==='string'?i:[].concat(i.resist||[]).join('/')).join(', ');
  const condImmStr=[].concat(data.conditionImmune||[]).map(i=>typeof i==='string'?i:[].concat(i.conditionImmune||[]).join('/')).join(', ');
  const sensesStr=[...(data.senses||[])].join(', ')+(data.passive?((data.senses||[]).length?', ':'')+'Passive Perception '+data.passive:'');
  const langStr=(data.languages||[]).join(', ')||'—';
  const hpFrac=(tok.hpMax>0)?(tok.hpCurrent||0)/tok.hpMax:0;
  const dexMod=Math.floor(((data.dex||10)-10)/2);
  const initProfBonus=(data.initiative&&data.initiative.proficiency===true)?getMonsterProfBonus(data.cr):0;
  // parseInt: a text initBonus would otherwise turn the sum into that text.
  const initTotal=dexMod+initProfBonus+(parseInt(data.initBonus)||0);
  const initStr=(initTotal>=0?'+':'')+initTotal;
  function rEntries(entries){return(entries||[]).map(e=>{if(typeof e==='string')return'<p style="margin:calc(2px*var(--fs, 1)) 0 calc(3px*var(--fs, 1));white-space:pre-wrap">'+parseEntry(e)+'</p>';if(e&&e.type==='list'&&Array.isArray(e.items))return'<ul style="margin:calc(2px*var(--fs, 1)) 0 calc(3px*var(--fs, 1));padding-left:calc(14px*var(--fs, 1))">'+e.items.map(i=>'<li>'+parseEntry(typeof i==='string'?i:(i.name||''))+'</li>').join('')+'</ul>';return'';}).join('');}

  // Set _currentMonsterData for useMonsterAction (needed by both themes)
  const hasActions=(data.action?.length||0)+(data.bonus?.length||0)+(data.reaction?.length||0)+(data.legendary?.length||0)>0;
  if(hasActions){
    _currentMonsterData={name:data.name||'Monster',label:tok?.label||'',action:data.action||[],bonus:data.bonus||[],reaction:data.reaction||[],legendary:data.legendary||[]};
    if(!_sideOpenSections.has('monster-actions'))_sideOpenSections.add('monster-actions');
  }

  // ── Modern HUD ──────────────────────────────────────────────────────────────
  if(document.body.dataset.theme==='modern'){
    // Action row: Init (primary) + Info button
    const actionRowHtml=`<div class="rp-action-row">`
      +(tok?.linkedId?`<button class="btn sm" onclick="showMonsterInfoModal('${escJs(tok.linkedId)}')" style="font-size:calc(10px * var(--fs, 1));padding:calc(2px*var(--fs, 1)) calc(7px*var(--fs, 1))">Info</button>`:'')
      +`<button class="btn sm primary" onclick="rollMonsterInitiativeFromPanel()" title="Roll Initiative (d20${initStr})" style="font-size:calc(10px * var(--fs, 1));padding:calc(2px*var(--fs, 1)) calc(7px*var(--fs, 1))"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Init ${initStr}</button>`
      +`</div>`;

    // Secondary stats bar: CR | Initiative (clickable) | Speed | Passive Perc
    const walkSpd=data.speed?.walk?data.speed.walk+' ft.':speedStr||'—';
    const secItems=[
      {val:String(cr),lbl:'CR'},
      {val:initStr,lbl:'INITIATIVE',onclick:'rollMonsterInitiativeFromPanel()'},
      {val:walkSpd,lbl:'SPEED'},
    ];
    if(data.passive)secItems.push({val:String(data.passive),lbl:'PASS. PERC'});
    const secStatsHtml=`<div class="rp-sec-stats">`+secItems.map((s,i)=>
      (i>0?'<div class="rp-sec-divider"></div>':'')
      +`<div class="rp-sec-stat"${s.onclick?` onclick="${s.onclick}" style="cursor:pointer"`:''}>`
      +`<div class="rp-sec-val">${esc(String(s.val))}</div>`
      +`<div class="rp-sec-lbl">${esc(s.lbl)}</div></div>`
    ).join('')+`</div>`;

    // Ability grid — same rp-ability-block classes as character sheet
    const abilityGridHtml=`<div class="rp-ability-grid">`+scores.map((sc,i)=>{
      const val=data[sc]||10,m=Math.floor((val-10)/2),ms=(m>=0?'+':'')+m;
      return `<div class="rp-ability-block rp-ability-clickable" onclick="qroll('${snames[i]} Check','${ms}')" title="${snames[i]} Check (d20${ms})">`
        +`<div class="rp-ability-name">${snames[i]}</div>`
        +`<div class="rp-ability-mod">${ms}</div>`
        +`<div class="rp-ability-score">${esc(val)}</div></div>`;
    }).join('')+`</div>`;

    // Save grid — rp-save-grid with proficient saves highlighted
    const saveGridHtml=`<div class="rp-save-grid">`+scores.map((sc,i)=>{
      const profVal=data.save&&data.save[sc];
      const rawMod=Math.floor(((data[sc]||10)-10)/2);
      const val=profVal||(rawMod>=0?'+'+rawMod:''+rawMod);
      const prof=!!profVal;
      return `<div class="rp-save-cell${prof?' rp-save-prof':''}" onclick="qroll('${snames[i]} Save','${escJs(val)}')" title="${snames[i]} Saving Throw${prof?' (proficient)':''}">`
        +`<div class="rp-save-val">${esc(val)}</div>`
        +`<div class="rp-save-name">${snames[i]}${prof?'<span class="rp-save-star"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-star"></use></svg></span>':''}</div></div>`;
    }).join('')+`</div>`;

    // Skills (only if monster has explicit skill entries)
    let skillsHtml='';
    if(data.skill&&Object.keys(data.skill).length){
      const rows=Object.entries(data.skill).map(([k,v])=>{
        const lbl=k.charAt(0).toUpperCase()+k.slice(1);
        return `<div class="qroll-row" onclick="qroll('${escJs(lbl)}','${escJs(v)}')">`
          +`<span>${esc(lbl)}</span><span class="qroll-val">${esc(v)}</span></div>`;
      }).join('');
      skillsHtml=`<div class="rp-flat-hdr">Skills</div><div class="rp-skill-grid">${rows}</div>`;
    }

    // Actions — flat rp-atk-list, same compact layout as character sheet attacks
    let actionsHtml='';
    if(hasActions){
      const rActItem=(item,section,idx)=>{
        const entryText=[].concat(item.entries||[]).join(' ');
        const atkMatch=entryText.match(/\{@hit\s([+-]?\d+)\}/i);
        const dmgStr=_monsterDamageStr(entryText);
        // escJs, not a bare quote escape: a " in the name would end the onclick attribute.
        const sn=escJs(item.name||'');
        const useBtn=`<span class="rp-mon-use-btn" onclick="useMonsterAction('${section}',${idx})" title="Send to chat">Use</span>`;
        if(atkMatch){
          const bonus=parseInt(atkMatch[1]);
          const atkClick=`qroll('${sn} atk','${bonus}')`;
          const dmgClick=dmgStr?`rollMonsterDamage('${section}',${idx},'${escJs(dmgStr)}')`:null;
          return `<div class="rp-atk-row">`
            +`<span class="rp-atk-name" onclick="${atkClick}">${parseEntry(item.name||'')}</span>`
            +`<span class="rp-atk-hit" onclick="${atkClick}">${bonus>=0?'+':''}${bonus}</span>`
            +(dmgStr?`<span class="rp-atk-sep">·</span><span class="rp-atk-dmg" onclick="${dmgClick}">${esc(dmgStr)}</span>`:'')
            +useBtn+`</div>`;
        }
        return `<div class="rp-atk-row">`
          +`<span class="rp-atk-name" style="color:var(--bone);font-style:italic">${parseEntry(item.name||'')}</span>`
          +useBtn+`</div>`;
      };
      const rActGroup=(items,title,section)=>{
        if(!items||!items.length)return'';
        return `<div class="rp-flat-hdr">${title}</div>`
          +`<div class="rp-atk-list">${items.map((item,idx)=>rActItem(item,section,idx)).join('')}</div>`;
      };
      actionsHtml=rActGroup(data.action,'Actions','action')
        +rActGroup(data.bonus,'Bonus Actions','bonus')
        +rActGroup(data.reaction,'Reactions','reaction')
        +rActGroup(data.legendary,'Legendary Actions','legendary');
    }

    // Traits
    let traitsHtml='';
    if(data.trait&&data.trait.length){
      traitsHtml=`<div class="rp-flat-hdr">Traits</div>`
        +data.trait.map(t=>`<div class="rp-mon-trait">`
          +`<div class="rp-mon-trait-name">${parseEntry(t.name||'')}</div>`
          +`<div class="rp-mon-trait-body">${rEntries(t.entries)}</div></div>`
        ).join('');
    }

    // Defenses, senses, languages
    let defenseHtml='';
    const defLines=[];
    if(immuneStr)defLines.push({lbl:'Immune',val:immuneStr});
    if(resistStr)defLines.push({lbl:'Resist',val:resistStr});
    if(condImmStr)defLines.push({lbl:'Cond. Immune',val:condImmStr});
    if(sensesStr)defLines.push({lbl:'Senses',val:sensesStr});
    if(langStr&&langStr!=='—')defLines.push({lbl:'Languages',val:langStr});
    if(defLines.length){
      defenseHtml=`<div class="rp-flat-hdr">Defenses & Senses</div>`
        +`<div class="rp-mon-defense">`
        +defLines.map(l=>`<div><span class="rp-mon-defense-lbl">${esc(l.lbl)}</span> ${esc(l.val)}</div>`).join('')
        +`</div>`;
    }

    const linkHtml=tok?.linkedId
      ?`<div class="rp-mon-link"><a href="/monsters.html" target="_blank"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-book"></use></svg> Full stat block <svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-arrow-right"></use></svg></a></div>`:'';

    return actionRowHtml+secStatsHtml
      +`<div class="rp-flat-hdr rp-abil-hdr">Abilities</div>`+abilityGridHtml
      +`<div class="rp-flat-hdr">Saving Throws</div>`+saveGridHtml
      +skillsHtml+_monsterSpellsHTML(data, tok)+actionsHtml+traitsHtml+defenseHtml+linkHtml;
  }

  // ── Classic path (unchanged) ─────────────────────────────────────────────────
  const HR='<hr style="border:none;border-top:1px solid var(--rule-hi);margin:calc(6px*var(--fs, 1)) 0">';
  function rSection(items,title){if(!items||!items.length)return'';return HR+'<div style="font-size:calc(10px * var(--fs, 1));color:var(--bone);text-transform:uppercase;font-weight:bold;letter-spacing:.5px;margin-bottom:calc(3px*var(--fs, 1))">'+title+'</div>'+items.map(item=>'<div style="margin:calc(4px*var(--fs, 1)) 0"><span style="color:var(--bone);font-weight:bold;font-style:italic">'+parseEntry(item.name||'')+'</span> '+rEntries(item.entries)+'</div>').join('');}
  function rSectionRollable(items,title){if(!items||!items.length)return'';const HR2=HR+'<div style="font-size:calc(10px * var(--fs, 1));color:var(--bone);text-transform:uppercase;font-weight:bold;letter-spacing:.5px;margin-bottom:calc(3px*var(--fs, 1))">'+title+'</div>';return HR2+items.map(item=>{const entryText=[].concat(item.entries||[]).join(' ');const atkMatch=entryText.match(/\{@hit\s([+-]?\d+)\}|([+-]\d+)\s+to\s+hit/i);if(atkMatch){const bonus=parseInt(atkMatch[1]||atkMatch[2]);const dmgStr=_monsterDamageStr(entryText);const sn=escJs(item.name||'');const dmgRow=dmgStr?'<div class="qroll-row" onclick="rollDamageStr(\''+sn+' Dmg\',\''+escJs(dmgStr)+'\')" style="padding-left:calc(20px*var(--fs, 1));background:rgba(0,0,0,.15)"><span style="font-size:calc(11px * var(--fs, 1));color:var(--ash)">↳ Damage</span><span class="qroll-val" style="color:#ff9966;font-size:calc(13px * var(--fs, 1))">'+esc(dmgStr)+'</span></div>':'';return'<div class="qroll-row" onclick="qroll(\''+sn+' atk\',\''+bonus+'\')" title="'+esc(entryText.slice(0,120))+'">'+'<span>'+parseEntry(item.name||'')+'</span>'+'<span class="qroll-val">'+(bonus>=0?'+':'')+bonus+'</span></div>'+dmgRow;}return'<div style="margin:calc(4px*var(--fs, 1)) 0"><span style="color:var(--bone);font-weight:bold;font-style:italic">'+parseEntry(item.name||'')+'</span> '+rEntries(item.entries)+'</div>';}).join('');}

  const actionsPanel = renderMonsterActionsPanel(data, tok);
  let html='<div style="font-size:calc(11px * var(--fs, 1));line-height:1.5">';
  if(size||typeStr||align)html+='<div style="font-size:calc(10px * var(--fs, 1));font-style:italic;color:var(--ash);margin-bottom:calc(4px*var(--fs, 1))">'+esc([size,typeStr,align].filter(Boolean).join(', '))+'</div>';
  html+=HR;
  html+='<div><span style="color:var(--bone);font-weight:bold">HP</span> <span style="color:'+hpBarColor(hpFrac)+'">'+tok.hpCurrent+'/'+tok.hpMax+'</span> <span style="color:var(--ash);font-size:calc(10px * var(--fs, 1))">('+esc(hpStr)+')</span></div>';
  html+='<div><span style="color:var(--bone);font-weight:bold">AC</span> '+esc(acStr)+'</div>';
  html+='<div><span style="color:var(--bone);font-weight:bold">Speed</span> '+esc(speedStr)+'</div>';
  html+='<div><span style="color:var(--bone);font-weight:bold">CR</span> '+esc(String(cr))+'</div>';
  html+=HR+'<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:calc(2px*var(--fs, 1));text-align:center;margin:calc(4px*var(--fs, 1)) 0">';
  for(let i=0;i<6;i++){const sc=scores[i];const val=data[sc]||10;const m=Math.floor((val-10)/2);const ms=(m>=0?'+':'')+m;html+='<div onclick="qroll(\''+snames[i]+' Check\',\''+ms+'\')" title="'+snames[i]+' ability check" style="background:var(--slate-hi);border-radius:calc(3px*var(--fs, 1));padding:calc(3px*var(--fs, 1)) 1px;cursor:pointer"><div style="font-size:calc(8px * var(--fs, 1));color:var(--bone);font-weight:bold">'+snames[i]+'</div><div style="font-size:calc(12px * var(--fs, 1));font-weight:bold">'+esc(val)+'</div><div style="font-size:calc(9px * var(--fs, 1));color:var(--ash)">'+ms+'</div></div>';}
  html+='</div>'+HR;
  html+=HR+'<div style="font-size:calc(10px * var(--fs, 1));color:var(--bone);text-transform:uppercase;font-weight:bold;letter-spacing:.5px;margin-bottom:calc(3px*var(--fs, 1))">Saves</div>';
  html+=scores.map((sc,i)=>{const profVal=data.save&&data.save[sc];const rawMod=Math.floor(((data[sc]||10)-10)/2);const val=profVal||(rawMod>=0?'+'+rawMod:''+rawMod);const prof=!!profVal;return'<div class="qroll-row" onclick="qroll(\''+snames[i]+' Save\',\''+escJs(val)+'\')" title="'+snames[i]+' Saving Throw'+(prof?' (proficient)':'')+'" style="'+(prof?'':'opacity:0.75')+'"><span>'+snames[i]+(prof?' ★':'')+'</span><span class="qroll-val">'+esc(val)+'</span></div>';}).join('');
  if(data.skill&&Object.keys(data.skill).length){html+=HR+'<div style="font-size:calc(10px * var(--fs, 1));color:var(--bone);text-transform:uppercase;font-weight:bold;letter-spacing:.5px;margin-bottom:calc(3px*var(--fs, 1))">Skills</div>';html+=Object.entries(data.skill).map(([key,val])=>{const label=key.charAt(0).toUpperCase()+key.slice(1);return'<div class="qroll-row" onclick="qroll(\''+escJs(label)+'\',\''+escJs(val)+'\')" title="'+esc(label)+'"><span>'+esc(label)+'</span><span class="qroll-val">'+esc(val)+'</span></div>';}).join('');}
  if(immuneStr)html+='<div><span style="color:var(--bone);font-weight:bold">Immune</span> '+esc(immuneStr)+'</div>';
  if(resistStr)html+='<div><span style="color:var(--bone);font-weight:bold">Resist</span> '+esc(resistStr)+'</div>';
  if(condImmStr)html+='<div><span style="color:var(--bone);font-weight:bold">Cond. Immune</span> '+esc(condImmStr)+'</div>';
  if(sensesStr)html+='<div><span style="color:var(--bone);font-weight:bold">Senses</span> '+esc(sensesStr)+'</div>';
  html+='<div><span style="color:var(--bone);font-weight:bold">Languages</span> '+esc(langStr)+'</div>';
  html+=rSection(data.trait,'Traits');
  html+='<div style="margin-top:calc(8px*var(--fs, 1))"><a href="/monsters.html" target="_blank" style="color:var(--bone);font-size:calc(10px * var(--fs, 1))">📖 Full view →</a></div>';
  html+='</div>';
  return `<div style="padding:calc(2px*var(--fs, 1)) 0 calc(4px*var(--fs, 1));display:flex;align-items:center;justify-content:space-between">
    <span style="font-size:calc(12px * var(--fs, 1));color:var(--blood);font-weight:bold">${esc(data.name||'Monster')}${tok&&tok.label?` <span style="color:var(--ash);font-weight:normal;font-size:calc(11px * var(--fs, 1))">[${esc(tok.label)}]</span>`:''}</span>
    <div style="display:flex;gap:calc(4px*var(--fs, 1))">
      ${tok&&tok.linkedId?`<button class="btn sm" onclick="showMonsterInfoModal('${escJs(tok.linkedId)}')" title="View full stat block" style="font-size:calc(10px * var(--fs, 1));padding:calc(2px*var(--fs, 1)) calc(6px*var(--fs, 1))">Info</button>`:''}
      <button class="btn sm" onclick="rollMonsterInitiativeFromPanel()" title="Roll Initiative (d20${initStr})" style="font-size:calc(10px * var(--fs, 1));padding:calc(2px*var(--fs, 1)) calc(6px*var(--fs, 1))"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Init ${initStr}</button>
    </div>
  </div>
  ${actionsPanel}
  <div class="qroll-section">
    <div class="qroll-section-hdr" onclick="toggleSideSection('monster')">
      <span style="color:var(--blood)">Stat Block</span>
      <span id="side-sec-monster-arrow">${_sideSecArrow('monster')}</span>
    </div>
    <div id="side-sec-monster" class="qroll-rows" style="${_sideSecStyle('monster')}">${html}</div>
  </div>`;
}

// A monster a token links to that this screen has not loaded yet (an official
// one another DM screen just placed): fetched once and kept in _monsterList.
const _monsterLoading = new Map();
function ensureTableMonster(id) {
  if (!id || !isDM()) return Promise.resolve(null);
  const have = _monsterList.find(m => m.id === id);
  if (have) return Promise.resolve(have);
  if (_monsterLoading.has(id)) return _monsterLoading.get(id);
  const p = (async () => {
    try {
      const r = await fetch(`/api/monsters/${encodeURIComponent(id)}`, { headers: authHeaders() });
      if (!r.ok) return null;
      const mon = await r.json();
      if (!_monsterList.some(m => m.id === id)) _monsterList.push(mon);
      return mon;
    } catch { return null; } finally { _monsterLoading.delete(id); }
  })();
  _monsterLoading.set(id, p);
  return p;
}

// ── Monster info modal (full stat block popup for DM) ─────────────────────────
let _infoModalMonsterId = null;

async function showMonsterInfoModal(linkedId) {
  let mon = _monsterList.find(m => m.id === linkedId);
  if (!mon) {
    try {
      const r = await fetch(`/api/monsters/${linkedId}`, { headers: authHeaders() });
      if (r.ok) { mon = await r.json(); _monsterList.push(mon); }
    } catch {}
  }
  if (!mon) return;
  _infoModalMonsterId = linkedId;
  document.getElementById('monster-info-table-title').textContent = mon.name || 'Monster';
  document.getElementById('monster-info-table-body').innerHTML = renderMonsterStatBlock(mon.data || {});
  document.getElementById('monster-info-modal').style.display = 'flex';
}

function closeMonsterInfoTableModal() {
  document.getElementById('monster-info-modal').style.display = 'none';
  _infoModalMonsterId = null;
}
