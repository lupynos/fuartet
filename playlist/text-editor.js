'use strict';
const txtFormat = (() => {
  const key = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const encode = s => /[|\r\n]|^(?:["#+=~-]|\/\/)|^\s|\s$/.test(s) ? JSON.stringify(s) : s;
  const line = s => {
    if (isMarker(s)) return (s.type === 'break' ? '--- PAUZA' : '--- PŘÍDAVEK') + (s.note ? ' | ' + encode(s.note) : '');
    return [encode(s.name), s.bpm || '~', encode(s.note) || '~'].join(' | ');
  };
  function format(state, mode, portable = false) {
    const sections = [];
    if (mode !== 'library') {
      const songs = state.songs.map(s => {
        const original = state.repertoire.find(r => r.name === s.name);
        if (!original && !isMarker(s)) return '= ' + line(s);
        return !portable && original && line(original) === line(s) ? encode(s.name) : line(s);
      });
      sections.push(['# KONCERT', encode(state.title), '', '# PLAYLIST', ...songs].join('\n'));
    }
    if (mode !== 'playlist') sections.push(['# REPERTOÁR', ...state.repertoire.map(s =>
      s.note ? [encode(s.name), s.bpm, encode(s.note)].join(' | ') : encode(s.name) + (s.bpm ? ' | ' + s.bpm : '')
    )].join('\n'));
    return sections.join('\n\n');
  }

  function fields(row) {
    const parts = [];
    while (true) {
      row = row.trim();
      if (row.startsWith('"')) {
        const token = row.match(/^"(?:\\.|[^"\\])*"/);
        if (!token) throw Error('Chybí koncové uvozovky.');
        try { parts.push(JSON.parse(token[0])); } catch { throw Error('Neplatný text v uvozovkách.'); }
        row = row.slice(token[0].length).trimStart();
        if (row && !row.startsWith('|')) throw Error('Za uvozovkami očekávám |.');
      } else {
        const value = row.split('|', 1)[0];
        parts.push(value.trim() === '~' ? '' : value.trim() || undefined);
        row = row.slice(value.length);
      }
      if (!row) return parts;
      if (parts.length >= 3) throw Error('Nejvýše tři pole. Text obsahující | dej do uvozovek.');
      row = row.slice(1);
    }
  }

  function nearest(name, choices) {
    let best = Math.min(4, Math.ceil(name.length / 3) + 1), result;
    for (const [candidate, item] of choices) {
      if (Math.abs(candidate.length - name.length) >= best) continue;
      const d = Array.from({length: name.length + 1}, (_, i) => i);
      for (let i = 1; i <= candidate.length; i++) {
        let prev = d[0]++;
        for (let j = 1; j <= name.length; j++) {
          const old = d[j];
          d[j] = Math.min(old + 1, d[j-1] + 1, prev + Number(name[j-1] !== candidate[i-1]));
          prev = old;
        }
      }
      if (d[name.length] < best) { best = d[name.length]; result = item.name; }
    }
    return result;
  }

  function parse(text, mode, base) {
    const errors = [], rows = {library: [], playlist: [], title: []}, headers = new Set();
    const fail = (n, message, extra) => errors.push({n, message, ...extra});
    let section = mode === 'all' ? null : mode;
    text.split(/\r\n?|\n/).forEach((raw, i) => {
      const row = raw.trim(), n = i + 1;
      if (!row || row.startsWith('//')) return;
      if (row.startsWith('#')) {
        section = ({koncert:'title', playlist:'playlist', 'repertoár':'library', repertoar:'library'})[key(row.slice(1))];
        if (!Object.hasOwn(rows, section)) { section = null; return fail(n, 'Neznámá hlavička sekce.'); }
        if (mode !== 'all' && (mode === 'library') !== (section === 'library')) return fail(n, 'Tato sekce patří do jiného režimu.');
        if (headers.has(section)) fail(n, 'Opakovaná hlavička.');
        headers.add(section);
      } else if (section) rows[section].push({row,n});
      else fail(n, 'Doplň # PLAYLIST nebo # REPERTOÁR.');
    });
    if (mode === 'all' && (!headers.has('library') || !headers.has('playlist'))) fail(1, 'Režim Vše vyžaduje # PLAYLIST i # REPERTOÁR.');
    const next = {...base, repertoire: mode === 'playlist' ? [...base.repertoire] : [], songs: mode === 'library' ? base.songs : []};
    if (headers.has('title')) {
      if (!headers.has('playlist')) fail(1, 'Za názvem koncertu chybí # PLAYLIST.');
      const title = rows.title[0];
      try {
        if (rows.title.length !== 1) throw Error('Pod # KONCERT patří jeden název, pak # PLAYLIST.');
        next.title = title.row.startsWith('"') ? JSON.parse(title.row) : title.row;
        if (!next.title.trim() || next.title.length > 200) throw Error();
      } catch (e) { fail(title?.n || 1, e instanceof SyntaxError || !e.message ? 'Neplatný název koncertu (1–200 znaků).' : e.message); }
    }
    if (rows.library.length > 1000 || rows.playlist.length > 300) {
      fail(rows.library[1000]?.n || rows.playlist[300].n, 'Limit je 1000 skladeb v repertoáru a 300 položek v playlistu.');
      return {next, errors};
    }
    const original = new Map(base.repertoire.map(r => [key(r.name), r]));
    const library = new Map(next.repertoire.map(r => [key(r.name), r]));
    if (mode === 'playlist' && library.size !== base.repertoire.length) fail(1, 'Nejdřív v režimu Repertoár rozliš duplicitní názvy.');
    const used = new Set();
    let encore = false;
    for (const group of ['library','playlist']) {
      const playlist = group === 'playlist';
      for (const {row,n} of rows[group]) {
        try {
          const add = /^\+\s/.test(row), standalone = playlist && /^=\s/.test(row);
          const marker = row.match(/^(---\s*(?:pauza|přídavek|pridavek)|[+-])(?:\s*\|\s*(.*))?$/i);
          const pause = row.match(/^-\s+(.+)$/);
          let song;
          if (marker || pause) {
            if (!playlist) throw Error('Pauza a přídavek patří do playlistu.');
            const type = marker && /^(?:\+|---\s*p[řr])/i.test(marker[1]) ? 'encore' : 'break';
            if (type === 'encore' && encore) throw Error('Přídavek smí být jen jeden.');
            if (type === 'encore') encore = true;
            const values = fields(marker?.[2] ?? pause?.[1] ?? '');
            if (values.length > 1) throw Error('Za pauzu nebo přídavek patří jen poznámka.');
            song = {type, name:type === 'break' ? 'Pauza' : 'Přídavek', bpm:'', note:values[0] || ''};
          } else {
            if (row.startsWith('---')) throw Error('Použij - pro pauzu nebo + pro přídavek.');
            const values = fields(add || standalone ? row.slice(1) : row);
            let [name,bpm,note] = values;
            if (!name?.trim() || name.length > 200) throw Error('Název musí mít 1–200 znaků.');
            if (values.length === 2 && bpm && !/^[+-]?\d/.test(bpm)) { note = bpm; bpm = undefined; }
            if (bpm && (!/^\d+$/.test(bpm) || +bpm < 20 || +bpm > 400)) throw Error('BPM musí být celé číslo od 20 do 400.');
            const k = key(name), source = library.get(k);
            if ((!playlist || add) && source) throw Error('Duplicitní skladba v repertoáru. Rozliš názvy nebo odeber +.');
            const copy = playlist && base.songs.find(s => !isMarker(s) && key(s.name) === k);
            if (playlist && !source && !copy && !add && !standalone) {
              fail(n, 'Neznámá skladba „' + name + '“. Oprav název nebo ji přidej.', {suggest: errors.length < 5 && nearest(k, library), add:true});
              continue;
            }
            const defaults = !standalone && !add ? source || copy : undefined;
            song = {name: defaults?.name || name.trim(), bpm:bpm === undefined ? defaults?.bpm ?? '' : bpm ? +bpm : '', note:note ?? defaults?.note ?? ''};
            if (!playlist || add) {
              const entry = {...song, id:original.get(k)?.id || id()};
              next.repertoire.push(entry);
              library.set(k, entry);
            }
            if (!playlist) {
              if (song.note.length > 1000) throw Error('Poznámka má více než 1000 znaků.');
              continue;
            }
            if (!standalone && library.has(k)) song.sourceId = library.get(k).id;
          }
          if (song.note.length > 1000) throw Error('Poznámka má více než 1000 znaků.');
          const available = base.songs.filter(s => !used.has(s.id) && (song.type ? s.type === song.type : !isMarker(s) && key(s.name) === key(song.name)));
          const old = available.find(s => line(s) === line(song)) || available[0];
          if (old) used.add(old.id);
          next.songs.push(old ? {...old, name:song.type ? old.name : song.name, bpm:song.bpm, note:song.note} : {...song, id:id()});
        } catch (e) { fail(n, e.message); }
      }
    }
    if (next.repertoire.length > 1000 || next.songs.length > 300) fail(1, 'Limit je 1000 skladeb v repertoáru a 300 položek v playlistu.');
    return {next, errors};
  }
  return {format, parse, line, encode};
})();

(() => {
  const dialog = $('txt'), input = $('txt-input'), info = $('txt-info');
  const modes = ['playlist','library','all'], backup = 'fuartet-txt-backup';
  let current, initial, candidate, pending, reading = false;
  const discard = () => !busy && !reading && (!txtDirty || confirm('Zahodit rozepsané změny v TXT editoru?'));
  const close = () => { txtDirty = false; dialog.close(); input.value = ''; pending = candidate = null; };
  $('txt-close').onclick = () => { if (discard()) close(); };
  dialog.oncancel = e => { e.preventDefault(); $('txt-close').onclick(); };
  function edit() {
    $('txt-review').hidden = false;
    $('txt-edit').hidden = false;
    $('txt-preview').hidden = true;
    info.textContent = '';
    input.focus();
  }
  function select(mode) {
    if (!discard()) return;
    loadText(mode);
  }
  function loadText(mode) {
    current = mode;
    for (const name of modes) $('txt-' + name).setAttribute('aria-pressed', String(mode === name));
    $('txt-hint').textContent = mode === 'library' ? 'Název | BPM | poznámka. Odebraný řádek smaže skladbu z repertoáru až po potvrzení.' :
      'Stačí název skladby. Pro pauzu napiš „- 15 minut“. Přídavek označ „+“. Pořadí určuješ řádky.';
    initial = input.value = txtFormat.format(data, mode, mode === 'all');
    input.scrollTop = 0;
    edit();
    validate();
  }
  for (const name of modes) $('txt-' + name).onclick = () => select(name);
  $('txt-open').onclick = () => {
    if (busy) return;
    dialog.showModal();
    $('txt-backup').hidden = !pref(backup, '');
    select(mode === 'library' ? 'library' : 'playlist');
  };
  $('txt-reset').onclick = () => select(current);
  $('txt-back').onclick = edit;
  dialog.onkeydown = event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    if (!busy && !reading && !$('txt-edit').hidden) $('txt-review').onclick();
  };
  input.onscroll = () => { $('txt-lines').scrollTop = input.scrollTop; };
  function validate() {
    info.textContent = '';
    txtDirty = input.value !== initial;
    const lines = input.value.split('\n');
    $('txt-lines').textContent = lines.map((_,i) => i+1).join('\n') + '\n\n';
    input.onscroll();
    const {next, errors} = txtFormat.parse(input.value, current, data);
    candidate = next;
    const panel = $('txt-errors');
    panel.replaceChildren();
    $('txt-review').disabled = !!errors.length;
    input.setAttribute('aria-invalid', String(!!errors.length));
    if (!errors.length) panel.append(element('span','','Zápis je v pořádku. Playlist (' + next.songs.length + ') · Repertoár (' + next.repertoire.length + ')'));
    for (const {n,message,suggest,add} of errors.slice(0,12)) {
      const row = element('div');
      row.append(button('Řádek ' + n, () => {
        const start = lines.slice(0,n-1).join('\n').length + Number(n>1);
        input.focus();
        input.setSelectionRange(start,start+lines[n-1].length);
        input.scrollTop = Math.max(0,(n-3)*24);
      }), ' ' + message + ' ');
      function replace(value) {
        lines[n-1] = value;
        input.value = lines.join('\n');
        validate();
      }
      if (suggest) row.append(button('Použít ' + suggest, () => replace(txtFormat.encode(suggest) + lines[n-1].trim().replace(/^(?:"(?:\\.|[^"\\])*"|[^|]*)/, ''))));
      if (add) row.append(button('Přidat do repertoáru', () => replace('+ ' + lines[n-1].trim())));
      panel.append(row);
    }
    if (errors.length > 12) panel.append('Dalších chyb: ' + (errors.length-12));
  }
  input.oninput = validate;
  $('txt-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(input.value); info.textContent = 'Zkopírováno.'; }
    catch { input.select(); info.textContent = 'Text je označený. Zkopíruj ho přes Ctrl+C.'; }
  };
  function download(name, text) {
    const link = element('a');
    link.href = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}));
    link.download = name + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  $('txt-download').onclick = () => download('fuartet-' + current, input.value);
  $('txt-backup').onclick = () => download('fuartet-zaloha', pref(backup,''));
  $('txt-import').onclick = () => $('txt-file').click();
  $('txt-file').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !discard()) return;
    reading = dialog.inert = true;
    try {
      if (file.size > 8000000) throw Error();
      const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if (!text.trim() || text.includes('\0')) throw Error();
      input.value = text;
      validate();
    } catch { info.textContent = 'Načti neprázdný TXT v UTF-8 do 8 MB.'; }
    finally { reading = dialog.inert = false; }
  };

  function diff() {
    const changes = [];
    let removed = false;
    if (storedState.title !== pending.title) changes.push('Koncert: ' + storedState.title + ' → ' + pending.title);
    for (const [field,label] of [['repertoire','Repertoár'],['songs','Playlist']]) {
      const before = storedState[field], after = pending[field], rows = [];
      const positions = new Map(before.map((s,i) => [s.id,i]));
      const remaining = new Set(after.map(s => s.id));
      before.forEach((s,i) => {
        if (remaining.has(s.id)) return;
        rows.push('− ' + (i+1) + '. ' + txtFormat.line(s));
        if (field === 'repertoire') removed = true;
      });
      after.forEach((s,i) => {
        const j = positions.get(s.id), value = txtFormat.line(s);
        if (j === undefined) rows.push('+ ' + (i+1) + '. ' + value);
        else if (txtFormat.line(before[j]) !== value) rows.push('~ ' + (j+1) + '. ' + txtFormat.line(before[j]) + ' → ' + (i+1) + '. ' + value);
        else if (i !== j) rows.push('↕ ' + (j+1) + ' → ' + (i+1) + '  ' + s.name);
      });
      if (rows.length) changes.push(label + ' (' + rows.length + ')\n' + rows.join('\n'));
    }
    $('txt-diff').textContent = changes.join('\n\n') || 'Žádné změny.';
    $('txt-delete-label').hidden = !removed;
    $('txt-delete').checked = false;
    $('txt-save').disabled = !changes.length || removed;
  }
  $('txt-delete').onchange = () => { $('txt-save').disabled = !$('txt-delete').checked; };
  $('txt-review').onclick = () => {
    validate();
    if ($('txt-review').disabled) return;
    $('txt-review').hidden = true;
    $('txt-edit').hidden = true;
    $('txt-preview').hidden = false;
    const box = $('txt-renames');
    box.replaceChildren();
    const old = data.repertoire.filter(s => !candidate.repertoire.some(r => r.id === s.id));
    const added = candidate.repertoire.filter(s => !data.repertoire.some(r => r.id === s.id));
    const replacements = new Map();
    function refresh() {
      const remap = s => replacements.has(s.id) ? {...s,id:replacements.get(s.id)} : s;
      pending = {...candidate, repertoire:candidate.repertoire.map(remap), songs:candidate.songs.map(s =>
        replacements.has(s.sourceId) ? {...s,sourceId:replacements.get(s.sourceId)} : s)};
      diff();
    }
    if (old.length && added.length) {
      const select = element('select'), target = element('select');
      for (const [list,items] of [[select,old],[target,added]]) {
        for (const s of items) {
          const option = element('option','',s.name);
          option.value = s.id;
          list.append(option);
        }
      }
      box.append('Přejmenování se zachováním ID ',select,' → ',target,button('Spojit', () => {
        for (const [to,from] of replacements) if (from === select.value) replacements.delete(to);
        replacements.set(target.value,select.value);
        refresh();
      }),button('Zrušit propojení', () => { replacements.clear(); refresh(); }));
    }
    refresh();
    dialog.scrollTop = 0;
    $('txt-back').focus();
  };
  $('txt-save').onclick = async () => {
    if (busy || $('txt-save').disabled || (!$('txt-delete-label').hidden && !$('txt-delete').checked)) return;
    try { localStorage.setItem(backup, txtFormat.format(storedState,'all',true)); }
    catch { if (!confirm('Lokální zálohu nelze vytvořit. Pokračovat bez ní?')) return; }
    busy = dialog.inert = true;
    info.textContent = 'Ukládání…';
    try {
      const saved = await api('playlist','PUT',pending);
      storedState = saved;
      data = JSON.parse(JSON.stringify(saved));
      dirty = false;
      txtDirty = false;
      pending = null;
      render();
      message();
      loadText(current);
      $('txt-backup').hidden = !pref(backup, '');
      info.textContent = 'Změny jsou uložené. Můžeš pokračovat v úpravách.';
      dialog.scrollTop = 0;
    } catch (error) {
      info.textContent = error.message;
      dialog.scrollTop = 0;
      if ($('app').hidden) dialog.close();
    } finally { busy = dialog.inert = false; status(); }
  };
})();
