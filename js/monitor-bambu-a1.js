/* PCP 2.0.610 — Bambu Lab A1 LAN MQTT setup. Credentials stay in Electron safeStorage. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tr = key => window.PCP_I18N?.t(key) || key;
  const format = (key, values) => window.PCP_I18N?.format(key, values) || key.replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? ''));
  const status = message => { const node = $('pcpBambuA1Status'); if (node) node.textContent = message; };
  const fields = () => ({
    ip: String($('pcpBambuA1Ip')?.value || '').trim(),
    serial: String($('pcpBambuA1Serial')?.value || '').trim().toUpperCase(),
    accessCode: String($('pcpBambuA1AccessCode')?.value || '').trim(),
    name: String($('pcpBambuA1Name')?.value || '').trim(),
  });
  const direct = () => {
    if (!window.PCP_PRINTER_DIRECT?.request) throw new Error(tr('La conexión LAN de Bambu está disponible en la aplicación de escritorio PCP.'));
    return window.PCP_PRINTER_DIRECT;
  };
  function readKnown() {
    try { const value = JSON.parse(localStorage.getItem('pcp_u1_discovered_printers') || '[]'); return Array.isArray(value) ? value : []; }
    catch (_) { return []; }
  }
  function rememberPrinter(info, selectPrinter = true) {
    const known = readKnown().filter(item => item && item.ip !== info.ip);
    known.push({ ip: info.ip, hostname: info.name || 'Bambu Lab A1', model: 'Bambu Lab A1', protocol: 'bambu-mqtts', printerAdapter: 'bambu-lan' });
    localStorage.setItem('pcp_u1_discovered_printers', JSON.stringify(known));
    if (selectPrinter) {
      localStorage.setItem('pcp_u1_manual_ip_v180', info.ip);
      localStorage.setItem('pcp_printers_detail_selected_ip', info.ip);
    }
    if (info.name) {
      let aliases = {};
      try { aliases = JSON.parse(localStorage.getItem('pcp_u1_printer_aliases') || '{}') || {}; } catch (_) {}
      aliases[info.ip] = info.name;
      localStorage.setItem('pcp_u1_printer_aliases', JSON.stringify(aliases));
    }
    const ipInput = $('pcpU1PrinterIp'); if (selectPrinter && ipInput) ipInput.value = info.ip;
    const select = $('pcpU1PrinterSelect');
    if (select) {
      let option = Array.from(select.options).find(item => item.value === info.ip);
      if (!option) { option = new Option(info.name || 'Bambu Lab A1', info.ip); select.add(option); }
      option.textContent = info.name || 'Bambu Lab A1';
      option.dataset.model = 'Bambu Lab A1';
      option.dataset.protocol = 'bambu-mqtts';
      option.dataset.printerAdapter = 'bambu-lan';
      option.dataset.displayName = option.textContent;
      if (selectPrinter) select.value = info.ip;
    }
    if (selectPrinter) window.dispatchEvent(new CustomEvent('pcp-u1-printer-changed', { detail: { ip: info.ip, online: true, confirmed: true, model: 'Bambu Lab A1' } }));
  }
  function restoreForm(printers) {
    const current = printers[0];
    if (!current) return;
    const ip = $('pcpBambuA1Ip'), serial = $('pcpBambuA1Serial'), name = $('pcpBambuA1Name');
    if (ip && !ip.value) ip.value = current.ip || '';
    if (serial && !serial.value) serial.value = current.serial || '';
    if (name && !name.value) name.value = current.name || '';
    printers.forEach(item => rememberPrinter({ ip: item.ip, name: item.name || item.hostname || 'Bambu Lab A1' }, false));
  }
  async function restoreSaved() {
    try {
      const result = await direct().request('', 'bambu-list');
      if (result?.ok && Array.isArray(result.printers)) restoreForm(result.printers);
    } catch (error) {
      status(format('No se pudo leer la configuración Bambu guardada: {message}', { message: error.message || String(error) }));
    }
  }
  async function connect() {
    const button = $('pcpBambuA1Connect');
    const input = fields();
    if (!input.ip || !input.serial || !input.accessCode) {
      status(tr('Completa la IP, el número de serie y el código de acceso LAN.'));
      return;
    }
    if (!/^[A-Za-z0-9]{8}$/.test(input.accessCode)) {
      status(tr('El código de acceso LAN debe tener exactamente 8 letras o números.'));
      $('pcpBambuA1AccessCode')?.focus();
      return;
    }
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    status(tr('Conectando a la Bambu Lab A1 y verificando el código LAN…'));
    try {
      const result = await direct().request(input.ip, 'bambu-configure', input);
      if (!result?.ok) throw new Error(result?.error || tr('La impresora no confirmó la conexión.'));
      const access = $('pcpBambuA1AccessCode'); if (access) access.value = '';
      rememberPrinter({ ip: result.ip || input.ip, name: result.name || input.name || 'Bambu Lab A1' });
      status(format('Bambu Lab A1 conectada correctamente · IP {ip}.', { ip: result.ip || input.ip }));
      if (typeof window.PCPSelectU1Printer === 'function') {
        try { await window.PCPSelectU1Printer(result.ip || input.ip); }
        catch (selectionError) { status(format('La Bambu A1 se guardó, pero no se pudo seleccionar en el monitor: {message}', { message: selectionError.message || String(selectionError) })); }
      }
    } catch (error) {
      status(format('No se pudo conectar con la Bambu Lab A1: {message}', { message: error.message || String(error) }));
    } finally {
      if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
    }
  }
  async function remove() {
    const button = $('pcpBambuA1Remove'), input = fields();
    const ip = input.ip || String($('pcpU1PrinterSelect')?.value || '').trim();
    if (!ip) { status(tr('Introduce la IP de la Bambu A1 que quieres desconectar.')); return; }
    if (!window.confirm(tr('¿Eliminar la conexión Bambu guardada en este equipo?'))) return;
    if (button) button.disabled = true;
    try {
      const result = await direct().request(ip, 'bambu-remove', { ip });
      if (!result?.ok) throw new Error(result?.error || tr('No se pudo eliminar la conexión Bambu.'));
      const known = readKnown().filter(item => item && item.ip !== ip);
      localStorage.setItem('pcp_u1_discovered_printers', JSON.stringify(known));
      let aliases = {}; try { aliases = JSON.parse(localStorage.getItem('pcp_u1_printer_aliases') || '{}') || {}; } catch (_) {}
      delete aliases[ip]; localStorage.setItem('pcp_u1_printer_aliases', JSON.stringify(aliases));
      for (const key of ['pcp_u1_manual_ip_v180', 'pcp_u1_manual_ip_v178', 'pcp_u1_manual_ip_v177', 'pcp_u1_manual_ip_v176', 'pcp_u1_manual_ip', 'pcp_printers_detail_selected_ip']) {
        if (localStorage.getItem(key) === ip) localStorage.removeItem(key);
      }
      const select = $('pcpU1PrinterSelect');
      const option = select && Array.from(select.options).find(item => item.value === ip);
      if (option) option.remove();
      if (select && select.value === ip) {
        select.value = '';
        const ipInput = $('pcpU1PrinterIp'); if (ipInput && ipInput.value === ip) ipInput.value = '';
        window.dispatchEvent(new CustomEvent('pcp-u1-printer-changed', { detail: { ip: '' } }));
      }
      if ($('pcpBambuA1AccessCode')) $('pcpBambuA1AccessCode').value = '';
      status(tr('Se ha eliminado la conexión Bambu guardada en este equipo.'));
    } catch (error) {
      status(format('No se pudo eliminar la conexión Bambu: {message}', { message: error.message || String(error) }));
    } finally { if (button) button.disabled = false; }
  }
  $('pcpBambuA1Connect')?.addEventListener('click', connect);
  $('pcpBambuA1Remove')?.addEventListener('click', remove);
  $('pcpBambuA1AccessCode')?.addEventListener('keydown', event => { if (event.key === 'Enter') connect(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restoreSaved, { once: true });
  else setTimeout(restoreSaved, 500);
})();
