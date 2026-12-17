/* PCP 2.0.335 — asociación interna CFS Creality ↔ filas de consumo G-code. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PCPMonitorU1Utils = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function normalizeMaterial(value) {
    const source = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const known = [
      ['PLA\\s*\\+', 'PLA+'], ['PLA', 'PLA'], ['PETG', 'PETG'], ['PCTG', 'PCTG'],
      ['ABS', 'ABS'], ['ASA', 'ASA'], ['TPU', 'TPU'], ['TPE', 'TPE'],
      ['NYLON|PA\\s*6(?:\\s*\\+)?|PA\\s*12|\\bPA\\b', 'PA'], ['PC', 'PC'],
      ['PVA', 'PVA'], ['HIPS', 'HIPS'], ['PET', 'PET'], ['PVB', 'PVB'],
      ['PP', 'PP'], ['PEEK', 'PEEK'], ['PEI', 'PEI']
    ];
    for (const [pattern, token] of known) {
      if (new RegExp('(?:^|[^A-Z0-9])(?:' + pattern + ')(?:$|[^A-Z0-9])', 'i').test(source)) return token;
    }
    // Orca may omit filament_type in the G-code header. The parser labels that
    // row as "Filamento"; it is an unknown value, not a material called FILAMENTO.
    // Treat common placeholders as wildcard/unknown so color can identify the row.
    const placeholder = source
      .replace(/#?[0-9A-F]{3,8}\b/gi, ' ')
      .replace(/\b(?:RGB|HEX|COLOR|COLOUR)\b/gi, ' ')
      .replace(/[^A-Z0-9+]/g, '');
    if (/^(?:FILAMENTO?|FILAMENT|MATERIAL|UNKNOWN|UNKNOWNTYPE|UNKNOWNTATERIAL|GENERIC|GENERICFILAMENT|DEFAULT|NONE|NIL|NA|NAMATERIAL|SINMATERIAL|NOTSPECIFIED|UNSPECIFIED)(?:\d+)?$/.test(placeholder)) return '';
    return placeholder;
  }

  function isPhysicalSlotSource(value) {
    const source = typeof value === 'string' ? value : String(value && value.source || '');
    return /^(?:creality-cfs-box|klipper-multispool|klipper-multispool-slot|bambu-ams-lite|bambu-external-spool)$/.test(source.trim().toLowerCase());
  }

  function materialCompatible(a, b) {
    const x = normalizeMaterial(a), y = normalizeMaterial(b);
    return !x || !y || x === y || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y));
  }

  function parseHex(value) {
    const source=String(value||'').trim();
    let raw=source.replace(/^#/,'');
    if (/^[0-9a-f]{3}$/i.test(raw)) raw=raw.split('').map(ch=>ch+ch).join('');
    if (/^[0-9a-f]{4}$/i.test(raw)) raw=raw.slice(0,3).split('').map(ch=>ch+ch).join('');
    if (/^[0-9a-f]{8}$/i.test(raw)) raw=raw.slice(0,6);
    if (/^[0-9a-f]{6}$/i.test(raw)) return [parseInt(raw.slice(0,2),16),parseInt(raw.slice(2,4),16),parseInt(raw.slice(4,6),16)];
    const rgb=source.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i);
    if(rgb)return rgb.slice(1,4).map(n=>Math.max(0,Math.min(255,Number(n))));
    const names={black:'#000000',negro:'#000000',white:'#FFFFFF',blanco:'#FFFFFF',red:'#FF0000',rojo:'#FF0000',blue:'#0000FF',azul:'#0000FF',green:'#008000',verde:'#008000',yellow:'#FFFF00',amarillo:'#FFFF00',orange:'#FFA500',naranja:'#FFA500',purple:'#800080',morado:'#800080',violet:'#EE82EE',violeta:'#EE82EE',pink:'#FFC0CB',rosa:'#FFC0CB',gray:'#808080',grey:'#808080',gris:'#808080',magenta:'#FF00FF',cyan:'#00FFFF',cian:'#00FFFF'};
    const named=names[source.toLowerCase()];if(named)return parseHex(named);
    const semantic=descriptorColor(source);if(semantic)return parseHex(semantic);
    return null;
  }
  function descriptorColor(value){
    const n=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const entries=[
      [/\b(gris|gray|grey)\b.*\b(oscuro|dark)\b|\b(dark)\s+(gray|grey)\b/,'#404040'],[/\b(gris|gray|grey)\b.*\b(claro|light)\b|\b(light)\s+(gray|grey)\b/,'#D3D3D3'],
      [/\b(azul|blue)\b.*\b(oscuro|dark)\b|\b(dark|deep)\s+blue\b/,'#00008B'],[/\b(verde|green)\b.*\b(oscuro|dark)\b|\b(dark|deep)\s+green\b/,'#006400'],[/\b(rojo|red)\b.*\b(oscuro|dark)\b/,'#8B0000'],
      [/\b(azul|blue)\b.*\b(claro|light)\b/,'#ADD8E6'],[/\b(verde|green)\b.*\b(claro|light)\b/,'#90EE90'],[/\b(rojo|red)\b.*\b(claro|light)\b/,'#FF6666'],
      [/\b(verde|green)\b/,'#008000'],[/\b(azul|blue)\b/,'#0000FF'],[/\b(rojo|red)\b/,'#FF0000'],[/\b(magenta|fucsia)\b/,'#FF00FF'],[/\b(negro|black)\b/,'#000000'],[/\b(blanco|white)\b/,'#FFFFFF'],[/\b(amarillo|yellow)\b/,'#FFFF00'],[/\b(naranja|orange)\b/,'#FF8000'],[/\b(morado|purple|violeta|violet)\b/,'#800080'],[/\b(gris|gray|grey)\b/,'#808080']
    ];for(const [pattern,hex] of entries)if(pattern.test(n))return hex;return '';
  }
  function colorStats(rgb){if(!rgb)return null;const [r,g,b]=rgb.map(v=>v/255),max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;let hue=0;if(delta){if(max===r)hue=60*(((g-b)/delta)%6);else if(max===g)hue=60*((b-r)/delta+2);else hue=60*((r-g)/delta+4);if(hue<0)hue+=360;}return {hue,saturation:max===0?0:delta/max,value:max};}
  function spoolColorHex(spool){
    if(!spool||typeof spool!=='object')return '';
    const labels=[spool.colorName,spool.colorLabel,spool.displayColor,spool.color_name,spool.shade,spool.variant,spool.color,spool.name,spool.filamentName,spool.material].map(v=>String(v||'').trim()).filter(Boolean);
    const label=labels.find(value=>descriptorColor(value))||labels[0]||'',guess=descriptorColor(label);
    let explicit=null;for(const value of [spool.hex,spool.colorHex,spool.rgb,spool.color]){const parsed=parseHex(value);if(parsed){explicit='#'+parsed.map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();break;}}
    if(explicit&&guess){const a=colorStats(parseHex(explicit)),b=colorStats(parseHex(guess));if(a&&b){let hue=Math.abs(a.hue-b.hue);hue=Math.min(hue,360-hue);const dark=/negro|black|oscuro|muy oscuro|dark|deep/i.test(label),light=/blanco|white|claro|light/i.test(label);if((a.saturation<.13&&b.saturation>=.13)||(a.saturation>=.13&&b.saturation<.13)||(a.saturation>=.13&&b.saturation>=.13&&hue>70)||(dark&&a.value>.82)||(light&&a.value<.32))return guess;}}
    if(explicit)return explicit;const parsed=parseHex(label);if(parsed)return '#'+parsed.map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();return guess||'';
  }

  function colorDistance(a, b) {
    const x = parseHex(a), y = parseHex(b);
    if (!x || !y) return Infinity;
    return Math.sqrt(x.reduce((sum, component, i) => sum + (component - y[i]) ** 2, 0));
  }

  function colorInfo(value) {
    const rgb = parseHex(value);
    if (!rgb) return null;
    const [r, g, b] = rgb.map(v => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    const saturation = max === 0 ? 0 : delta / max;
    // Acromáticos: diferenciar blanco, grises y negro por luminosidad para
    // impedir que un filamento blanco reciba como alternativa cualquier negro.
    if (saturation < 0.13) return { family: 'neutral', hue: null, saturation, value: max };
    let hue = 0;
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
    hue = (hue + 360) % 360;
    return { family: 'chromatic', hue, saturation, value: max };
  }

  function sameColorFamily(a, b, options) {
    const x = colorInfo(a), y = colorInfo(b);
    if (!x || !y) return false;
    const cfg = options || {};
    if (x.family === 'neutral' || y.family === 'neutral') {
      if (x.family !== 'neutral' || y.family !== 'neutral') return false;
      const maxNeutralValueDifference = Number.isFinite(Number(cfg.maxNeutralValueDifference))
        ? Number(cfg.maxNeutralValueDifference) : 0.08;
      return Math.abs(x.value - y.value) <= maxNeutralValueDifference;
    }
    let hueDifference = Math.abs(x.hue - y.hue);
    hueDifference = Math.min(hueDifference, 360 - hueDifference);
    const maxHueDifference = Number.isFinite(Number(cfg.maxHueDifference))
      ? Number(cfg.maxHueDifference) : 18;
    return hueDifference <= maxHueDifference;
  }

  function looseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    let raw = String(value ?? '').trim();
    if (!raw) return 0;
    raw = raw.replace(/[€$£\s]/g, '').replace(/(?:grams?|g)$/i, '');
    // Admit both 1.000,50 and 1,000.50, thousands-only groups, and decimal commas.
    if (/^-?\d{1,3}(?:\.\d{3})+,\d+$/.test(raw) || /^-?\d{1,3}(?:\.\d{3})+$/.test(raw)) raw = raw.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw)) raw = raw.replace(/,/g, '');
    else raw = raw.replace(',', '.');
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function spoolRemaining(spool) {
    if (Array.isArray(spool && spool.remainingBySpool)) return spool.remainingBySpool.reduce((sum, value) => sum + looseNumber(value), 0);
    return looseNumber(spool && (spool.remaining ?? spool.remainingGrams ?? spool.stockGrams));
  }

  function normalizeBrand(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/\b(filament|filamento)\b/g, '').replace(/3d$/g, '').replace(/[^a-z0-9]/g, '');
  }

  function filterSpoolCandidatesByBrand(candidates, brand) {
    const wanted = normalizeBrand(brand);
    if (!wanted) return [];
    return (Array.isArray(candidates) ? candidates : []).filter(candidate => {
      const spoolBrand = normalizeBrand(candidate?.spool?.brand ?? candidate?.spool?.brandName ?? candidate?.spool?.manufacturer ?? candidate?.spool?.manufacturerName ?? candidate?.spool?.vendor ?? candidate?.spool?.marca ?? '');
      return spoolBrand !== '' && spoolBrand === wanted;
    });
  }

  function takeNextUnreservedSpoolCandidate(candidates, reservedIds) {
    const reserved = reservedIds instanceof Set ? reservedIds : new Set();
    for (const candidate of Array.isArray(candidates) ? candidates : []) {
      const id = String(candidate?.spool?.id ?? candidate?.index ?? '').trim();
      if (!id || reserved.has(id)) continue;
      reserved.add(id);
      return candidate;
    }
    return null;
  }

  // Una bobina física del inventario solo puede ocupar una posición CFS a la vez.
  // El mapa reúne asignaciones activas y pendientes para no ofrecer la misma bobina
  // como candidata en varios slots con el mismo material/color.
  function getCfsSpoolReservationChannels(job, pendingAssignments) {
    const reservations = new Map();
    const reserve = (channel, spoolId) => {
      const slot = String(channel || '').trim();
      const id = String(spoolId || '').trim();
      if (!slot || !id) return;
      if (!reservations.has(id)) reservations.set(id, new Set());
      reservations.get(id).add(slot);
    };
    for (const [channel, spoolId] of Object.entries(job?.liveSlotSpoolAssignments || {})) reserve(channel, spoolId);
    for (const item of Array.isArray(job?.items) ? job.items : []) {
      if (item?.physicalSpoolSlot) reserve(item.physicalSpoolSlot, item.spoolId ?? item.selectedSpoolId);
    }
    for (const [channel, entry] of Object.entries(pendingAssignments || {})) {
      if (entry) reserve(entry.channel || channel, entry.spoolId);
    }
    return reservations;
  }

  function filterCfsSpoolCandidatesForSlot(candidates, job, pendingAssignments, channel) {
    const currentSlot = String(channel || '').trim();
    const reservations = getCfsSpoolReservationChannels(job, pendingAssignments);
    return (Array.isArray(candidates) ? candidates : []).filter(candidate => {
      const id = String(candidate?.spool?.id ?? candidate?.index ?? '').trim();
      if (!id) return false;
      const occupiedBy = reservations.get(id);
      if (!occupiedBy || occupiedBy.size === 0) return true;
      return occupiedBy.size === 1 && occupiedBy.has(currentSlot);
    });
  }

  function findSpoolCandidates(filament, spools, options) {
    const cfg = options || {};
    const color = filament && (filament.color || filament.hex || filament.colorHex || '');
    const material = filament && (filament.material || filament.subtype || filament.name || '');
    return (Array.isArray(spools) ? spools : []).map((spool, index) => ({ spool, index }))
      // Preserve source indexes for persisted assignments, while ignoring empty
      // entries left by older inventory records instead of dereferencing null.
      .filter(row => row.spool && typeof row.spool === 'object')
      .map(({ spool, index }) => {
        const hex = spoolColorHex(spool);
        const distance = color ? colorDistance(color, hex) : Infinity;
        const familyMatch = color ? sameColorFamily(color, hex, cfg) : false;
        return { spool, index, distance, exact: distance === 0, familyMatch, remaining: spoolRemaining(spool) };
      }).filter(item => item.remaining > 0 && materialCompatible(material, item.spool.material)
        && item.familyMatch)
      .sort((a, b) => Number(b.exact) - Number(a.exact) || Number(b.familyMatch) - Number(a.familyMatch) || a.distance - b.distance || String(a.spool.brand || '').localeCompare(String(b.spool.brand || '')));
  }

  function findFilamentMatches(items, filament, options) {
    const list = Array.isArray(items) ? items : [];
    const cfg = options || {};
    const channel = normalizeFilamentChannel(filament);
    const physicalSlot = isPhysicalSlotSource(filament) || cfg.channelKind === 'physical-slot' || cfg.matchChannel === false;
    const color = filament && (filament.color || filament.hex || filament.colorHex || filament.colorName || '');
    const material = filament && (filament.material || filament.subtype || filament.name || '');
    // A CFS/AMS slot identifies a storage position, not a printer extruder.
    // Never equate physical slot 1D (4) with G-code T4. An explicit mapping
    // created by the operator is authoritative even when slicer colours differ.
    const physicalMappedRows = channel && physicalSlot ? list.map((item, index) => ({ item, index }))
      .filter(row => Number(row.item && row.item.grams) > 0
        && String(row.item.physicalSpoolSlot || '') === String(channel)) : [];
    if (physicalMappedRows.length) return physicalMappedRows.map(row => row.index);
    const channelRows = channel && !physicalSlot ? list.map((item, index) => ({
      item, index, itemChannel: normalizeFilamentChannel(item)
    })).filter(row => row.itemChannel === channel && Number(row.item && row.item.grams) > 0) : [];
    if (channelRows.length) return channelRows.map(row => row.index);

    const materialRows = list.map((item, index) => ({ item, index }))
      .filter(row => Number(row.item && row.item.grams) > 0
        && materialCompatible(material, row.item.material || row.item.name));
    if (!materialRows.length) return [];

    // Una fila que ya está vinculada a otra posición física no puede volver a
    // representar este slot. Esto permite resolver la última fila sin color
    // cuando las demás ya se han identificado inequívocamente por su color.
    const availableRows = physicalSlot
      ? materialRows.filter(row => !row.item.physicalSpoolSlot
        || String(row.item.physicalSpoolSlot) === String(channel))
      : materialRows;
    if (!availableRows.length) return [];

    // If the G-code omitted color, only infer a channel when the material has
    // exactly one remaining possible consumption row. Never fan one physical
    // spool out to several same-material rows by guessing.
    const parsedColor = parseHex(color);
    if (!parsedColor) return availableRows.length === 1 ? [availableRows[0].index] : [];

    const candidates = availableRows.map(row => {
      const itemColor = row.item && (row.item.color || row.item.hex || row.item.colorHex || row.item.colorName || '');
      const distance = colorDistance(color, itemColor);
      const familyMatch = sameColorFamily(color, itemColor);
      return { ...row, distance, exact: distance === 0, familyMatch, hasColor: !!parseHex(itemColor) };
    }).filter(row => row.familyMatch);
    const exact = candidates.filter(row => row.exact);
    if (exact.length === 1) return [exact[0].index];
    if (exact.length > 1) return [];
    if (candidates.length) {
      candidates.sort((a, b) => a.distance - b.distance);
      const best = candidates[0].distance;
      const close = candidates.filter(row => row.distance <= best + 2.5);
      return close.length === 1 ? [close[0].index] : [];
    }

    // Some firmware channels provide material but no color on the G-code row.
    // A unique row for that material is safe; multiple rows remain unresolved.
    const rowsWithoutColor = availableRows.filter(row => {
      const itemColor = row.item && (row.item.color || row.item.hex || row.item.colorHex || row.item.colorName || '');
      return !parseHex(itemColor);
    });
    if (rowsWithoutColor.length === 1 && availableRows.length === 1) return [rowsWithoutColor[0].index];
    // La selección de un canal físico es explícita. Primero se permite la
    // recuperación por material cuando existe una sola fila. Si Orca entrega varias
    // filas sin canal, el orden de filas corresponde a los extrusores; el canal
    // físico normalizado (1..4) puede identificar su fila por posición, siempre
    // que el material coincida y ninguna fila publique un canal explícito.
    if (channel && !physicalSlot && materialRows.length === 1) return [materialRows[0].index];
    const positiveRows = list.map((item, index) => ({ item, index }))
      .filter(row => Number(row.item && row.item.grams) > 0);
    const hasExplicitChannels = positiveRows.some(row => normalizeFilamentChannel(row.item));
    const channelNumber = /^\d+$/.test(String(channel)) ? Number(channel) : 0;
    if (!physicalSlot && !hasExplicitChannels && channelNumber >= 1 && channelNumber <= positiveRows.length) {
      const positional = positiveRows[channelNumber - 1];
      if (positional && materialCompatible(material, positional.item.material || positional.item.name))
        return [positional.index];
    }
    return [];
  }


  // Relaciona las posiciones físicas del CFS Creality con las filas reales
  // de consumo del G-code. Nunca interpreta 1A/1B/1C/1D como T0/T1/T2/T3/T4.
  // La relación se calcula globalmente por material+color para evitar que una
  // coincidencia local incorrecta capture una fila que pertenece a otro slot.
  function matchCrealityCfsSlotsToFilaments(items, slots, options) {
    const rows = (Array.isArray(items) ? items : []).map((item, index) => ({ item, index }))
      .filter(row => row.item && Number(row.item.grams) > 0);
    const sourceSlots = (Array.isArray(slots) ? slots : []).filter(slot =>
      slot && String(slot.source || '').trim().toLowerCase() === 'creality-cfs-box'
      && slot.exists === true
      && normalizeFilamentChannel(slot)
    );
    const bySlot = Object.create(null);
    const byRow = Object.create(null);
    const cfg = options || {};
    const maxDistance = Number.isFinite(Number(cfg.maxColorDistance)) ? Number(cfg.maxColorDistance) : 150;
    const minMargin = Number.isFinite(Number(cfg.minAssignmentMargin)) ? Number(cfg.minAssignmentMargin) : 18;

    // Las asignaciones manuales previas son autoritativas y reservan tanto la
    // fila de consumo como el hueco físico del CFS.
    const pinnedRows = new Set();
    const pinnedSlots = new Set();
    for (const row of rows) {
      if (row.item.physicalSpoolManual !== true || !row.item.physicalSpoolSlot) continue;
      const channel = String(row.item.physicalSpoolSlot);
      if (!sourceSlots.some(slot => String(normalizeFilamentChannel(slot)) === channel)) continue;
      if (pinnedSlots.has(channel)) return { bySlot, byRow, matched: 0, confident: false, reason: 'duplicate-manual-slot' };
      pinnedSlots.add(channel);
      pinnedRows.add(row.index);
      bySlot[channel] = [row.index];
      byRow[row.index] = channel;
    }

    const pendingSlots = sourceSlots.filter(slot => !pinnedSlots.has(String(normalizeFilamentChannel(slot))));
    const pendingRows = rows.filter(row => !pinnedRows.has(row.index));
    if (!pendingSlots.length) return { bySlot, byRow, matched: Object.keys(byRow).length, confident: true, reason: 'manual-only' };

    // En el firmware stock de Creality K2/K2 Pro/K2 Plus, las herramientas
    // virtuales T0..T15 se traducen a posiciones CFS. La posición lógica por
    // defecto es T0→T1A, T1→T1B, T2→T1C, T3→T1D, T4→T2A...; box.map puede
    // sustituir esa dirección por la posición física elegida en la impresora.
    // Esta regla solo se ejecuta con el adaptador creality-cfs-box: nunca trata
    // las ranuras CFS como extrusores ni modifica otros sistemas multicolor.
    const selectedSpoolsBySlot = cfg.selectedSpoolsBySlot && typeof cfg.selectedSpoolsBySlot === 'object'
      ? cfg.selectedSpoolsBySlot : {};
    const rawToolSlotMap = cfg.toolSlotMap && typeof cfg.toolSlotMap === 'object' ? cfg.toolSlotMap : null;
    const toolDrivenRows = new Set();
    const mappedToolSlots = new Set();
    const mappedToolRows = new Set();
    const rowsByTool = new Map();
    for (const row of pendingRows) {
      const rawTool = row.item.toolId;
      if (rawTool === null || rawTool === undefined || rawTool === '') continue;
      const match = String(rawTool).trim().match(/^(?:T)?(\d{1,2})$/i);
      if (!match) continue;
      const toolId = Number(match[1]);
      if (!Number.isInteger(toolId) || toolId < 0 || toolId > 15) continue;
      toolDrivenRows.add(row.index);
      if (!rowsByTool.has(toolId)) rowsByTool.set(toolId, []);
      rowsByTool.get(toolId).push(row);
    }

    const allSlotsByChannel = new Map(sourceSlots.map(slot => [String(normalizeFilamentChannel(slot)), slot]));
    for (const [toolId, toolRows] of rowsByTool.entries()) {
      // Una herramienta identifica una única fila G-code. Si el parser hubiera
      // devuelto duplicados para el mismo Tn, no se hace una asignación arbitraria.
      if (toolRows.length !== 1) continue;
      const hasFirmwareEntry = rawToolSlotMap && Object.prototype.hasOwnProperty.call(rawToolSlotMap, String(toolId));
      const targetRaw = hasFirmwareEntry ? rawToolSlotMap[String(toolId)] : (rawToolSlotMap ? null : toolId + 1);
      const channelNumber = Number(targetRaw);
      if (!Number.isInteger(channelNumber) || channelNumber < 1 || channelNumber > 16) continue;
      const channel = String(channelNumber);
      const slot = allSlotsByChannel.get(channel);
      if (!slot) continue; // si el Tn apunta a T2A y solo hay una unidad, no reasignar a otra bobina.
      const row = toolRows[0];
      if (mappedToolRows.has(row.index)) continue;
      if (!Array.isArray(bySlot[channel])) bySlot[channel] = [];
      bySlot[channel].push(row.index);
      byRow[row.index] = channel;
      mappedToolSlots.add(channel);
      mappedToolRows.add(row.index);
    }

    const remainingSlots = pendingSlots.filter(slot => !mappedToolSlots.has(String(normalizeFilamentChannel(slot))));
    // Si el G-code trae Tn, esa herramienta ya identifica una ranura K2. Cuando
    // no existe una posición física correspondiente, no volver a intentar por
    // color: hacerlo podría descontar una bobina distinta de la que alimentó la
    // impresora. Las filas sin Tn siguen con el emparejador conservador anterior.
    const remainingRows = pendingRows.filter(row => !mappedToolRows.has(row.index) && !toolDrivenRows.has(row.index));
    const mappedCount = Object.keys(bySlot).length;
    if (!remainingSlots.length || !remainingRows.length) {
      return { bySlot, byRow, matched: mappedCount, confident: mappedCount > 0 || !pendingRows.length, reason: mappedCount ? 'creality-k2-tool-slot-map' : 'no-k2-tool-slot-present' };
    }
    // El CFS puede tener cuatro bobinas cargadas aunque el trabajo solo utilice
    // una o dos. Solo se resuelve el subconjunto restante con pareja única.
    if (remainingSlots.length > 4 || remainingRows.length > 8) {
      return { bySlot, byRow, matched: mappedCount, confident: mappedCount > 0, reason: 'unequal-or-large-set' };
    }

    const candidates = remainingSlots.map(slot => {
      const channel = String(normalizeFilamentChannel(slot));
      // Cuando el usuario ya eligió una bobina del inventario para ese hueco,
      // su material/color resuelto es la referencia de consumo más fiable que
      // el color genérico publicado por el firmware del CFS. La selección no
      // cambia Tn ni el extrusor; solo ayuda a localizar la fila de consumo.
      const selectedSpool = selectedSpoolsBySlot[channel] || null;
      const selectedColor = selectedSpool ? spoolColorHex(selectedSpool) : '';
      const material = (selectedSpool && selectedSpool.material) || slot.material || slot.subtype || '';
      const color = selectedColor || slot.color || slot.hex || slot.colorHex || '';
      const hasSlotColor = !!parseHex(color);
      const materialRows = remainingRows.filter(row =>
        materialCompatible(material, row.item.material || row.item.subtype || row.item.name || '')
      );
      const colored = materialRows.map(row => {
        const rowColor = row.item.color || row.item.hex || row.item.colorHex || row.item.colorName || '';
        const hasRowColor = !!parseHex(rowColor);
        if (hasSlotColor && hasRowColor) {
          const distance = colorDistance(color, rowColor);
          const familyMatch = sameColorFamily(color, rowColor, { maxHueDifference: 55, maxNeutralValueDifference: 0.12 });
          // Una selección manual del inventario ya confirma la variante de bobina.
          // Para esa selección se usa la familia cromática y no una distancia RGB
          // rígida: el firmware y el perfil del laminador pueden publicar tonos muy
          // distintos de la misma familia (p. ej. naranja oscuro frente a melocotón).
          const distanceLimit = selectedSpool ? Infinity : maxDistance;
          return Number.isFinite(distance) && distance <= distanceLimit && familyMatch
            ? { index: row.index, distance, matchKind: selectedSpool ? 'selected-spool-material-color' : 'material-color' }
            : null;
        }
        return null;
      }).filter(Boolean);
      if (colored.length) return colored;
      // Si el G-code no declara color, solo aceptar la coincidencia cuando
      // existe una única fila consumida de ese material y una única posición
      // CFS activa de ese mismo material. No se usa el orden T0/T1 ni 1A/1B.
      const rowsWithoutColor = materialRows.filter(row => !parseHex(row.item.color || row.item.hex || row.item.colorHex || row.item.colorName || ''));
      if (rowsWithoutColor.length === 1 && materialRows.length === 1) {
        const sameMaterialSlots = remainingSlots.filter(other => materialCompatible(material, other.material || other.subtype || ''));
        if (sameMaterialSlots.length === 1) return [{ index: rowsWithoutColor[0].index, distance: 0, matchKind: 'unique-material' }];
      }
      return [];
    });

    // Buscar la mejor asignación parcial uno-a-uno. Se permite dejar slots sin
    // pareja: es normal que haya bobinas cargadas que el G-code no utilice.
    // La búsqueda está acotada a 4 slots y 8 filas (máximo 3.393 combinaciones).
    const solutions = [];
    const usedRows = new Set();
    const chosen = [];
    let maxMatched = -1;
    const visit = (slotIndex, score) => {
      if (slotIndex === remainingSlots.length) {
        const matched = chosen.length;
        if (matched < maxMatched) return;
        const solution = { score, pairs: chosen.slice() };
        if (matched > maxMatched) {
          maxMatched = matched;
          solutions.length = 0;
        }
        solutions.push(solution);
        return;
      }
      // Un slot puede no intervenir en el trabajo actual.
      visit(slotIndex + 1, score);
      for (const candidate of candidates[slotIndex]) {
        if (usedRows.has(candidate.index)) continue;
        usedRows.add(candidate.index);
        chosen.push({ slotIndex, rowIndex: candidate.index, distance: candidate.distance, matchKind: candidate.matchKind });
        visit(slotIndex + 1, score + candidate.distance);
        chosen.pop();
        usedRows.delete(candidate.index);
      }
    };
    visit(0, 0);

    if (maxMatched <= 0) {
      return { bySlot, byRow, matched: Object.keys(byRow).length, confident: mappedCount > 0, reason: mappedCount ? 'creality-k2-tool-slot-map' : 'no-compatible-color-assignment' };
    }
    solutions.sort((a, b) => a.score - b.score);
    const best = solutions[0];
    const second = solutions[1];
    // Si hay dos combinaciones casi igual de buenas, no elegir a ciegas.
    if (second && second.score - best.score < minMargin) {
      return { bySlot, byRow, matched: Object.keys(byRow).length, confident: mappedCount > 0, reason: mappedCount ? 'creality-k2-tool-slot-map-with-ambiguous-remainder' : 'ambiguous-assignment', bestScore: best.score, secondScore: second.score };
    }

    best.pairs.forEach(pair => {
      const channel = String(normalizeFilamentChannel(remainingSlots[pair.slotIndex]));
      bySlot[channel] = [pair.rowIndex];
      byRow[pair.rowIndex] = channel;
    });
    const totalMatched = Object.keys(bySlot).length;
    const full = totalMatched === sourceSlots.length;
    return {
      bySlot, byRow, matched: totalMatched, confident: true,
      reason: mappedCount ? 'creality-k2-tool-slot-map-and-color-fallback' : (full ? 'unique-global-color-assignment' : 'unique-partial-color-assignment'),
      bestScore: best.score,
      margin: second ? second.score - best.score : Infinity
    };
  }

  function assignPhysicalSlotToFilament(items, rowIndex, filament, spool, spoolIndex) {
    const rows = Array.isArray(items) ? items : [];
    const index = Number(rowIndex);
    const item = Number.isInteger(index) ? rows[index] : null;
    const channel = normalizeFilamentChannel(filament);
    const grams=Number(item && item.grams),numericSpoolIndex=Number(spoolIndex);
    if (!item || !Number.isFinite(grams) || grams <= 0) return { ok: false, reason: 'invalid-row' };
    if (!channel || !isPhysicalSlotSource(filament)) return { ok: false, reason: 'invalid-physical-slot' };
    if (!spool || !spool.id || !Number.isInteger(numericSpoolIndex) || numericSpoolIndex < 0)
      return { ok: false, reason: 'invalid-spool' };
    if (!materialCompatible(spool.material, item.material || item.name)
      || !materialCompatible(filament.material || filament.subtype, spool.material))
      return { ok: false, reason: 'material-mismatch' };
    if (item.physicalSpoolManual === true && String(item.physicalSpoolSlot || '') !== String(channel))
      return { ok: false, reason: 'row-already-manually-mapped' };
    // Una elección explícita puede corregir asignaciones automáticas antiguas.
    // Un slot físico solo puede apuntar a una fila de consumo: limpiar los vínculos
    // anteriores de ese mismo slot antes de guardar el nuevo, sin tocar otros
    // vínculos manuales pertenecientes a slots diferentes.
    for (let i = 0; i < rows.length; i++) {
      if (i === index) continue;
      const row = rows[i];
      if (!row || String(row.physicalSpoolSlot || '') !== String(channel)) continue;
      if (row.physicalSpoolManual === true && String(row.physicalSpoolSlot || '') !== String(channel))
        return { ok: false, reason: 'slot-conflict' };
      delete row.physicalSpoolSlot;
      delete row.physicalSpoolSource;
      delete row.physicalSpoolManual;
      // La fila liberada ya no representa el spool de ese slot; quitar también
      // su referencia de inventario evita que el mismo canal se cuente dos veces.
      row.spoolIndex = null;
      row.spoolId = null;
      row.selectedSpoolId = null;
      row.alternateSpoolSelected = false;
    }
    // Si la fila tenía una asignación automática a otro slot, una vinculación
    // manual explícita la sustituye. Nunca se permite robar otra asignación manual.
    if (item.physicalSpoolSlot && String(item.physicalSpoolSlot) !== String(channel)
      && item.physicalSpoolManual !== true) {
      delete item.physicalSpoolSlot;
      delete item.physicalSpoolSource;
    }
    item.spoolIndex = numericSpoolIndex;
    item.spoolId = spool.id;
    item.selectedSpoolId = spool.id;
    item.alternateSpoolSelected = true;
    item.physicalSpoolSlot = String(channel);
    item.physicalSpoolSource = String(filament.source || 'creality-cfs-box');
    item.physicalSpoolManual = true;
    return { ok: true, index, channel, toolId: item.toolId ?? null };
  }

  function applyPendingAssignments(items, spools, pending, now) {
    const rows = Array.isArray(items) ? items : [];
    const stock = Array.isArray(spools) ? spools : [];
    const remaining = { ...(pending || {}) };
    const timestamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    let applied = 0;
    const claimedRows = new Set();
    for (const [channel, entry] of Object.entries(remaining)) {
      if (!entry || timestamp - Number(entry.createdAt || 0) > 12 * 60 * 60 * 1000) {
        delete remaining[channel];
        continue;
      }
      const spool = stock.find(item => String(item && item.id || '') === String(entry.spoolId || ''));
      if (!spool) continue;
      const physicalSlot = isPhysicalSlotSource(entry.source) || entry.channelKind === 'physical-slot';
      const matches = findFilamentMatches(rows, {
        channel: entry.channel || channel,
        source: entry.source || '',
        material: entry.material || spool.material,
        color: entry.color || spool.hex || spool.color
      }, { matchChannel: !physicalSlot });
      // Do not discard an explicit channel selection until a G-code row is
      // found. It must also override an automatic exact-color assignment.
      if (!matches.length) continue;
      let appliedForEntry = 0;
      for (const index of matches) {
        const item = rows[index];
        if (!item || claimedRows.has(index)) continue;
        // A second physical CFS slot must not overwrite a row already claimed
        // by a different explicit slot selection.
        if (physicalSlot && item.physicalSpoolSlot && String(item.physicalSpoolSlot) !== String(entry.channel || channel)
          && String(item.spoolId ?? item.selectedSpoolId ?? '') !== String(spool.id)) continue;
        item.spoolId = spool.id;
        item.selectedSpoolId = spool.id;
        item.spoolIndex = stock.indexOf(spool);
        if (physicalSlot) {
          item.physicalSpoolSlot = String(entry.channel || channel);
          item.physicalSpoolSource = String(entry.source || 'creality-cfs-box');
          // Do not write a physical CFS slot number into the G-code extruder channel.
        } else {
          item.channel = normalizeFilamentChannel(item) || normalizeFilamentChannel({ channel: entry.channel || channel });
        }
        item.alternateSpoolSelected = true;
        claimedRows.add(index);
        applied++;
        appliedForEntry++;
      }
      if (appliedForEntry) delete remaining[channel];
    }
    return { applied, pending: remaining };
  }

  function isExplicitSpoolAssignment(item, spool, index) {
    if (!item || item.alternateSpoolSelected !== true || !spool) return false;
    const stableId = item.spoolId ?? item.selectedSpoolId;
    if (stableId !== null && stableId !== undefined && stableId !== '') return String(spool.id ?? '') === String(stableId);
    return Number.isInteger(Number(item.spoolIndex)) && Number(item.spoolIndex) === Number(index);
  }

  function resolveSpool(item, spools) {
    const list = Array.isArray(spools) ? spools : [];
    const stableId = item && (item.spoolId ?? item.selectedSpoolId);
    if (stableId !== null && stableId !== undefined && stableId !== '') {
      const found = list.findIndex(spool => String(spool && spool.id || '') === String(stableId));
      if (found >= 0) return { spool: list[found], index: found };
    }
    const index = item && item.spoolIndex;
    if (index !== '' && index !== null && index !== undefined && Number.isInteger(Number(index)) && Number(index) >= 0 && Number(index) < list.length) {
      const spool = list[Number(index)];
      if (spool && typeof spool === 'object') return { spool, index: Number(index) };
    }
    return { spool: null, index: -1 };
  }

  function spoolNumber(spool, keys) {
    for (const key of keys) {
      const raw = spool && spool[key];
      if (raw === undefined || raw === null || raw === '') continue;
      const n = looseNumber(raw);
      if (n > 0) return n;
    }
    return 0;
  }
  function spoolInitialGrams(spool) {
    return spoolNumber(spool, ['initial', 'initialGrams', 'weightInitial', 'initialWeight', 'initial_weight', 'weight_initial', 'spoolWeightGrams', 'weightGrams', 'capacityGrams', 'netWeightGrams']);
  }
  function spoolPurchasePrice(spool) {
    const direct = spoolNumber(spool, ['price', 'purchasePrice', 'buyPrice', 'purchase_price', 'spoolPrice', 'cost', 'purchaseCost', 'costPrice']);
    if (direct > 0) return direct;
    const perKg = spoolNumber(spool, ['pricePerKg', 'price_per_kg', 'priceKg', 'price_kg', 'costPerKg']);
    const initial = spoolInitialGrams(spool);
    return perKg > 0 ? (initial > 0 ? perKg * initial / 1000 : perKg) : 0;
  }
  function spoolHasValidCost(spool) { return spoolInitialGrams(spool) > 0 && spoolPurchasePrice(spool) > 0; }

  function normalizeChannelLabel(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    // Creality CFS locations such as "Slot 1A" map to stable physical storage-position IDs 1..4,
    // "Slot 2A".."Slot 2D" map to 5..8. These IDs are not extruder or Tn identifiers.
    const slot = raw.match(/^(?:(?:slot|cfs|tray|bobina)\s*)?(\d+)\s*([a-d])$/i);
    if (slot) return String((Math.max(1, Number(slot[1])) - 1) * 4 + slot[2].toUpperCase().charCodeAt(0) - 64);
    const labeled = raw.match(/^(?:channel|canal|extruder|extrusor)\s*(\d+)$/i);
    if (labeled) return String(Math.max(1, Number(labeled[1])));
    const numeric = raw.match(/^\d+$/);
    if (numeric) return String(Number(raw));
    return raw;
  }
  function normalizeFilamentChannel(item) {
    if (!item || typeof item !== 'object') return null;
    for (const key of ['channel', 'slot', 'channelId', 'slotId', 'channelName', 'filamentChannel', 'filament_channel']) {
      const value = item[key];
      if (value !== undefined && value !== null && String(value).trim() !== '') return normalizeChannelLabel(value);
    }
    for (const key of ['extruder', 'extruderIndex']) {
      const value = item[key];
      if (value === undefined || value === null || String(value).trim() === '') continue;
      const match = String(value).trim().match(/(?:extruder|extrusor|tool|t)?\s*(\d+)/i);
      if (!match) continue;
      const number = Number(match[1]);
      if (Number.isInteger(number) && number >= 0) return String(number === 0 ? 1 : number);
    }
    for (const key of ['tool', 'toolIndex']) {
      const value = item[key];
      if (value === undefined || value === null || String(value).trim() === '') continue;
      const match = String(value).trim().match(/(?:extruder|extrusor|tool|t)?\s*(\d+)/i);
      if (!match) continue;
      const number = Number(match[1]);
      if (Number.isInteger(number) && number >= 0) return String(number + 1);
    }
    return null;
  }
  function applyChannelAssignments(items, spools, assignments) {
    const rows=Array.isArray(items)?items:[],stock=Array.isArray(spools)?spools:[],map=assignments&&typeof assignments==='object'?assignments:{};
    const entries=Object.entries(map).map(([key,value])=>({channel:normalizeChannelLabel(key),spoolId:String(value||'')})).filter(entry=>entry.channel&&entry.spoolId);
    const claimed=new Set();let applied=0;
    const assign=(item,index,spool,spoolId,channel)=>{
      const changed=Number(item.spoolIndex)!==index||String(item.spoolId??item.selectedSpoolId??'')!==spoolId||item.alternateSpoolSelected!==true||String(item.channel??'')!==String(channel);
      item.spoolIndex=index;item.spoolId=spoolId;item.selectedSpoolId=spoolId;item.alternateSpoolSelected=true;item.channel=String(channel);
      if(changed)applied++;claimed.add(item);return changed;
    };
    // Primera pasada: asociación exacta mediante el canal/extrusor que trae el G-code.
    for(const item of rows){
      if(!item||!(Number(item.grams)>0))continue;
      const channel=normalizeFilamentChannel(item);if(!channel)continue;
      const entry=entries.find(candidate=>candidate.channel===String(channel));if(!entry)continue;
      const index=stock.findIndex(spool=>String(spool&&spool.id||'')===entry.spoolId);if(index<0)continue;
      assign(item,index,stock[index],entry.spoolId,channel);
    }
    // Segunda pasada: algunas integraciones no incluyen tool/extruder en las filas
    // G-code. En ese caso se permite asociar por material+familia de color solo si
    // existe una única fila inequívoca. Nunca se reparte una bobina entre filas
    // idénticas ni se sobrescribe una elección manual diferente.
    for(const entry of entries){
      const index=stock.findIndex(spool=>String(spool&&spool.id||'')===entry.spoolId);if(index<0)continue;
      const spool=stock[index],directRows=rows.some(item=>item&&Number(item.grams)>0&&normalizeFilamentChannel(item)===entry.channel);
      if(directRows)continue;
      const materialRows=rows.filter(item=>item&&Number(item.grams)>0&&!normalizeFilamentChannel(item)&&!claimed.has(item)
        &&materialCompatible(spool.material,item.material||item.subtype||item.name||'' )
        &&(!(item.alternateSpoolSelected===true)&&!String(item.spoolId??item.selectedSpoolId??'')||String(item.spoolId??item.selectedSpoolId??'')===entry.spoolId));
      const targetColor=spoolColorHex(spool);
      let candidates=[];
      if(targetColor){
        candidates=materialRows.filter(item=>{
          const itemColor=item.color||item.hex||item.colorHex||item.colorName||'';
          return !!parseHex(itemColor)&&sameColorFamily(targetColor,itemColor);
        });
      } else if(materialRows.length===1) candidates=materialRows;
      // Si no hay color en el G-code, solo se permite la fila única del material.
      if(!candidates.length&&materialRows.length===1){
        const only=materialRows[0],itemColor=only.color||only.hex||only.colorHex||only.colorName||'';
        if(!parseHex(itemColor))candidates=[only];
      }
      if(candidates.length!==1)continue;
      const item=candidates[0];assign(item,index,spool,entry.spoolId,entry.channel);
    }
    return applied;
  }

  function resolveSpoolForCost(item, spools, options) {
    const list=Array.isArray(spools)?spools:[];
    const current=resolveSpool(item,list);
    const cfg=options&&typeof options==='object'?options:{};
    const hasPrice=spoolHasValidCost;
    const stockGrams=sp=>spoolRemaining(sp);
    const hasStock=sp=>stockGrams(sp)>0;
    const itemMaterial=item&&(item.material||item.subtype||item.name||'');
    const itemColor=item&&(item.color||item.hex||item.colorHex||item.colorName||'');
    const explicitlyAssigned=!!(item&&item.alternateSpoolSelected===true);
    const physicalManualSelection=!!(item?.physicalSpoolManual===true&&String(item.physicalSpoolSlot||'').trim()
      &&current.spool&&Number.isInteger(Number(item.spoolIndex))&&Number(item.spoolIndex)===current.index);
    const currentId=String(current.spool?.id??'');
    const itemId=String(item?.spoolId??item?.selectedSpoolId??'');
    const stableSelection=!!(current.spool&&currentId&&itemId&&currentId===itemId);
    // Older Monitor jobs can persist a selected inventory row by its original
    // spoolIndex before they have a stable spoolId. Treat that existing index as
    // a selection only when the resolved spool still matches the G-code material
    // and colour. A bare/unassigned G-code row never receives this exception.
    const indexedSelection=!!(current.spool&&item&&item.spoolIndex!==undefined&&item.spoolIndex!==null
      &&item.spoolIndex!==''&&Number.isInteger(Number(item.spoolIndex))&&Number(item.spoolIndex)===current.index);
    const currentCompatible=!!(current.spool&&(explicitlyAssigned||(materialCompatible(itemMaterial,current.spool.material)
      &&(!itemColor||sameColorFamily(itemColor,spoolColorHex(current.spool),options)))));
    // Cost accounting must still value filament from an already selected spool
    // when inventory stock is recorded as zero. Stock and purchase price are
    // separate facts; a zero remaining-grams value is not a missing purchase price.
    // The exception is limited to explicit, stable-ID, or compatible indexed
    // selections. Automatic candidate matching still requires positive stock.
    const allowSelectedEmptyStock=cfg.allowExplicitEmptyStock===true&&currentCompatible&&(explicitlyAssigned||stableSelection||indexedSelection||physicalManualSelection);
    if(current.spool&&currentCompatible&&hasPrice(current.spool)&&(hasStock(current.spool)||allowSelectedEmptyStock)){
      const available=stockGrams(current.spool);
      return {...current,ready:true,autoAssigned:false,alternatives:[],stockGrams:available,stockSufficient:available>0};
    }
    const candidates=findSpoolCandidates(item,list,options).filter(row=>hasPrice(row.spool)&&row.remaining>0);
    const exact=candidates.filter(row=>row.exact);
    let chosen=null;
    if(exact.length===1)chosen=exact[0];
    else if(exact.length===0&&candidates.length===1)chosen=candidates[0];
    if(chosen)return {spool:chosen.spool,index:chosen.index,ready:true,autoAssigned:true,alternatives:candidates,stockGrams:stockGrams(chosen.spool),stockSufficient:true};
    return {spool:current.spool,index:current.index,ready:false,autoAssigned:false,alternatives:candidates,stockGrams:current.spool?stockGrams(current.spool):0,reason:!current.spool?'unassigned':(!hasPrice(current.spool)?'price':(!hasStock(current.spool)?'stock':(!currentCompatible?'incompatible':'ambiguous')))};
  }

  function calculateFilamentCost(items, spools) {
    let total = 0;
    const missing = [];
    (Array.isArray(items) ? items : []).forEach((item, index) => {
      const grams = Math.max(0, Number(item && item.grams) || 0);
      if (!grams) return;
      const resolved = resolveSpool(item, spools);
      const spool = resolved.spool;
      const initial = spoolInitialGrams(spool);
      const price = spoolPurchasePrice(spool);
      if (!spool || initial <= 0 || price <= 0) {
        missing.push({ index, item, reason: !spool ? 'unassigned' : (initial <= 0 ? 'missing-weight' : 'missing-price') });
        return;
      }
      total += grams * price / initial;
    });
    return { total, missing };
  }

  function createSpoolId() {
    try { if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID(); } catch (_) {}
    return 'spool-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  return { normalizeMaterial, materialCompatible, isPhysicalSlotSource, parseHex, colorDistance, colorInfo, sameColorFamily, spoolRemaining, spoolColorHex, normalizeBrand, filterSpoolCandidatesByBrand, takeNextUnreservedSpoolCandidate, findSpoolCandidates, getCfsSpoolReservationChannels, filterCfsSpoolCandidatesForSlot, findFilamentMatches, matchCrealityCfsSlotsToFilaments, assignPhysicalSlotToFilament, applyPendingAssignments, resolveSpool, looseNumber, spoolInitialGrams, spoolPurchasePrice, spoolHasValidCost, normalizeChannelLabel, normalizeFilamentChannel, resolveSpoolForCost, applyChannelAssignments, isExplicitSpoolAssignment, calculateFilamentCost, createSpoolId };
});
