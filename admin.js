/* ===== Admin backend ===== */
(function(){
  const $  = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  let D = null;
  let undoStack = [];
  let drag = null;
  let editingId = null;
  let boardDiv = '';   // '' | 'G' | 'B'

  /* ---------------- gate ---------------- */
  $('#gateBtn').addEventListener('click', tryUnlock);
  $('#gatePass').addEventListener('keydown', e=>{ if(e.key==='Enter') tryUnlock(); });

  function tryUnlock(){
    const v = $('#gatePass').value;
    if(v === SD.getPass()){
      $('#gate').classList.remove('open');
      $('#app').style.display = '';
      boot();
    } else {
      $('#gateErr').style.display = 'block';
      $('#gatePass').value = '';
    }
  }

  /* ---------------- boot ---------------- */
  function boot(){
    D = SD.getDraft();
    if(!D.times) D.times = [];
    if(!D.fields) D.fields = [];
    if(!D.blocked) D.blocked = [];
    if(!D.teams) D.teams = {G:[],B:[]};
    renderAll();
  }

  function save(){ SD.saveDraft(D); }
  function pushUndo(){
    undoStack.push(JSON.stringify(D));
    if(undoStack.length > 60) undoStack.shift();
  }

  function toast(msg){
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(()=>t.classList.remove('show'), 1900);
  }

  /* ---------------- tabs ---------------- */
  $$('.tabs button').forEach(b=>{
    b.addEventListener('click', ()=>{
      $$('.tabs button').forEach(x=>x.classList.remove('on'));
      b.classList.add('on');
      $$('.tabpane').forEach(p=>p.classList.remove('on'));
      $('#pane-' + b.dataset.tab).classList.add('on');
      if(b.dataset.tab==='teams') fillTeamsTab();
      if(b.dataset.tab==='settings') fillSettingsTab();
      if(b.dataset.tab==='print') fillPrintTab();
      if(b.dataset.tab==='officials') renderOfficials();
      if(b.dataset.tab==='invoice') renderInvoices();
    });
  });

  $$('#boardDiv button').forEach(b=>{
    b.addEventListener('click', ()=>{
      $$('#boardDiv button').forEach(x=>x.classList.remove('on'));
      b.classList.add('on');
      boardDiv = b.dataset.d || '';
      renderBoard();
    });
  });

  /* ---------------- board ---------------- */
  function renderBoard(){
    const fields = D.fields;
    let html = '<thead><tr><th class="tcol">Time</th>';
    fields.forEach(f=> html += `<th>${esc(f.name)}${f.sub?'<span style="display:block;font-size:10px;font-weight:500;opacity:.7">'+esc(f.sub)+'</span>':''}</th>`);
    html += '</tr></thead><tbody>';

    D.times.forEach(time=>{
      html += `<tr><td class="tcell">${esc(time)}</td>`;
      fields.forEach(f=>{
        if(SD.isBlocked(D, f.id, time)){
          html += `<td><div class="dropzone blocked">BLOCKED</div></td>`;
          return;
        }
        const games = SD.gamesAt(D, f.id, time).filter(g=>!boardDiv || g.gender===boardDiv);
        const inner = games.length
          ? games.map(g=>chip(g)).join('')
          : '';
        html += `<td><div class="dropzone" data-field="${esc(f.id)}" data-time="${esc(time)}">${inner}</div></td>`;
      });
      html += '</tr>';
    });
    html += '</tbody>';
    $('#board').innerHTML = html;
    wireBoard();
  }

  function chip(g){
    const cls = g.gender==='G' ? 'girls' : 'boys';
    const num = g.num ? '#'+esc(g.num) : '-';
    return `<div class="chip ${cls}" draggable="true" data-id="${esc(g.id)}">
      <div class="c-top">
        <span class="c-num ${g.num?'':'none'}">${num}</span>
        <span class="c-g">${g.gender==='G'?'GIRLS':'BOYS'}</span>
      </div>
      <div class="c-teams">
        <span class="tslot" data-slot="a" data-id="${esc(g.id)}">${esc(g.a||'TBD')}</span>
        <span class="vs">vs</span>
        <span class="tslot" data-slot="b" data-id="${esc(g.id)}">${esc(g.b||'TBD')}</span>
      </div>
    </div>`;
  }

  function wireBoard(){
    // chips: drag + click
    $$('#board .chip').forEach(el=>{
      el.addEventListener('dragstart', e=>{
        drag = {type:'game', id: el.dataset.id};
        el.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', el.dataset.id);
      });
      el.addEventListener('dragend', ()=>{ el.classList.remove('dragging'); drag=null; });
      el.addEventListener('click', e=>{
        if(e.target.classList.contains('tslot')) return;
        openEditor(el.dataset.id);
      });
    });

    // team slots
    $$('#board .tslot').forEach(el=>{
      el.addEventListener('dragover', e=>{
        if(drag && drag.type==='team'){ e.preventDefault(); el.classList.add('over'); }
      });
      el.addEventListener('dragleave', ()=> el.classList.remove('over'));
      el.addEventListener('drop', e=>{
        e.preventDefault(); e.stopPropagation();
        el.classList.remove('over');
        if(!drag || drag.type!=='team') return;
        const g = D.games.find(x=>x.id===el.dataset.id);
        if(!g) return;
        pushUndo();
        g[el.dataset.slot] = drag.name;
        g.gender = drag.gender;
        save(); renderBoard(); renderTray(); toast('Matchup updated');
      });
      // click a team slot to pick from a dropdown
      el.addEventListener('click', e=>{
        e.stopPropagation();
        openEditor(el.dataset.id);
      });
    });

    // drop zones
    $$('#board .dropzone').forEach(el=>{
      el.addEventListener('dragover', e=>{
        if(drag && drag.type==='game'){ e.preventDefault(); el.classList.add('over'); }
      });
      el.addEventListener('dragleave', ()=> el.classList.remove('over'));
      el.addEventListener('drop', e=>{
        e.preventDefault();
        el.classList.remove('over');
        if(!drag || drag.type!=='game') return;
        moveGame(drag.id, el.dataset.field, el.dataset.time);
      });
    });
  }

  function moveGame(id, field, time){
    const g = D.games.find(x=>x.id===id);
    if(!g) return;
    if(g.field===field && g.time===time) return;
    const occupant = D.games.find(x=>x.id!==id && x.field===field && x.time===time);
    pushUndo();
    if(occupant){
      occupant.field = g.field;
      occupant.time = g.time;
    }
    g.field = field;
    g.time = time;
    save(); renderBoard(); renderTray();
    toast(occupant ? 'Matches swapped' : 'Match moved');
  }

  /* ---------------- tray ---------------- */
  function renderTray(){
    const loose = D.games.filter(g=>!g.field || !g.time);
    const t = $('#tray');
    if(!loose.length){
      t.innerHTML = '<div class="tray-empty">All matches are placed on the board. 🎉</div>';
    } else {
      t.innerHTML = loose.map(g=>chip(g)).join('');
    }
    t.querySelectorAll('.chip').forEach(el=>{
      el.addEventListener('dragstart', e=>{
        drag = {type:'game', id: el.dataset.id};
        el.classList.add('dragging');
        e.dataTransfer.setData('text/plain', el.dataset.id);
      });
      el.addEventListener('dragend', ()=>{ el.classList.remove('dragging'); drag=null; });
      el.addEventListener('click', ()=> openEditor(el.dataset.id));
    });
    t.querySelectorAll('.tslot').forEach(el=>{
      el.addEventListener('dragover', e=>{ if(drag&&drag.type==='team'){e.preventDefault();el.classList.add('over');} });
      el.addEventListener('dragleave', ()=> el.classList.remove('over'));
      el.addEventListener('drop', e=>{
        e.preventDefault(); e.stopPropagation(); el.classList.remove('over');
        if(!drag||drag.type!=='team') return;
        const g = D.games.find(x=>x.id===el.dataset.id);
        if(!g) return;
        pushUndo(); g[el.dataset.slot]=drag.name; g.gender=drag.gender;
        save(); renderBoard(); renderTray();
      });
      el.addEventListener('click', e=>{ e.stopPropagation(); openEditor(el.dataset.id); });
    });
    // allow dropping a game onto the tray to unschedule
    t.addEventListener('dragover', e=>{ if(drag&&drag.type==='game'){e.preventDefault();t.classList.add('over');} });
    t.addEventListener('dragleave', ()=> t.classList.remove('over'));
    t.addEventListener('drop', e=>{
      e.preventDefault(); t.classList.remove('over');
      if(!drag||drag.type!=='game') return;
      const g = D.games.find(x=>x.id===drag.id);
      if(!g) return;
      pushUndo(); g.field=null; g.time=null;
      save(); renderBoard(); renderTray(); toast('Match unscheduled');
    });
  }

  /* ---------------- team pool ---------------- */
  function renderPool(){
    const pool = $('#teamPool');
    const g = (D.teams.G||[]), b = (D.teams.B||[]);
    let html = '';
    html += '<div class="pool-head">Girls teams</div><div class="teampool">' +
      g.map(t=>`<div class="teamchip g" draggable="true" data-name="${esc(t)}" data-gender="G">${esc(t)}</div>`).join('') + '</div>';
    html += '<div class="pool-head">Boys teams</div><div class="teampool">' +
      b.map(t=>`<div class="teamchip b" draggable="true" data-name="${esc(t)}" data-gender="B">${esc(t)}</div>`).join('') + '</div>';
    pool.innerHTML = html;
    pool.querySelectorAll('.teamchip').forEach(el=>{
      el.addEventListener('dragstart', e=>{
        drag = {type:'team', name: el.dataset.name, gender: el.dataset.gender};
        el.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', el.dataset.name);
      });
      el.addEventListener('dragend', ()=>{ el.classList.remove('dragging'); drag=null; });
    });
  }

  /* ---------------- editor drawer ---------------- */
  function openEditor(id){
    const g = D.games.find(x=>x.id===id);
    if(!g) return;
    editingId = id;
    const all = allTeamNames();
    fillSelect($('#edA'), all, g.a);
    fillSelect($('#edB'), all, g.b);
    fillSelect($('#edField'), D.fields.map(f=>({v:f.id,t:f.name + (f.sub?', '+f.sub:'')})), g.field);
    fillSelect($('#edTime'), D.times.map(t=>({v:t,t:t})), g.time);
    $('#edNum').value = g.num || '';
    $('#edGno').value = g.gno || '';
    $('#edO1').value = g.o1 || '';
    $('#edO2').value = g.o2 || '';
    $('#edGender').value = g.gender || 'B';
    fillEditorTeams(g.gender || 'B');
    $('#edNote').value = g.note || '';
    $('#drawer').classList.add('open');
  }
  function fillEditorTeams(gender){
    const list = SD.teamsIn(D, gender);
    fillSelect($('#edA'), list, $('#edA').value);
    fillSelect($('#edB'), list, $('#edB').value);
  }
  $('#edGender').addEventListener('change', e=>{
    const g = D.games.find(x=>x.id===editingId);
    if(!g) return;
    const list = SD.teamsIn(D, e.target.value);
    fillSelect($('#edA'), list, list.indexOf(g.a) > -1 ? g.a : '');
    fillSelect($('#edB'), list, list.indexOf(g.b) > -1 ? g.b : '');
  });

  function fillSelect(sel, items, val){
    sel.innerHTML = '<option value="">-</option>';
    items.forEach(it=>{
      const v = typeof it === 'string' ? it : it.v;
      const t = typeof it === 'string' ? it : it.t;
      const o = document.createElement('option');
      o.value = v; o.textContent = t;
      if(v === val) o.selected = true;
      sel.appendChild(o);
    });
  }
  function allTeamNames(){
    const s = new Set([...(D.teams.G||[]), ...(D.teams.B||[])]);
    D.games.forEach(g=>{ if(g.a) s.add(g.a); if(g.b) s.add(g.b); });
    return Array.from(s).sort((a,b)=>a.localeCompare(b));
  }

  $('#drawerClose').addEventListener('click', closeEditor);
  $('#edCancel').addEventListener('click', closeEditor);
  function closeEditor(){ $('#drawer').classList.remove('open'); editingId=null; }

  $('#edSave').addEventListener('click', ()=>{
    const g = D.games.find(x=>x.id===editingId);
    if(!g) return;
    pushUndo();
    g.num = $('#edNum').value ? parseInt($('#edNum').value,10) : null;
    g.gno = ($('#edGno').value || '').trim();
    g.o1  = ($('#edO1').value || '').trim();
    g.o2  = ($('#edO2').value || '').trim();
    g.gender = $('#edGender').value;
    g.a = $('#edA').value || '';
    g.b = $('#edB').value || '';
    g.field = $('#edField').value || null;
    g.time = $('#edTime').value || null;
    g.note = $('#edNote').value || '';
    save(); renderBoard(); renderTray(); closeEditor(); toast('Match saved');
  });

  $('#edDelete').addEventListener('click', ()=>{
    if(!editingId) return;
    pushUndo();
    D.games = D.games.filter(x=>x.id!==editingId);
    save(); renderBoard(); renderTray(); closeEditor(); toast('Match deleted');
  });

  /* ---------------- add / auto-number / undo ---------------- */
  $('#btnAddGame').addEventListener('click', ()=>{
    pushUndo();
    const id = SD.newId(D);
    D.games.push({id, num:null, field:null, time:null, gender:'B', a:'', b:'', note:''});
    save(); renderBoard(); renderTray();
    openEditor(id);
  });

  $('#btnAutoNum').addEventListener('click', ()=>{
    pushUndo();
    const ordered = SD.sortGames(D, D.games.slice());
    ordered.forEach((g,i)=>{ g.num = i+1; });
    save(); renderBoard(); renderTray(); toast('Numbered 1 to ' + ordered.length);
  });

  $('#btnUndo').addEventListener('click', ()=>{
    if(!undoStack.length){ toast('Nothing to undo'); return; }
    D = JSON.parse(undoStack.pop());
    save(); renderAll(); toast('Undone');
  });

  /* ---------------- teams tab ---------------- */
  function fillTeamsTab(){
    $('#taGirls').value = (D.teams.G||[]).join('\n');
    $('#taBoys').value  = (D.teams.B||[]).join('\n');
    const gc = (D.teams.G||[]).length, bc = (D.teams.B||[]).length;
    if($('#girlsCount')) $('#girlsCount').textContent = gc + (gc===1?' team':' teams');
    if($('#boysCount'))  $('#boysCount').textContent  = bc + (bc===1?' team':' teams');
  }
  $('#btnSaveTeams').addEventListener('click', ()=>{
    pushUndo();
    D.teams.G = $('#taGirls').value.split('\n').map(s=>s.trim()).filter(Boolean);
    D.teams.B = $('#taBoys').value.split('\n').map(s=>s.trim()).filter(Boolean);
    save(); renderPool(); fillPrintTab(); toast('Rosters saved');
  });

  /* ---------------- print tab ---------------- */
  function fillPrintTab(){
    const sel = $('#prTeam');
    sel.innerHTML = '<option value="">Choose a team\u2026</option>';
    const add = (label, list, gender)=>{
      if(!list.length) return;
      const og = document.createElement('optgroup');
      og.label = label;
      list.forEach(t=>{
        const o=document.createElement('option');
        o.value = SD.teamKey(gender, t);
        o.textContent = t;
        og.appendChild(o);
      });
      sel.appendChild(og);
    };
    add('Girls teams', SD.teamsIn(D,'G'), 'G');
    add('Boys teams',  SD.teamsIn(D,'B'), 'B');
  }
  $$('[data-print]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const v = b.dataset.print;
      if(v==='all'){
        printGames('Full Match Schedule','All fields', SD.sortGames(D, D.games.filter(g=>g.field&&g.time)), true);
      } else if(v==='G' || v==='B'){
        const label = v==='G' ? 'Girls' : 'Boys';
        printGames(label + ' Division Match Schedule', 'All ' + label.toLowerCase() + ' matches, all fields',
          SD.sortGames(D, D.games.filter(g=>g.field&&g.time&&g.gender===v)), true);
      } else {
        const f = D.fields.find(x=>x.id===v);
        printGames((f?f.name:'Field') + ' Schedule', (f&&f.sub)||'', SD.sortGames(D, D.games.filter(g=>g.field===v)), true);
      }
    });
  });
  $('#btnPrintTeam').addEventListener('click', ()=>{
    const k = SD.parseTeamKey($('#prTeam').value);
    if(!k.name){ toast('Choose a team first'); return; }
    printGames(k.name + ' Schedule',
      (k.gender==='G'?'Girls':'Boys') + ' division \u00b7 three matches and field locations',
      SD.teamGames(D, k.name, k.gender), true);
  });
  $('#btnPrintPay').addEventListener('click', ()=>{
    paySheet(parseFloat($('#prRate').value)||0);
  });


  function printGridAdmin(title, subtitle, games, fieldFilter){
    const fields = D.fields.filter(f=>!fieldFilter || f.id===fieldFilter);
    const set = new Set(games.map(g=>g.id));
    let head = '<tr><th class="pg-time">Time</th>';
    fields.forEach(f=>{
      head += '<th>' + esc(f.name) + (f.sub ? '<span class="pg-sub">' + esc(f.sub) + '</span>' : '') + '</th>';
    });
    head += '</tr>';
    let body = '';
    D.times.forEach(time=>{
      let any = false, cells = '';
      fields.forEach(f=>{
        const gs = SD.gamesAt(D, f.id, time).filter(g=>set.has(g.id));
        if(gs.length){
          any = true;
          cells += '<td class="pg-cell">' + gs.map(g=>
            '<div class="pg-game ' + (g.gender==='G'?'g':'b') + '">'
            + '<div class="pg-badge">' + (g.gender==='G'?'GIRLS':'BOYS') + '</div>'
            + '<div class="pg-teams">' + esc(g.a) + ' <span>vs</span> ' + esc(g.b) + '</div>'
            + '</div>').join('') + '</td>';
        } else {
          cells += '<td class="pg-cell pg-empty"></td>';
        }
      });
      if(any) body += '<tr><td class="pg-time">' + esc(time) + '</td>' + cells + '</tr>';
    });
    $('#print-area').innerHTML = ''
      + '<div class="print-head"><img src="crest.png" alt=""><div>'
      + '<div class="ph-t">' + esc(title) + '</div>'
      + '<div class="ph-s">' + esc(subtitle) + '</div></div></div>'
      + '<table class="p-grid"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>'
      + '<div class="p-foot">' + esc(D.event.title) + ' \u00b7 ' + esc(D.event.date||'') + ' \u00b7 '
      + esc(D.event.venue||'') + ' \u00b7 ' + games.length + ' matches</div>';
    window.print();
  }

  $$('[data-pgrid]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const v = b.dataset.pgrid;
      if(v==='all'){
        printGridAdmin('Match Day Schedule', 'All matches, all fields',
          SD.sortGames(D, D.games.filter(g=>g.field&&g.time)), null);
      } else if(v==='G' || v==='B'){
        const label = v==='G' ? 'Girls' : 'Boys';
        printGridAdmin(label + ' Division Match Day Schedule', 'All ' + label.toLowerCase() + ' matches, all fields',
          SD.sortGames(D, D.games.filter(g=>g.field&&g.time&&g.gender===v)), null);
      } else {
        const f = D.fields.find(x=>x.id===v);
        printGridAdmin((f?f.name:'Field') + ' Schedule', (f&&f.sub)||'',
          SD.sortGames(D, D.games.filter(g=>g.field===v)), v);
      }
    });
  });

  function printGames(title, subtitle, games, showNum){
    const rows = games.map(g=>`<tr>
        <td class="p-num">${showNum && g.num ? '#'+esc(g.num) : ''}</td>
        <td>${esc(g.time||'TBD')}</td>
        <td>${esc(g.field?SD.fieldLabel(D,g.field):'TBD')}</td>
        <td class="p-g">${g.gender==='G'?'Girls':'Boys'}</td>
        <td>${esc(g.a||'TBD')} vs ${esc(g.b||'TBD')}</td>
      </tr>`).join('');
    $('#print-area').innerHTML = `
      <div class="print-head"><img src="crest.png" alt=""><div><div class="ph-t">${esc(title)}</div><div class="ph-s">${esc(subtitle)}</div></div></div>
      <table class="p-table">
        <thead><tr><th>Game</th><th>Time</th><th>Field</th><th>Division</th><th>Matchup</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="p-foot">${esc(D.event.title)} · ${esc(D.event.venue||'')} · ${games.length} matches</div>`;
    window.print();
  }

  /* ---------------- settings ---------------- */
  function fillSettingsTab(){
    $('#stTitle').value = D.event.title||'';
    $('#stSub').value   = D.event.subtitle||'';
    $('#stDate').value  = D.event.date||'';
    $('#stVenue').value = D.event.venue||'';
    $('#taTimes').value = (D.times||[]).join('\n');
    renderFieldList();
  }
  function renderFieldList(){
    $('#fieldList').innerHTML = D.fields.map((f,i)=>`
      <div style="display:flex;gap:9px;margin-bottom:9px;align-items:center;flex-wrap:wrap">
        <input type="text" value="${esc(f.name)}" data-fid="${f.id}" data-k="name" style="max-width:170px">
        <input type="text" value="${esc(f.sub||'')}" data-fid="${f.id}" data-k="sub" placeholder="Sub-label" style="max-width:230px">
        <button class="btn sm danger" data-delfield="${f.id}">Remove</button>
      </div>`).join('');
    $$('#fieldList input').forEach(inp=>{
      inp.addEventListener('change', ()=>{
        const f = D.fields.find(x=>x.id===inp.dataset.fid);
        if(f){ f[inp.dataset.k] = inp.value; save(); renderBoard(); }
      });
    });
    $$('#fieldList [data-delfield]').forEach(b=>{
      b.addEventListener('click', ()=>{
        const id = b.dataset.delfield;
        if(D.games.some(g=>g.field===id)){ toast('Move those matches first'); return; }
        pushUndo();
        D.fields = D.fields.filter(f=>f.id!==id);
        D.blocked = D.blocked.filter(b=>b[0]!==id);
        save(); renderFieldList(); renderBoard();
      });
    });
  }
  ['stTitle','stSub','stDate','stVenue'].forEach(id=>{
    $('#'+id).addEventListener('change', ()=>{
      D.event.title = $('#stTitle').value;
      D.event.subtitle = $('#stSub').value;
      D.event.date = $('#stDate').value;
      D.event.venue = $('#stVenue').value;
      save();
    });
  });
  $('#btnAddField').addEventListener('click', ()=>{
    pushUndo();
    let n = D.fields.length+1;
    const id = 'f'+n;
    D.fields.push({id, name:'Field '+n, sub:''});
    save(); renderFieldList(); renderBoard();
  });
  $('#btnSaveTimes').addEventListener('click', ()=>{
    pushUndo();
    D.times = $('#taTimes').value.split('\n').map(s=>s.trim()).filter(Boolean);
    save(); renderBoard(); toast('Time slots saved');
  });
  $('#btnSavePass').addEventListener('click', ()=>{
    const p = $('#stPass').value.trim();
    if(p.length < 4){ toast('Use at least 4 characters'); return; }
    SD.setPass(p); $('#stPass').value=''; toast('Password updated');
  });

  /* ---------------- publish ---------------- */
  function makeLink(div){
    const enc = SD.encode(publicCopy());
    const base = location.href.replace(/admin\.html.*$/,'index.html');
    const url = base + (div ? '?d=' + div : '') + '#s=' + enc;
    $('#linkBox').style.display = '';
    $('#shareLink').value = url;
    $('#btnOpenLink').href = url;
    $('#linkLen').textContent = url.length + ' characters. Works in email, text, or a QR code.'
      + (div ? ' Opens already filtered to ' + (div==='G'?'girls':'boys') + '.' : '');
    SD.publish(D);
    toast(div ? (div==='G'?'Girls':'Boys') + ' link ready' : 'Link ready');
  }
  $('#btnGenLink').addEventListener('click', ()=> makeLink(''));
  $('#btnGenLinkG').addEventListener('click', ()=> makeLink('G'));
  $('#btnGenLinkB').addEventListener('click', ()=> makeLink('B'));
  $('#btnCopy').addEventListener('click', async ()=>{
    const el = $('#shareLink');
    el.select();
    try{ await navigator.clipboard.writeText(el.value); toast('Copied'); }
    catch(e){ document.execCommand('copy'); toast('Copied'); }
  });
  /* ---------- publish to live site ---------- */
  // Invoice amounts are private, so they never go into the public file or share link.
  function publicCopy(){
    const c = SD.clone(D);
    delete c.invoices;
    return c;
  }

  function publishFile(){
    /* Bump the revision on every publish so other browsers know the file
       changed and drop their old cached copy instead of showing it. */
    D.rev = 'r' + Date.now();
    const body = JSON.stringify(publicCopy(), null, 2);
    const header =
      '/* ============================================================\n' +
      '   2027 El Reno Spring Classic - LIVE PUBLISHED SCHEDULE\n' +
      '   Published: ' + new Date().toLocaleString() + '\n' +
      '   ------------------------------------------------------------\n' +
      '   This file is what the public site actually shows.\n' +
      '   Replace the existing published-data.js with this file.\n' +
      '   ============================================================ */\n';
    const text = header + 'window.PUBLISHED_DATA = ' + body + ';\n';
    const blob = new Blob([text], {type:'application/javascript'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'published-data.js';
    a.click();
    URL.revokeObjectURL(a.href);

    SD.publish(D);
    const n = D.games.length;
    $('#pubStat').textContent = 'Ready. ' + n + ' matches packed into the file. '
      + 'Attach published-data.js in the chat and say "publish" to make it live for everyone.';
    toast('Publish file downloaded');
  }
  $('#btnPublishFile').addEventListener('click', publishFile);

  $('#btnExport').addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(D,null,2)], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'el-reno-soccer-schedule.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#btnImport').addEventListener('click', ()=> $('#fileImport').click());
  $('#fileImport').addEventListener('change', e=>{
    const f = e.target.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = ()=>{
      try{
        const data = JSON.parse(r.result);
        if(!data.games) throw new Error('bad file');
        pushUndo();
        const keepInv = D.invoices;
        D = data;
        if(!D.invoices && keepInv) D.invoices = keepInv;
        save(); renderAll(); toast('Imported');
      }catch(err){ toast('Could not read that file'); }
    };
    r.readAsText(f);
  });
  $('#btnResetAll').addEventListener('click', ()=>{
    if(!confirm('Reset everything back to the original schedule?')) return;
    pushUndo();
    const keepInv = D.invoices;
    D = SD.clone(DEFAULT_DATA);
    if(keepInv) D.invoices = keepInv;
    save(); renderAll(); toast('Reset complete');
  });


  /* ---------------- officials tab ---------------- */
  function officialRows(){
    return SD.sortGames(D, D.games.filter(g=>g.field&&g.time));
  }

  function renderOfficials(){
    const tb = $('#offTable');
    if(!tb) return;
    const games = officialRows();
    let html = '<thead><tr>'
      + '<th class="c-num">Board #</th>'
      + '<th class="c-gno">Arbiter #</th>'
      + '<th class="c-time">Time</th>'
      + '<th class="c-field">Field</th>'
      + '<th class="c-div">Div</th>'
      + '<th>Matchup</th>'
      + '<th class="c-off">Official 1</th>'
      + '<th class="c-off">Official 2</th>'
      + '</tr></thead><tbody>';
    games.forEach(g=>{
      html += '<tr data-id="' + esc(g.id) + '">'
        + '<td class="c-num">' + (g.num ? esc(g.num) : '-') + '</td>'
        + '<td class="c-gno"><input class="cell-in mono" data-k="gno" value="' + esc(g.gno||'') + '" placeholder="00000"></td>'
        + '<td class="c-time">' + esc(g.time||'') + '</td>'
        + '<td class="c-field">' + esc(SD.fieldLabel(D, g.field)) + '</td>'
        + '<td class="c-div"><span class="div-tag ' + (g.gender==='G'?'g':'b') + '">' + (g.gender==='G'?'G':'B') + '</span></td>'
        + '<td>' + esc(g.a) + ' vs ' + esc(g.b) + '</td>'
        + '<td class="c-off"><input class="cell-in" data-k="o1" value="' + esc(g.o1||'') + '" placeholder="Name"></td>'
        + '<td class="c-off"><input class="cell-in" data-k="o2" value="' + esc(g.o2||'') + '" placeholder="Name"></td>'
        + '</tr>';
    });
    html += '</tbody>';
    tb.innerHTML = html;

    tb.querySelectorAll('input.cell-in').forEach(inp=>{
      inp.addEventListener('input', ()=>{
        const tr = inp.closest('tr');
        const g = D.games.find(x=>x.id===tr.dataset.id);
        if(!g) return;
        const k = inp.dataset.k;
        g[k] = inp.value.trim();
        save();
      });
      inp.addEventListener('blur', ()=>{ updateGnoStat(); });
    });

    updateGnoStat();
    renderOffPayList();
  }

  function updateGnoStat(){
    const el = $('#gnoStat');
    if(!el) return;
    const games = officialRows();
    const withNo = games.filter(g=>g.gno).length;
    const withOff = games.filter(g=>g.o1||g.o2).length;
    el.textContent = games.length + ' matches on the schedule. '
      + withNo + ' have an official game number. '
      + withOff + ' have at least one official named.';
  }

  function splitLine(line){
    if(line.indexOf('\t') > -1) return line.split('\t').map(x=>x.trim()).filter(x=>x!=='');
    return line.split(',').map(x=>x.trim()).filter(x=>x!=='');
  }

  $('#btnAssignGno').addEventListener('click', ()=>{
    const raw = ($('#taGno').value || '').split(/\r?\n/).map(l=>l.trim()).filter(l=>l!=='');
    if(!raw.length){ toast('Paste some game numbers first'); return; }
    const games = officialRows();
    if(!games.length){ toast('No scheduled matches to assign'); return; }
    pushUndo();
    let n = 0;
    raw.forEach((line, i)=>{
      if(i >= games.length) return;
      const parts = splitLine(line);
      if(!parts.length) return;
      const g = games[i];
      g.gno = parts[0];
      if(parts.length > 1) g.o1 = parts[1];
      if(parts.length > 2) g.o2 = parts[2];
      n++;
    });
    save();
    renderOfficials();
    toast('Assigned ' + n + ' game number' + (n===1?'':'s'));
    $('#gnoStat').textContent += ' Assigned ' + n + ' of ' + raw.length + ' pasted lines.';
  });

  $('#btnClearGno').addEventListener('click', ()=>{
    if(!confirm('Clear every game number and official name?')) return;
    pushUndo();
    D.games.forEach(g=>{ g.gno=''; g.o1=''; g.o2=''; });
    save();
    renderOfficials();
    toast('Cleared all game numbers');
  });

  function paySheet(rate){
    const games = officialRows();
    const rows = games.map(g=>'<tr>'
      + '<td class="p-num">' + (g.num ? esc(g.num) : '-') + '</td>'
      + '<td class="p-gno">' + esc(g.gno || '-') + '</td>'
      + '<td>' + esc(g.time||'') + '</td>'
      + '<td>' + esc(SD.fieldName(D, g.field)) + '</td>'
      + '<td>' + esc(g.a) + ' vs ' + esc(g.b) + '</td>'
      + '<td>' + esc(g.o1 || '') + '</td>'
      + '<td>' + esc(g.o2 || '') + '</td>'
      + '<td style="text-align:right">' + (rate ? '$' + rate.toFixed(2) : '') + '</td>'
      + '</tr>').join('');
    const total = rate ? rate * games.length : 0;
    const missing = games.filter(g=>!g.gno).length;
    $('#print-area').innerHTML = ''
      + '<div class="print-head"><img src="crest.png" alt=""><div>'
      + '<div class="ph-t">Officials Payment Sheet</div>'
      + '<div class="ph-s">' + esc(D.event.title) + ' \u00b7 ' + esc(D.event.date||'') + ' \u00b7 ' + games.length + ' matches'
      + (rate ? ' \u00b7 $' + rate.toFixed(2) + ' per game' : '') + '</div></div></div>'
      + '<table class="p-table"><thead><tr>'
      + '<th>Board #</th><th>Official Game #</th><th>Time</th><th>Field</th>'
      + '<th>Matchup</th><th>Official 1</th><th>Official 2</th><th style="text-align:right">Fee</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table>'
      + (rate ? '<div style="margin-top:12pt;text-align:right;font-size:12pt;font-weight:700">Total: $' + total.toFixed(2) + '</div>' : '')
      + '<div class="p-foot">Official game numbers come from the assigning site. '
      + (missing ? missing + ' match' + (missing===1?'':'es') + ' still need a number.' : 'All matches have a number.')
      + '</div>';
    window.print();
  }

  $('#btnPrintPay2').addEventListener('click', ()=>{
    paySheet(parseFloat($('#prRate2').value)||0);
  });

  /* ---------------- individual official pay sheets ---------------- */

  // Group every scheduled match by official name. A name can appear in the
  // Official 1 or Official 2 column, and the same person can work many games.
  function officialIndex(){
    const games = officialRows();
    const map = new Map();
    games.forEach(g=>{
      [g.o1, g.o2].forEach(raw=>{
        const name = (raw||'').trim().replace(/\s+/g,' ');
        if(!name) return;
        const key = name.toLowerCase();
        if(!map.has(key)) map.set(key, {key:key, name:name, games:[]});
        const rec = map.get(key);
        if(rec.games.indexOf(g) === -1) rec.games.push(g);
      });
    });
    return Array.from(map.values()).sort((a,b)=>a.name.localeCompare(b.name));
  }

  function offPayRate(){
    const el = $('#prRate3');
    const v = el ? parseFloat(el.value) : 50;
    return isNaN(v) ? 0 : v;
  }

  function renderOffPayList(){
    const box = $('#offPayList');
    if(!box) return;
    const list = officialIndex();
    const rate = offPayRate();
    if(!list.length){
      box.innerHTML = '<p class="hint" style="margin:14px 0 0">No official names yet. Type names into the Official 1 and Official 2 columns above and they will appear here.</p>';
      return;
    }
    let html = '<table class="off-pay-table"><thead><tr>'
      + '<th>Official</th><th class="op-c">Matches</th><th>Arbiter numbers</th>'
      + '<th class="op-r">Total</th><th></th>'
      + '</tr></thead><tbody>';
    list.forEach(o=>{
      const nums = o.games.map(g=>g.gno).filter(Boolean);
      const money = rate ? '$' + (rate * o.games.length).toFixed(2) : '-';
      html += '<tr>'
        + '<td class="op-name">' + esc(o.name) + '</td>'
        + '<td class="op-c">' + o.games.length + '</td>'
        + '<td class="op-nums">' + (nums.length ? esc(nums.join(', ')) : '<span class="op-warn">no numbers yet</span>') + '</td>'
        + '<td class="op-r">' + money + '</td>'
        + '<td class="op-r"><button class="btn sm" data-print-off="' + esc(o.key) + '">Print sheet</button></td>'
        + '</tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
    box.querySelectorAll('[data-print-off]').forEach(btn=>{
      btn.addEventListener('click', ()=> printOfficialSheets([btn.dataset.printOff], offPayRate()));
    });
  }

  // Build one printable page for a single official.
  function officialSheetHtml(o, rate, addBreak){
    const n = o.games.length;
    const total = rate * n;
    const rows = o.games.map(g=>'<tr>'
      + '<td class="p-gno">' + esc(g.gno || '-') + '</td>'
      + '<td>' + esc(g.time||'') + '</td>'
      + '<td>' + esc(SD.fieldName(D, g.field)) + '</td>'
      + '<td>' + (g.gender==='G' ? 'Girls' : 'Boys') + '</td>'
      + '<td>' + esc(g.a) + ' vs ' + esc(g.b) + '</td>'
      + '<td style="text-align:right">' + (rate ? '$' + rate.toFixed(2) : '') + '</td>'
      + '</tr>').join('');
    const missing = o.games.filter(g=>!g.gno).length;
    return '<div class="p-sheet inv-sheet' + (addBreak ? ' p-break' : '') + '">'
      + '<div class="print-head"><img src="crest.png" alt=""><div>'
      + '<div class="ph-t">Official Pay Sheet</div>'
      + '<div class="ph-s">' + esc(D.event.title) + ' \u00b7 ' + esc(D.event.date||'') + ' \u00b7 ' + esc(D.event.venue||'') + '</div>'
      + '</div></div>'
      + '<div class="p-off-name">' + esc(o.name) + '</div>'
      + '<table class="p-table"><thead><tr>'
      + '<th>Arbiter #</th><th>Time</th><th>Field</th><th>Div</th><th>Matchup</th>'
      + '<th style="text-align:right">Fee</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table>'
      + '<table class="p-sum"><tbody>'
      + '<tr><td>Matches worked</td><td class="p-sum-v">' + n + '</td></tr>'
      + '<tr><td>Rate per game</td><td class="p-sum-v">' + (rate ? '$' + rate.toFixed(2) : '-') + '</td></tr>'
      + '<tr class="p-sum-total"><td>Total due</td><td class="p-sum-v">' + (rate ? '$' + total.toFixed(2) : '-') + '</td></tr>'
      + '</tbody></table>'
      + '<div class="p-sign"><div class="p-sign-line"></div><div class="p-sign-lbl">Official signature</div></div>'
      + '<div class="p-foot">Arbiter numbers come from the Arbiter Sports assigning app. '
      + (missing ? missing + ' match' + (missing===1?'':'es') + ' on this sheet still need a number.' : 'All matches on this sheet have a number.')
      + '</div></div>';
  }

  function printOfficialSheets(keys, rate){
    const list = officialIndex();
    let chosen = list;
    if(keys && keys.length) chosen = list.filter(o=>keys.indexOf(o.key) > -1);
    if(!chosen.length){ toast('No officials to print'); return; }
    $('#print-area').innerHTML = chosen.map((o,i)=> officialSheetHtml(o, rate, i>0)).join('');
    window.print();
  }

  $('#btnPrintAllOff').addEventListener('click', ()=>{
    printOfficialSheets(null, offPayRate());
  });

  const rateBox = $('#prRate3');
  if(rateBox){
    rateBox.addEventListener('input', renderOffPayList);
    rateBox.addEventListener('change', renderOffPayList);
  }


  /* ---------------- invoice tab ----------------
     Ported from the COPA El Reno invoice page so both tournaments bill the
     same way. El Reno is the host school and is never billed. One invoice
     holds every team a school is paying for, so a school entering a boys and
     a girls side gets a single document. */

  const INV_DEFAULTS = {
    fee: 300,
    from: 'EL RENO HIGH SCHOOL SOCCER',
    payable: 'El Reno High School Soccer',
    attn: 'Anthony Klipp',
    address: '100 S. Bickford Ave., El Reno, OK 73036',
    contact: 'If you have any questions concerning this invoice, contact Anthony Klipp, 405-320-3303, aklipp@elrenops.org'
  };

  const invState = { edit: null };

  /* The host school enters teams but never pays an entry fee. */
  function isHostTeam(name){
    return /^el\s*reno\b/i.test(String(name || '').trim());
  }

  function invStore(){
    if(!D.invoices || typeof D.invoices !== 'object' || Array.isArray(D.invoices)){
      D.invoices = {};
    }
    const i = D.invoices;
    if(!i.settings || typeof i.settings !== 'object') i.settings = {};
    Object.keys(INV_DEFAULTS).forEach(k=>{
      if(i.settings[k] === undefined || i.settings[k] === '') i.settings[k] = INV_DEFAULTS[k];
    });
    if(!Array.isArray(i.list)) i.list = [];
    migrateInvoices(i);
    return i;
  }

  /* Older builds stored one invoice per team in a map plus a separate custom
     list. Fold whatever is there into the single list so nothing is lost. */
  function migrateInvoices(i){
    if(i.teams && typeof i.teams === 'object'){
      Object.keys(i.teams).forEach(k=>{
        const t = i.teams[k] || {};
        const parts = SD.parseTeamKey(k);
        if(!parts.name || isHostTeam(parts.name)) return;
        i.list.push({
          id: 'inv' + Math.random().toString(36).slice(2, 9),
          no: t.num || '',
          to: parts.name,
          attn: '',
          date: (D.event && D.event.date) || '',
          teams: [{ gender: parts.gender, name: parts.name }],
          extra: [],
          note: t.note || ''
        });
      });
      delete i.teams;
    }
    if(Array.isArray(i.custom)){
      i.custom.forEach(c=>{
        i.list.push({
          id: c.id || ('inv' + Math.random().toString(36).slice(2, 9)),
          no: c.num || '',
          to: c.to || '',
          attn: '',
          date: c.date || (D.event && D.event.date) || '',
          teams: [],
          extra: (c.items || []).map(x=>({
            label: x.desc || '', amount: Number(x.amt) || 0, qty: Number(x.qty) || 1
          })),
          note: c.note || ''
        });
      });
      delete i.custom;
    }
  }

  function invSettings(){ return invStore().settings; }
  function invoiceFee(){ return Number(invSettings().fee) || 0; }
  function invoiceList(){ return invStore().list; }

  function money(n){
    const v = Math.round((Number(n) || 0) * 100) / 100;
    const body = Math.abs(v) % 1 === 0 ? String(Math.abs(v)) : Math.abs(v).toFixed(2);
    return (v < 0 ? '-$' : '$') + body;
  }

  /* Every team that owes an entry fee, in schedule order. */
  function billableTeams(){
    const out = [];
    ['G', 'B'].forEach(k=>{
      SD.teamsIn(D, k).forEach(name=>{
        if(isHostTeam(name)) return;
        out.push({ gender: k, name: name, div: k === 'G' ? 'Girls' : 'Boys' });
      });
    });
    return out;
  }

  function invDateLabel(v){
    const s = String(v || '').trim();
    /* The event date is stored MM/DD/YYYY. Accept ISO too so a date picker
       value always prints correctly. */
    if(/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) return s;
    if(/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(5, 7) + '/' + s.slice(8, 10) + '/' + s.slice(0, 4);
    return s;
  }

  function invTeamLabel(t){
    return (t.gender === 'B' ? 'Boys' : 'Girls') + ' | ' + (t.name || 'Unknown team');
  }

  function invoiceRows(inv){
    const fee = invoiceFee();
    const rows = [];
    ((inv && inv.teams) || []).forEach(t=>{
      rows.push({
        label: 'El Reno Spring Classic',
        sub: (t.gender === 'B' ? 'Boys' : 'Girls') + ' team, ' + t.name,
        amount: fee,
        qty: 1,
        total: fee
      });
    });
    ((inv && inv.extra) || []).forEach(x=>{
      const amt = Number(x.amount) || 0;
      const q = x.qty === undefined || x.qty === '' ? 1 : Number(x.qty) || 0;
      if(!x.label && !amt) return;
      rows.push({ label: x.label || 'Additional item', sub: '', amount: amt, qty: q, total: amt * q });
    });
    return rows;
  }

  function invoiceTotal(inv){
    return invoiceRows(inv).reduce((s, r)=> s + r.total, 0);
  }

  function billedMap(){
    const m = {};
    invoiceList().forEach(inv=>{
      (inv.teams || []).forEach(t=>{ m[t.gender + '|' + t.name] = inv.id; });
    });
    return m;
  }

  function nextInvoiceNo(){
    const day = String((D.event && D.event.date) || '');
    const mmdd = day.length >= 10 ? day.slice(0, 2) + day.slice(3, 5) : '0000';
    let max = 0;
    invoiceList().forEach(inv=>{
      const m = /(\d+)\s*$/.exec(String(inv.no || ''));
      if(m) max = Math.max(max, Number(m[1]));
    });
    return mmdd + '-' + (max + 1);
  }

  function newInvoiceId(){
    return 'inv' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
  }

  function blankInvoice(){
    return {
      id: newInvoiceId(),
      no: nextInvoiceNo(),
      to: '',
      attn: '',
      date: (D.event && D.event.date) || '',
      teams: [],
      extra: [],
      note: ''
    };
  }

  function renderInvSettings(){
    const s = invSettings();
    const panel = $('#pane-invoice');
    if(!panel) return;
    const fee = panel.querySelector('[data-invset="fee"]');
    if(fee && document.activeElement !== fee) fee.value = invoiceFee();
    ['from', 'payable', 'attn', 'address', 'contact'].forEach(k=>{
      const el = panel.querySelector('[data-invset="' + k + '"]');
      if(el && document.activeElement !== el) el.value = s[k];
    });
  }

  function renderInvList(){
    const tb = $('#invTable').querySelector('tbody');
    const list = invoiceList();
    let html = '';
    list.forEach(inv=>{
      const n = (inv.teams || []).length;
      html += '<tr data-invid="' + esc(inv.id) + '">'
        + '<td class="mono">#' + esc(inv.no) + '</td>'
        + '<td>' + esc(inv.to || 'No school named') + '</td>'
        + '<td>' + esc(inv.attn || '') + '</td>'
        + '<td>' + esc(invDateLabel(inv.date)) + '</td>'
        + '<td class="r">' + n + '</td>'
        + '<td class="r mono">' + esc(money(invoiceTotal(inv))) + '</td>'
        + '<td class="inv-actions">'
        + '<button class="btn sm" data-invedit="1">Edit</button>'
        + '<button class="btn sm" data-invprint="1">Print</button>'
        + '<button class="btn sm danger" data-invdel="1">Del</button>'
        + '</td></tr>';
    });
    tb.innerHTML = html;
    $('#invEmpty').style.display = list.length ? 'none' : '';
  }

  function renderInvTeams(){
    const tb = $('#invTeamTable').querySelector('tbody');
    const billed = billedMap();
    const fee = invoiceFee();
    let html = '';
    billableTeams().forEach(t=>{
      const key = t.gender + '|' + t.name;
      const invId = billed[key];
      let inv = null;
      invoiceList().forEach(x=>{ if(x.id === invId) inv = x; });
      html += '<tr data-bt="' + esc(key) + '">'
        + '<td>' + esc(t.name) + '</td>'
        + '<td><span class="div-tag ' + (t.gender === 'B' ? 'b' : 'g') + '">' + esc(t.div) + '</span></td>'
        + '<td class="r mono">' + esc(money(fee)) + '</td>'
        + '<td>' + (inv ? '<span class="inv-pill">#' + esc(inv.no) + '</span>'
                        : '<span class="inv-pill none">Not billed</span>') + '</td>'
        + '<td class="inv-actions">' + (inv
          ? '<button class="btn sm" data-btopen="' + esc(inv.id) + '">Open</button>'
          : '<button class="btn sm primary" data-btnew="1">Invoice</button>') + '</td>'
        + '</tr>';
    });
    tb.innerHTML = html;
  }

  function renderInvEditor(){
    const card = $('#invEditCard');
    if(!card) return;
    const inv = invState.edit;
    if(!inv){ card.style.display = 'none'; card.innerHTML = ''; return; }
    card.style.display = '';
    const billed = billedMap();
    const onThis = {};
    (inv.teams || []).forEach(t=>{ onThis[t.gender + '|' + t.name] = 1; });
    const opts = billableTeams().filter(t=>{
      return !onThis[t.gender + '|' + t.name];
    }).map(t=>{
      const k = t.gender + '|' + t.name;
      const other = billed[k] && billed[k] !== inv.id;
      return '<option value="' + esc(k) + '">' + esc(t.name) + ' | ' + esc(t.div)
        + (other ? ' (on another invoice)' : '') + '</option>';
    }).join('');
    const chips = (inv.teams || []).map((t, i)=>
      '<span class="inv-chip">' + esc(invTeamLabel(t))
      + '<button class="chip-x" data-rmteam="' + i + '" title="Remove">&#215;</button></span>'
    ).join('');
    const extras = (inv.extra || []).map((x, i)=>
      '<div class="inv-extrarow">'
      + '<input type="text" data-iex="' + i + '" data-iexf="label" placeholder="Description" value="' + esc(x.label || '') + '">'
      + '<input type="number" min="0" step="0.01" data-iex="' + i + '" data-iexf="amount" placeholder="Amount" value="'
        + esc(x.amount === undefined || x.amount === '' ? '' : x.amount) + '">'
      + '<input type="number" min="0" data-iex="' + i + '" data-iexf="qty" placeholder="Qty" value="'
        + esc(x.qty === undefined || x.qty === '' ? 1 : x.qty) + '">'
      + '<button class="btn sm danger" data-rmextra="' + i + '">Del</button>'
      + '</div>'
    ).join('');

    card.innerHTML =
      '<div class="panel-head"><h2>Edit invoice</h2>'
      + '<span class="hint">Add every team this school is paying for to the same document.</span></div>'
      + '<div class="panel-body">'
      + '<div class="form-2">'
        + '<div class="form-row"><label>Invoice no</label><input type="text" data-ie="no" value="' + esc(inv.no) + '"></div>'
        + '<div class="form-row"><label>Date</label><input type="date" data-ie="date" value="' + esc(inv.date) + '"></div>'
        + '<div class="form-row"><label>Issued to</label><input type="text" data-ie="to" placeholder="School name" value="' + esc(inv.to) + '"></div>'
        + '<div class="form-row"><label>Attn</label><input type="text" data-ie="attn" placeholder="Contact name" value="' + esc(inv.attn) + '"></div>'
      + '</div>'
      + '<h4 class="inv-sub">Teams on this invoice</h4>'
      + '<div class="inv-pick"><select id="invTeamPick">'
        + (opts || '<option value="">No teams left to add</option>') + '</select>'
        + '<button class="btn sm primary" id="btnInvAddTeam">Add team</button></div>'
      + '<div class="inv-chips">' + (chips || '<span class="inv-none">No teams added yet.</span>') + '</div>'
      + '<h4 class="inv-sub">Extra line items</h4>'
      + '<div class="inv-extras">' + extras + '</div>'
      + '<button class="btn sm" id="btnInvAddExtra">Add line item</button>'
      + '<div class="form-row" style="margin-top:12px"><label>Note printed on the invoice</label>'
        + '<input type="text" data-ie="note" value="' + esc(inv.note || '') + '"></div>'
      + '<div class="inv-summary"><span>Invoice total</span><b id="invTotal">'
        + esc(money(invoiceTotal(inv))) + '</b></div>'
      + '<div class="btn-row" style="margin-top:12px">'
        + '<button class="btn primary" id="btnInvSave">Save invoice</button>'
        + '<button class="btn" id="btnInvPrint">Print this invoice</button>'
        + '<button class="btn" id="btnInvCancel">Close</button>'
      + '</div></div>';
  }

  function renderInvoices(){
    if(!$('#pane-invoice')) return;
    renderInvSettings();
    renderInvList();
    renderInvTeams();
    renderInvEditor();
  }

  function addTeamToEdit(){
    const sel = $('#invTeamPick');
    if(!sel || !sel.value || !invState.edit) return;
    const i = sel.value.indexOf('|');
    invState.edit.teams.push({ gender: sel.value.slice(0, i), name: sel.value.slice(i + 1) });
    renderInvEditor();
  }

  function saveInvoice(){
    const inv = invState.edit;
    if(!inv) return;
    if(!inv.to){ toast('Name the school on the invoice'); return; }
    if(!(inv.teams || []).length && !(inv.extra || []).length){ toast('Add a team or a line item'); return; }
    const list = invoiceList();
    let idx = -1;
    list.forEach((x, i)=>{ if(x.id === inv.id) idx = i; });
    if(idx > -1) list[idx] = SD.clone(inv);
    else list.push(SD.clone(inv));
    save();
    invState.edit = null;
    renderInvoices();
    toast('Invoice saved');
  }

  /* One invoice per school, matching boys and girls teams that share a name. */
  function buildInvoices(){
    const billed = billedMap();
    const groups = {};
    const order = [];
    billableTeams().forEach(t=>{
      const key = t.gender + '|' + t.name;
      if(billed[key]) return;
      const g = t.name.trim().toLowerCase();
      if(!groups[g]){ groups[g] = { name: t.name.trim(), teams: [] }; order.push(g); }
      groups[g].teams.push({ gender: t.gender, name: t.name });
    });
    if(!order.length){ toast('Every team already has an invoice'); return; }
    order.forEach(g=>{
      const grp = groups[g];
      const inv = blankInvoice();
      inv.to = grp.name;
      inv.teams = grp.teams;
      invoiceList().push(inv);
    });
    save();
    renderInvoices();
    toast(order.length + (order.length === 1 ? ' invoice created' : ' invoices created'));
  }

  function invoiceSheetHtml(inv, addBreak){
    const s = invSettings();
    const rows = invoiceRows(inv);
    const total = invoiceTotal(inv);
    let items = rows.map(r=>
      '<tr><td class="iv-desc"><span class="iv-lbl">' + esc(r.label) + '</span>'
      + (r.sub ? '<span class="iv-sub">' + esc(r.sub) + '</span>' : '') + '</td>'
      + '<td class="iv-c">' + esc(money(r.amount)) + '</td>'
      + '<td class="iv-c">' + esc(r.qty) + '</td>'
      + '<td class="iv-r">' + esc(money(r.total)) + '</td></tr>'
    ).join('');
    if(!items) items = '<tr><td class="iv-desc" colspan="4">No line items.</td></tr>';
    return '<div class="inv-sheet' + (addBreak ? ' inv-break' : '') + '">'
      + '<table class="iv-page"><tbody>'
      + '<tr><td class="iv-top">'
      + '<div class="iv-head"><div class="iv-from">' + esc(s.from) + '</div>'
      + '<img class="iv-crest" src="crest.png" alt="El Reno crest"></div>'
      + '<div class="iv-meta"><div class="iv-to">'
        + '<div class="iv-cap">Issued to:</div>'
        + '<div class="iv-name">' + esc(inv.to || '') + '</div>'
        + (inv.attn ? '<div class="iv-attn">Attn: ' + esc(inv.attn) + '</div>' : '') + '</div>'
      + '<div class="iv-no">'
        + '<div class="iv-cap">Invoice no:</div>'
        + '<div class="iv-num">#' + esc(inv.no) + '</div>'
        + '<div class="iv-date">' + esc(invDateLabel(inv.date)) + '</div>'
      + '</div></div>'
      + '<table class="iv-table"><thead><tr><th>Description</th><th class="iv-c">Unit price</th>'
      + '<th class="iv-c">Qty</th><th class="iv-r">Total</th></tr></thead><tbody>' + items + '</tbody></table>'
      + '<div class="iv-totalrow"><span>Total</span><span>' + esc(money(total)) + '</span></div>'
      + '<div class="iv-due"><span>Amount due</span><span>' + esc(money(total)) + '</span></div>'
      + (inv.note ? '<div class="iv-note">' + esc(inv.note) + '</div>' : '')
      + '</td></tr>'
      + '<tr><td class="iv-bot">'
      + '<div class="iv-thanks">Thank you for being part of the 2027 El Reno Spring Classic.</div>'
      + '<div class="iv-pay"><div class="iv-cap">Make checks payable to:</div>'
        + '<div>' + esc(s.payable) + '</div>'
        + '<div>Attn: ' + esc(s.attn) + '</div>'
        + '<div>' + esc(s.address) + '</div></div>'
      + '<div class="iv-foot">' + esc(s.contact) + '</div>'
      + '</td></tr>'
      + '</tbody></table>'
      + '</div>';
  }

  function printInvoices(list){
    if(!list.length){ toast('No invoices to print'); return; }
    $('#print-area').innerHTML = list.map((inv, i)=> invoiceSheetHtml(inv, i < list.length - 1)).join('');
    window.print();
  }

  function bindInvoices(){
    const panel = $('#pane-invoice');
    if(!panel) return;

    panel.addEventListener('input', e=>{
      const el = e.target;
      if(el.dataset && el.dataset.invset){
        const k = el.dataset.invset;
        invSettings()[k] = k === 'fee' ? (Number(el.value) || 0) : el.value;
        save();
        if(k === 'fee'){ renderInvTeams(); renderInvEditor(); }
        return;
      }
      if(el.dataset && el.dataset.ie){
        if(!invState.edit) return;
        invState.edit[el.dataset.ie] = el.value;
        const tot = $('#invTotal');
        if(tot) tot.textContent = money(invoiceTotal(invState.edit));
        return;
      }
      if(el.dataset && el.dataset.iex !== undefined){
        if(!invState.edit) return;
        const i = Number(el.dataset.iex);
        const f = el.dataset.iexf;
        invState.edit.extra[i][f] = f === 'label' ? el.value : (el.value === '' ? '' : Number(el.value));
        const tot2 = $('#invTotal');
        if(tot2) tot2.textContent = money(invoiceTotal(invState.edit));
      }
    });

    panel.addEventListener('click', e=>{
      const b = e.target.closest('button');
      if(!b) return;

      if(b.id === 'btnNewInv'){ invState.edit = blankInvoice(); renderInvEditor(); return; }
      if(b.id === 'btnBuildInv'){ buildInvoices(); return; }
      if(b.id === 'btnPrintAllInv'){ printInvoices(invoiceList()); return; }
      if(b.id === 'btnInvAddTeam'){ addTeamToEdit(); return; }
      if(b.id === 'btnInvSave'){ saveInvoice(); return; }
      if(b.id === 'btnInvCancel'){ invState.edit = null; renderInvEditor(); return; }
      if(b.id === 'btnInvPrint'){ if(invState.edit) printInvoices([invState.edit]); return; }
      if(b.id === 'btnInvAddExtra'){
        if(!invState.edit) return;
        invState.edit.extra.push({ label: '', amount: '', qty: 1 });
        renderInvEditor();
        return;
      }

      const tr = b.closest('tr');
      if(tr && tr.dataset.invid){
        const id = tr.dataset.invid;
        let inv = null;
        invoiceList().forEach(x=>{ if(x.id === id) inv = x; });
        if(!inv) return;
        if(b.dataset.invedit){ invState.edit = SD.clone(inv); renderInvEditor(); return; }
        if(b.dataset.invprint){ printInvoices([inv]); return; }
        if(b.dataset.invdel){
          if(!confirm('Delete invoice #' + inv.no + '?')) return;
          const list = invoiceList();
          const i = list.findIndex(x=>x.id === id);
          if(i > -1) list.splice(i, 1);
          if(invState.edit && invState.edit.id === id) invState.edit = null;
          save();
          renderInvoices();
          toast('Invoice deleted');
          return;
        }
      }

      if(tr && tr.dataset.bt){
        const key = tr.dataset.bt;
        const i = key.indexOf('|');
        const gender = key.slice(0, i);
        const name = key.slice(i + 1);
        if(b.dataset.btnew){
          const inv = blankInvoice();
          inv.to = name;
          inv.teams = [{ gender: gender, name: name }];
          invState.edit = inv;
          renderInvEditor();
          return;
        }
        if(b.dataset.btopen){
          let inv = null;
          invoiceList().forEach(x=>{ if(x.id === b.dataset.btopen) inv = x; });
          if(inv){ invState.edit = SD.clone(inv); renderInvEditor(); }
          return;
        }
      }

      if(b.dataset.rmteam !== undefined && invState.edit){
        invState.edit.teams.splice(Number(b.dataset.rmteam), 1);
        renderInvEditor();
        return;
      }
      if(b.dataset.rmextra !== undefined && invState.edit){
        invState.edit.extra.splice(Number(b.dataset.rmextra), 1);
        renderInvEditor();
        return;
      }
    });
  }

  bindInvoices();

  /* ---------------- render all ---------------- */
  function renderAll(){
    renderBoard();
    renderTray();
    renderPool();
    fillTeamsTab();
    fillPrintTab();
    fillSettingsTab();
    renderOfficials();
    renderInvoices();
  }

  // keyboard: escape closes drawer
  document.addEventListener('keydown', e=>{ if(e.key==='Escape') closeEditor(); });
})();
