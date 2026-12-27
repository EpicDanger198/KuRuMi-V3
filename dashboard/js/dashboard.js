/* ==========================================================================
   KuRuMi V3 — Control Panel client
   Talks only to /api/* (and the few legacy routes it needs). Every failure
   is shown to the user; nothing is swallowed silently.
   ========================================================================== */
(() => {
'use strict';

/* ---------- tiny helpers ---------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const fmtBytes = (n) => n == null ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n > 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
const setText = (sel, v) => { const el = $(sel); if (el) el.textContent = v; };
const setWidth = (sel, pct) => { const el = $(sel); if (el) el.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%'; };

/* ---------- API ---------- */
async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
  if (opts.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  }
  let r;
  try { r = await fetch(path, init); }
  catch (e) { throw new Error('Network error — is the bot server reachable?'); }
  if (r.status === 401) { location.href = '/login'; throw new Error('Session expired'); }
  const text = await r.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!r.ok || json.success === false || json.error) {
    throw new Error(json.message || json.error || `HTTP ${r.status}`);
  }
  return json;
}

/* ---------- toasts & confirm ---------- */
function toast(title, msg = '', type = 'info', ms = 3500) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<b>${esc(title)}</b>${msg ? `<span>${esc(msg)}</span>` : ''}`;
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

function confirmBox(title, body, okLabel = 'OK') {
  return new Promise(resolve => {
    const wrap = $('#modal');
    $('#modalTitle').textContent = title;
    $('#modalBody').textContent = body;
    $('#modalOk').textContent = okLabel;
    wrap.hidden = false;
    const done = (v) => {
      wrap.hidden = true;
      $('#modalOk').onclick = $('#modalCancel').onclick = null;
      resolve(v);
    };
    $('#modalOk').onclick = () => done(true);
    $('#modalCancel').onclick = () => done(false);
  });
}

/* ---------- navigation ---------- */
const VIEW_TITLES = {
  overview: 'Overview', files: 'File Explorer', console: 'Live Console', inbox: 'Messenger Inbox',
  approvals: 'Group Approvals', commands: 'Command Switches',
  'code-agent': 'Code Agent', config: 'config.json', cookies: 'Cookies', 'account-switch': 'Account Switch',
  scripts: 'Scripts', fca: 'FCA Switcher'
};
const VIEW_LOADERS = {};
let currentView = 'overview';

function showView(name) {
  if (!VIEW_TITLES[name]) name = 'overview';
  currentView = name;
  $$('.view').forEach(v => v.classList.toggle('active', v.dataset.view === name));
  $$('.nav-item[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  setText('#crumbHere', VIEW_TITLES[name]);
  closeSidebar();
  if (history.replaceState) history.replaceState(null, '', '#' + name);
  return VIEW_LOADERS[name]?.();
}

function openSidebar() { $('#sidebar').classList.add('open'); $('#scrim').classList.add('show'); }
function closeSidebar() { $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('show'); }

/* ==========================================================================
   OVERVIEW
   ========================================================================== */
let overviewFails = 0;
async function refreshOverview() {
  try {
    const s = await api('/api/overview');
    overviewFails = 0;
    setPill(true);
    setText('#totalThreads', s.totalThreads ?? 0);
    setText('#totalUsers', s.totalUsers ?? 0);
    setText('#botPrefix', s.prefix ?? '-');
    setText('#uptimeText', s.uptime ?? '—');
    if (s.memory) setText('#botRam', `${s.memory.heapUsedMB} / ${s.memory.heapTotalMB} MB`);
    setText('#botCpu', s.botCpuPercent != null ? `${s.botCpuPercent}%` : '—');
    if (s.host) {
      setText('#hostName', `${s.host.platform} ${s.host.arch}`);
      setText('#cpuLabel', `${s.host.hostCpuPercent}% · ${s.host.cores} core${s.host.cores > 1 ? 's' : ''}`);
      setText('#memLabel', `${s.host.memUsedGB} / ${s.host.memTotalGB} GB`);
      setText('#nodeVer', s.host.nodeVersion);
      setWidth('#cpuBar', s.host.hostCpuPercent);
      setWidth('#memBar', s.host.memPercent);
    }
    setText('#projectSize', s.projectSize ?? '—');
    if (s.botName) document.title = `${s.botName} — Control Panel`;
  } catch (err) {
    overviewFails++;
    setPill(false, err.message);
    if (overviewFails === 1) console.warn('[dashboard] overview:', err.message);
  }
}

function setPill(ok, msg = '') {
  const pill = $('#livePill');
  pill.classList.toggle('bad', !ok);
  setText('#liveText', ok ? 'Online' : 'Offline');
  pill.title = ok ? '' : msg;
}

/* ==========================================================================
   LIVE CONSOLE  (SSE, falls back to polling if the stream is blocked)
   ========================================================================== */
const con = { lines: [], seen: new Set(), auto: true, source: null, fails: 0, pollTimer: null, filter: '' };
const MAX_LINES = 5000;

function classify(s) {
  if (/✖|ERROR|Error:|EXCEPTION/i.test(s)) return 'error';
  if (/▲|WARN|Warning/i.test(s)) return 'warn';
  if (/✔|SUCCESS|OK\s*│/i.test(s)) return 'success';
  if (/★|MASTER/i.test(s)) return 'master';
  if (/❯|DEV/i.test(s)) return 'dev';
  if (/ℹ|INFO/i.test(s)) return 'info';
  return '';
}

function conAppend(entry) {
  const raw = (entry && entry.line) || '';
  if (!raw) return;
  const key = entry.id ?? `${entry.ts}:${raw}`;
  if (con.seen.has(key)) return;
  con.seen.add(key);
  if (con.seen.size > MAX_LINES * 2) con.seen = new Set([...con.seen].slice(-MAX_LINES));
  const text = raw.replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '');
  const cls = classify(text);
  con.lines.push({ text, cls });
  if (con.lines.length > MAX_LINES) con.lines.splice(0, con.lines.length - MAX_LINES);

  const big = $('#bigConsole');
  if (big && (!con.filter || text.toLowerCase().includes(con.filter))) {
    appendLine(big, text, cls, MAX_LINES);
    if (con.auto && currentView === 'console') big.scrollTop = big.scrollHeight;
  }
  appendLine($('#miniConsole'), text, cls, 40);
  if (currentView === 'overview') $('#miniConsole').scrollTop = $('#miniConsole').scrollHeight;
  setText('#recentCount', `${con.lines.length} lines`);
}

function appendLine(box, text, cls, cap) {
  if (!box) return;
  const span = document.createElement('span');
  span.className = `line ${cls}`;
  span.textContent = text;
  box.appendChild(span);
  while (box.childElementCount > cap) box.removeChild(box.firstElementChild);
}

function conRerender() {
  const big = $('#bigConsole');
  if (!big) return;
  big.innerHTML = '';
  const f = con.filter;
  for (const l of con.lines) {
    if (!f || l.text.toLowerCase().includes(f)) appendLine(big, l.text, l.cls, MAX_LINES);
  }
  big.scrollTop = big.scrollHeight;
}

async function conFetchHistory() {
  try {
    const data = await api('/api/console-history');
    (data.history || []).forEach(conAppend);
  } catch { /* shown by overview pill */ }
}

function setStream(t) { setText('#streamStatus', t); }

function conStartPolling() {
  if (con.pollTimer) return;
  setStream('polling');
  con.pollTimer = setInterval(conFetchHistory, 2000);
}
function conStopPolling() { clearInterval(con.pollTimer); con.pollTimer = null; }

function conConnect() {
  if (con.source) { try { con.source.close(); } catch {} con.source = null; }
  conFetchHistory();
  if (typeof EventSource === 'undefined') { conStartPolling(); return; }
  setStream('connecting…');
  const es = new EventSource('/api/console-stream');
  con.source = es;
  es.onopen = () => { con.fails = 0; conStopPolling(); setStream('connected'); };
  es.onmessage = (ev) => {
    try {
      const d = JSON.parse(ev.data);
      if (Array.isArray(d.history)) d.history.forEach(conAppend);
      else conAppend(d);
    } catch {}
  };
  es.onerror = () => {
    try { es.close(); } catch {}
    con.source = null;
    con.fails++;
    if (con.fails >= 3) {
      conStartPolling();
      setTimeout(conConnect, 30000);
    } else {
      setStream('reconnecting…');
      setTimeout(conConnect, 2000 * con.fails);
    }
  };
}

function conDownload() {
  const blob = new Blob([con.lines.map(l => l.text).join('\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `console-${new Date().toISOString().replace(/[:.]/g, '-')}.log`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ==========================================================================
   FILE EXPLORER  (/api/fs/*)
   ========================================================================== */
const fx = { path: '', file: null, dirty: false };

async function fxLoad(path = fx.path) {
  try {
    const r = await api('/api/fs/list?path=' + encodeURIComponent(path));
    fx.path = r.path || '';
    setText('#fxPath', '/' + fx.path);
    const list = $('#fxList');
    list.innerHTML = '';
    const items = (r.items || []).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
    if (!items.length) list.innerHTML = '<div class="muted" style="padding:12px">Empty folder</div>';
    for (const it of items) {
      const full = (fx.path ? fx.path + '/' : '') + it.name;
      const btn = document.createElement('button');
      btn.className = 'row-item' + (fx.file === full ? ' active' : '');
      btn.innerHTML = `<i class="fa-solid ${it.type === 'dir' ? 'fa-folder dir' : 'fa-file-lines'}"></i><span>${esc(it.name)}</span>${it.type === 'file' ? `<span class="sz">${fmtBytes(it.size)}</span>` : ''}`;
      btn.onclick = () => (it.type === 'dir' ? fxLoad(full) : fxOpen(full));
      list.appendChild(btn);
    }
  } catch (e) { toast('File explorer', e.message, 'err'); }
}

async function fxOpen(path) {
  if (fx.dirty && !(await confirmBox('Discard changes?', 'You have unsaved changes in this file.', 'Discard'))) return;
  try {
    const r = await api('/api/fs/read?path=' + encodeURIComponent(path));
    fx.file = path; fx.dirty = false;
    setText('#fxName', path);
    $('#fxEditor').value = r.content ?? '';
    $('#fxEditor').readOnly = false;
    fxLoad();
  } catch (e) { toast('Cannot open file', e.message, 'err'); }
}

async function fxSave() {
  if (!fx.file) return toast('Nothing selected', 'Open a file first', 'warn');
  try {
    await api('/api/fs/write', { method: 'POST', body: { path: fx.file, content: $('#fxEditor').value } });
    fx.dirty = false;
    toast('Saved', fx.file, 'ok');
  } catch (e) { toast('Save failed', e.message, 'err'); }
}

async function fxDelete() {
  if (!fx.file) return;
  if (!(await confirmBox('Delete file?', `"${fx.file}" will be permanently deleted.`, 'Delete'))) return;
  try {
    await api('/api/fs/delete', { method: 'POST', body: { path: fx.file } });
    toast('Deleted', fx.file, 'ok');
    fx.file = null; fx.dirty = false;
    setText('#fxName', 'No file selected'); $('#fxEditor').value = '';
    fxLoad();
  } catch (e) { toast('Delete failed', e.message, 'err'); }
}

async function fxNew() {
  const name = window.prompt('New file path (relative to project, e.g. scripts/cmds/test.js):', fx.path ? fx.path + '/new-file.txt' : 'new-file.txt');
  if (!name) return;
  try {
    await api('/api/fs/write', { method: 'POST', body: { path: name, content: '' } });
    toast('Created', name, 'ok');
    await fxLoad();
    fxOpen(name);
  } catch (e) { toast('Create failed', e.message, 'err'); }
}

/* ==========================================================================
   CONFIG.JSON  (/api/file/config.json)
   ========================================================================== */
async function cfgLoad() {
  try {
    const r = await api('/api/file/config.json');
    $('#cfgEditor').value = r.content ?? '';
    setText('#cfgHint', 'Loaded config.json. The JSON is validated before saving.');
  } catch (e) { toast('config.json', e.message, 'err'); }
}

async function cfgSave() {
  const text = $('#cfgEditor').value;
  try { JSON.parse(text); }
  catch (e) { return toast('Invalid JSON', e.message, 'err', 6000); }
  if (!(await confirmBox('Save config.json?', 'Changes apply after the bot restarts.', 'Save'))) return;
  try {
    await api('/api/file/config.json', { method: 'POST', body: { content: text } });
    toast('Saved', 'config.json updated — restart to apply', 'ok');
  } catch (e) { toast('Save failed', e.message, 'err'); }
}

function cfgFormat() {
  try {
    $('#cfgEditor').value = JSON.stringify(JSON.parse($('#cfgEditor').value), null, 2);
    toast('Formatted', '', 'ok', 1500);
  } catch (e) { toast('Invalid JSON', e.message, 'err', 6000); }
}

/* ==========================================================================
   COOKIES  (/api/file/account.txt, /update-cookie, /api/clear-cookies-restart)
   ========================================================================== */
async function ckLoad() {
  try {
    const r = await api('/api/file/account.txt');
    $('#ckEditor').value = r.content ?? '';
  } catch (e) { toast('Cookies', e.message, 'err'); }
}

async function ckSave(restart) {
  const cookieData = $('#ckEditor').value.trim();
  if (!cookieData) return toast('Empty', 'Paste the cookie / appstate first', 'warn');
  if (restart && !(await confirmBox('Save & restart?', 'The bot will restart with the new cookies.', 'Save & restart'))) return;
  try {
    await api('/update-cookie', { method: 'POST', body: { cookieData, restartBot: !!restart } });
    toast('Saved', restart ? 'Restarting bot…' : 'Cookies saved', 'ok');
  } catch (e) { toast('Save failed', e.message, 'err'); }
}

async function ckClear() {
  if (!(await confirmBox('Clear cookies?', 'This clears the saved login and restarts the bot.', 'Clear & restart'))) return;
  try {
    await api('/api/clear-cookies-restart', { method: 'POST' });
    toast('Cleared', 'Bot is restarting…', 'warn');
    $('#ckEditor').value = '';
  } catch (e) { toast('Clear failed', e.message, 'err'); }
}

/* ==========================================================================
   SCRIPTS  (/api/scripts/:type[/:file])
   ========================================================================== */
const sc = { type: 'cmds', file: null, dirty: false };

async function scLoadList() {
  try {
    const r = await api(`/api/scripts/${sc.type}`);
    const list = $('#scList');
    list.innerHTML = '';
    const files = r.files || [];
    if (!files.length) list.innerHTML = '<div class="muted" style="padding:12px">No scripts in this folder</div>';
    for (const f of files) {
      const btn = document.createElement('button');
      btn.className = 'row-item' + (sc.file === f ? ' active' : '');
      btn.innerHTML = `<i class="fa-regular fa-file-code"></i><span>${esc(f)}</span>`;
      btn.onclick = () => scOpen(f);
      list.appendChild(btn);
    }
  } catch (e) { toast('Scripts', e.message, 'err'); }
}

async function scOpen(name) {
  if (sc.dirty && !(await confirmBox('Discard changes?', 'You have unsaved changes.', 'Discard'))) return;
  try {
    const r = await api(`/api/scripts/${sc.type}/${encodeURIComponent(name)}`);
    sc.file = name; sc.dirty = false;
    setText('#scName', `scripts/${sc.type}/${name}`);
    $('#scEditor').value = r.content ?? '';
    scLoadList();
  } catch (e) { toast('Cannot open script', e.message, 'err'); }
}

async function scSave() {
  if (!sc.file) return toast('Nothing selected', 'Open a script first', 'warn');
  try {
    await api(`/api/scripts/${sc.type}/${encodeURIComponent(sc.file)}`, { method: 'POST', body: { content: $('#scEditor').value } });
    sc.dirty = false;
    toast('Saved', sc.file, 'ok');
  } catch (e) { toast('Save failed', e.message, 'err'); }
}

async function scNew() {
  const name = window.prompt('New script name (e.g. hello.js):');
  if (!name) return;
  const filename = name.endsWith('.js') ? name : name + '.js';
  try {
    await api(`/api/scripts/${sc.type}`, { method: 'POST', body: { filename, content: sc.type === 'cmds'
      ? `module.exports = {\n  config: { name: "${filename.replace(/\.js$/, '')}", version: "1.0", author: "N1SA9", role: 0, category: "utility", shortDescription: "" },\n  onStart: async function ({ message }) {\n    return message.reply("Hello!");\n  }\n};\n`
      : `module.exports = {\n  config: { name: "${filename.replace(/\.js$/, '')}" },\n  onEvent: async function () {}\n};\n` } });
    toast('Created', filename, 'ok');
    await scLoadList();
    scOpen(filename);
  } catch (e) { toast('Create failed', e.message, 'err'); }
}

async function scDelete() {
  if (!sc.file) return;
  if (!(await confirmBox('Delete script?', `${sc.file} will be deleted.`, 'Delete'))) return;
  try {
    await api(`/api/scripts/${sc.type}/${encodeURIComponent(sc.file)}`, { method: 'DELETE' });
    toast('Deleted', sc.file, 'ok');
    sc.file = null; $('#scEditor').value = ''; setText('#scName', 'No script selected');
    scLoadList();
  } catch (e) { toast('Delete failed', e.message, 'err'); }
}

/* ==========================================================================
   COMMAND SWITCHES  (/api/commands)
   ========================================================================== */
const commandManager = { items: [], selected: null, busy: false };

function commandOpen(command) {
  commandManager.selected = command;
  $$('.command-row').forEach(row => row.classList.toggle('active', row.dataset.filename === command.filename));
  setText('#commandName', command.name);
  setText('#commandDescription', command.description || 'No description provided.');
  setText('#commandFile', command.filename);
  setText('#commandCategory', command.category);
  setText('#commandRole', command.role);
  setText('#commandAliases', command.aliases.length ? command.aliases.join(', ') : 'None');
  setText('#commandVersion', command.version);
  $('#commandState').innerHTML = `<span class="tag ${command.enabled ? 'ok' : 'no'}">${command.enabled ? 'Enabled' : 'Disabled'}</span>`;
  $('#commandToggle').textContent = command.enabled ? 'Disable command' : 'Enable command';
  $('#commandToggle').disabled = commandManager.busy;
  $('#commandSource').disabled = false;
}

async function commandLoad() {
  try {
    const result = await api('/api/commands');
    commandManager.items = result.commands || [];
    const list = $('#commandList');
    list.replaceChildren();
    const enabledCount = commandManager.items.filter(command => command.enabled).length;
    setText('#commandCount', `${enabledCount}/${commandManager.items.length} enabled`);
    for (const command of commandManager.items) {
      const row = document.createElement('button');
      row.className = `row-item command-row${commandManager.selected?.filename === command.filename ? ' active' : ''}`;
      row.dataset.filename = command.filename;
      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-terminal';
      const label = document.createElement('span');
      label.textContent = command.name;
      const state = document.createElement('span');
      state.className = `tag command-row-state ${command.enabled ? 'ok' : 'no'}`;
      state.textContent = command.enabled ? 'On' : 'Off';
      row.append(icon, label, state);
      row.addEventListener('click', () => commandOpen(command));
      list.appendChild(row);
    }

    if (!commandManager.items.length) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = 'No command files found.';
      list.appendChild(empty);
    }
    if (commandManager.selected) {
      const selected = commandManager.items.find(command => command.filename === commandManager.selected.filename);
      if (selected) commandOpen(selected);
      else commandManager.selected = null;
    }
    if (!commandManager.selected && commandManager.items.length)
      commandOpen(commandManager.items[0]);
  } catch (error) {
    toast('Commands unavailable', error.message, 'err');
  }
}

async function commandToggle() {
  const command = commandManager.selected;
  if (!command || commandManager.busy) return;
  const nextEnabled = !command.enabled;
  const action = nextEnabled ? 'Enable' : 'Disable';
  if (!(await confirmBox(`${action} ${command.name}?`, `${command.name} will be ${nextEnabled ? 'available' : 'unavailable'} to bot users immediately.`, action))) return;
  commandManager.busy = true;
  $('#commandToggle').disabled = true;
  try {
    const result = await api(`/api/commands/${encodeURIComponent(command.filename)}/state`, {
      method: 'POST',
      body: { enabled: nextEnabled }
    });
    command.enabled = result.enabled;
    toast('Command updated', `${command.name} is ${result.enabled ? 'enabled' : 'disabled'}.`, 'ok');
    await commandLoad();
  } catch (error) {
    toast('Command update failed', error.message, 'err');
  } finally {
    commandManager.busy = false;
    if (commandManager.selected) $('#commandToggle').disabled = false;
  }
}

async function commandOpenSource() {
  const command = commandManager.selected;
  if (!command) return;
  sc.type = 'cmds';
  sc.file = null;
  await showView('scripts');
  await scOpen(command.filename);
}

/* ==========================================================================
   CODE AGENT  (/api/code-agent/*)
   ========================================================================== */
const codeAgent = { diagnostics: [], selectedFile: '', proposalId: null, busy: false };

function agentSelectFile(filePath) {
  codeAgent.selectedFile = filePath;
  const diagnostics = codeAgent.diagnostics.filter(item => item.filePath === filePath);
  setText('#agentSelectedFile', filePath);
  const list = $('#agentIssues');
  $$('.row-item', list).forEach(button => button.classList.toggle('active', button.dataset.file === filePath));
  $('#agentDiagnostics').textContent = diagnostics.map(item =>
    `${item.severity.toUpperCase()} ${item.ruleId} ${item.line}:${item.column}\n${item.message}`
  ).join('\n\n');
  $('#agentPropose').disabled = !diagnostics.some(item => item.severity === 'error');
  $('#agentPatch').hidden = true;
  codeAgent.proposalId = null;
}

async function agentScan() {
  $('#agentScan').disabled = true;
  setText('#agentStatus', 'Scanning…');
  $('#agentPatch').hidden = true;
  try {
    const result = await api('/api/code-agent/scan', {
      method: 'POST',
      body: { scope: $('#agentScope').value }
    });
    codeAgent.diagnostics = result.diagnostics || [];
    codeAgent.selectedFile = '';
    const list = $('#agentIssues');
    list.replaceChildren();
    const errors = codeAgent.diagnostics.filter(item => item.severity === 'error');
    const grouped = [...new Set(errors.map(item => item.filePath))];
    setText('#agentScanSummary', `${result.fileCount} files scanned · ${result.errorCount} errors · ${result.warningCount} warnings${result.truncated ? ' · file scan capped' : ''}`);
    for (const filePath of grouped) {
      const count = errors.filter(item => item.filePath === filePath).length;
      const button = document.createElement('button');
      button.className = 'row-item';
      button.dataset.file = filePath;
      button.textContent = `${filePath} (${count})`;
      button.addEventListener('click', () => agentSelectFile(filePath));
      list.appendChild(button);
    }
    if (grouped.length) agentSelectFile(grouped[0]);
    else {
      setText('#agentSelectedFile', 'No files with errors');
      $('#agentDiagnostics').textContent = '';
      $('#agentPropose').disabled = true;
    }
    setText('#agentStatus', 'Scan complete');
  } catch (error) {
    setText('#agentStatus', 'Scan failed');
    toast('Code Agent scan failed', error.message, 'err');
  } finally {
    $('#agentScan').disabled = false;
  }
}

async function agentPropose() {
  if (!codeAgent.selectedFile || codeAgent.busy) return;
  if (!(await confirmBox(
    'Send source to the AI provider?',
    `The complete selected file ${codeAgent.selectedFile}, its diagnostics, and your instructions will be sent to Anthropic when ANTHROPIC_API_KEY is configured; otherwise they will be sent to Google Gemini using GEMINI_API_KEY. The selected provider may process this data under its own policies. Proceed?`,
    'Send & propose'
  ))) return;
  codeAgent.busy = true;
  $('#agentPropose').disabled = true;
  setText('#agentStatus', 'Requesting proposal…');
  try {
    const result = await api('/api/code-agent/propose', {
      method: 'POST',
      body: {
        filePath: codeAgent.selectedFile,
        prompt: $('#agentPrompt').value,
        consent: true
      }
    });
    codeAgent.proposalId = result.id;
    setText('#agentPatchSummary', result.summary || 'Review the complete proposed file below.');
    $('#agentBefore').textContent = result.before;
    $('#agentAfter').textContent = result.after;
    $('#agentPatch').hidden = false;
    setText('#agentStatus', 'Review the proposal before applying');
  } catch (error) {
    setText('#agentStatus', 'Proposal failed');
    toast('Proposal failed', error.message, 'err');
  } finally {
    codeAgent.busy = false;
    $('#agentPropose').disabled = false;
  }
}

async function agentApply() {
  if (!codeAgent.proposalId) return;
  if (!(await confirmBox(
    'Apply this patch?',
    `Replace ${codeAgent.selectedFile} with the proposed content? The server will re-check that the file has not changed and passes syntax/lint validation.`,
    'Apply patch'
  ))) return;
  try {
    const result = await api('/api/code-agent/apply', {
      method: 'POST',
      body: { id: codeAgent.proposalId }
    });
    codeAgent.proposalId = null;
    $('#agentPatch').hidden = true;
    toast('Patch applied', result.message, 'ok', 6000);
    setText('#agentStatus', 'Applied and validated');
    await agentScan();
  } catch (error) {
    toast('Patch not applied', error.message, 'err');
    setText('#agentStatus', 'Apply failed');
  }
}

/* ==========================================================================
   MESSENGER INBOX  (/api/inbox/*)
   ========================================================================== */
const inbox = { threads: [], selected: null, busy: false, reacting: new Set(), historyRequest: 0, filter: 'all', dmEnabled: false, members: [], membersRequest: 0, messages: [], replyTo: null, socialTab: 'friends', socialRequest: 0, friends: [], requests: [], acceptingRequests: new Set() };

function inboxThreadMatchesFilter(thread) {
  return inbox.filter === 'all' ||
    (inbox.filter === 'direct' && !thread.isGroup) ||
    (inbox.filter === 'groups' && thread.isGroup);
}

function inboxClearSelection() {
  inboxCloseMembers();
  inboxClearReply();
  inbox.selected = null;
  inbox.historyRequest++;
  inbox.messages = [];
  setText('#inboxThreadName', 'Choose a conversation');
  setText('#inboxThreadType', '');
  $('#inboxMembersButton').hidden = true;
  $('#inboxInput').value = '';
  $('#inboxInput').disabled = true;
  $('#inboxSend').disabled = true;
  $('#inboxMessages').textContent = 'Select a conversation to view messages.';
}

function inboxClearReply() {
  inbox.replyTo = null;
  $('#inboxReplyContext').hidden = true;
  setText('#inboxReplyName', '');
  setText('#inboxReplyPreview', '');
}

function inboxSetReply(message) {
  if (!message?.messageID) return;
  inbox.replyTo = message;
  setText('#inboxReplyName', `Replying to ${message.senderName} (${message.senderID || 'unknown ID'})`);
  setText('#inboxReplyPreview', message.body || '(message has no text)');
  $('#inboxReplyContext').hidden = false;
  $('#inboxInput').focus();
}

function inboxRenderThreads() {
  const list = $('#inboxThreads');
  list.replaceChildren();
  const threads = inbox.threads.filter(inboxThreadMatchesFilter);
  for (const thread of threads) {
    const button = document.createElement('button');
    button.className = `row-item${inbox.selected?.threadID === thread.threadID ? ' active' : ''}`;
    button.dataset.thread = thread.threadID;
    const avatar = document.createElement('span');
    avatar.className = 'inbox-thread-avatar';
    const icon = document.createElement('i');
    icon.className = thread.isGroup ? 'fa-solid fa-users' : 'fa-regular fa-user';
    avatar.appendChild(icon);
    if (thread.isGroup && thread.hasImage) {
      const image = document.createElement('img');
      image.src = `/api/inbox/threads/${encodeURIComponent(thread.threadID)}/avatar`;
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => {
        image.onerror = null;
        image.hidden = true;
      };
      avatar.appendChild(image);
    }
    const label = document.createElement('span');
    label.className = 'inbox-thread-label';
    label.textContent = thread.name;
    const unread = document.createElement('span');
    unread.className = 'sz';
    unread.textContent = thread.unreadCount ? String(thread.unreadCount) : (thread.isGroup ? 'Group' : 'DM');
    button.append(avatar, label, unread);
    button.addEventListener('click', () => inboxOpenThread(thread));
    list.appendChild(button);
  }
  if (!threads.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = inbox.filter === 'direct' ? 'No direct messages found.' :
      inbox.filter === 'groups' ? 'No group conversations found.' : 'No conversations found.';
    list.appendChild(empty);
  }
}

function inboxSetFilter(filter) {
  inbox.filter = filter;
  $$('[data-inbox-filter]', $('#inboxFilter')).forEach(button =>
    button.classList.toggle('active', button.dataset.inboxFilter === filter)
  );
  if (inbox.selected && !inboxThreadMatchesFilter(inbox.selected))
    inboxClearSelection();
  inboxRenderThreads();
}

async function inboxLoadThreads(limit = 100) {
  $('#inboxRefresh').disabled = true;
  try {
    const result = await api(`/api/inbox/threads?limit=${Math.max(1, Math.min(Number(limit) || 50, 100))}`);
    inbox.threads = result.threads || [];
    inbox.botID = result.botID || '';
    setText('#inboxBotId', `Bot ID: ${inbox.botID || '—'}`);
    inboxRenderThreads();
    if (inbox.selected && !inbox.threads.some(thread => thread.threadID === inbox.selected.threadID))
      inboxClearSelection();
    else if (inbox.selected && !inboxThreadMatchesFilter(inbox.selected))
      inboxClearSelection();
    if (inbox.selected) await inboxOpenThread(inbox.selected);
  } catch (error) {
    toast('Inbox unavailable', error.message, 'err');
  } finally {
    $('#inboxRefresh').disabled = false;
  }
}

async function dmSettingsLoad() {
  const toggle = $('#dmBotToggle');
  toggle.disabled = true;
  setText('#dmBotStatus', 'Loading DM setting…');
  try {
    const result = await api('/api/dm-settings');
    inbox.dmEnabled = result.enabled === true;
    toggle.checked = inbox.dmEnabled;
    setText('#dmBotStatus', inbox.dmEnabled ? 'Commands enabled' : 'Commands disabled');
  } catch (error) {
    setText('#dmBotStatus', 'Could not load setting');
    toast('DM setting unavailable', error.message, 'err');
  } finally {
    toggle.disabled = false;
  }
}

async function dmSettingsChange(event) {
  const toggle = event.currentTarget;
  const requested = toggle.checked;
  toggle.disabled = true;
  setText('#dmBotStatus', 'Saving…');
  try {
    const result = await api('/api/dm-settings', {
      method: 'POST',
      body: { enabled: requested }
    });
    inbox.dmEnabled = result.enabled === true;
    toggle.checked = inbox.dmEnabled;
    setText('#dmBotStatus', inbox.dmEnabled ? 'Commands enabled' : 'Commands disabled');
    toast('DM setting saved', inbox.dmEnabled ? 'The bot will accept commands in direct messages.' : 'The bot will ignore direct messages.', 'ok');
  } catch (error) {
    toggle.checked = inbox.dmEnabled;
    setText('#dmBotStatus', 'Could not save setting');
    toast('DM setting not saved', error.message, 'err');
  } finally {
    toggle.disabled = false;
  }
}

function inboxCloseMembers() {
  const dialog = $('#inboxMembersDialog');
  inbox.membersRequest++;
  $('#inboxMembersButton').disabled = false;
  if (dialog.open) dialog.close();
}

function inboxSocialSetTab(tab) {
  inbox.socialTab = tab;
  $$('.inbox-social-tabs [data-social-tab]').forEach(button => {
    const active = button.dataset.socialTab === tab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  $('#inboxFriendsList').hidden = tab !== 'friends';
  $('#inboxMessageRequestsList').hidden = tab !== 'requests';
  $('#inboxFacebookRequestsPanel').hidden = tab !== 'facebook';
  if (tab === 'facebook')
    setText('#inboxSocialStatus', 'Facebook friend requests');
  else
    inboxSocialLoad();
}

function inboxRenderSocialList() {
  const isFriends = inbox.socialTab === 'friends';
  const list = isFriends ? $('#inboxFriendsList') : $('#inboxMessageRequestsList');
  const items = isFriends ? inbox.friends : inbox.requests;
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'inbox-social-empty';
    empty.textContent = isFriends ? 'No friends returned by Messenger.' : 'No pending Messenger message requests.';
    list.appendChild(empty);
    return;
  }

  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'inbox-social-row';
    row.setAttribute('role', 'listitem');
    const avatar = document.createElement('span');
    avatar.className = 'inbox-social-avatar';
    const icon = document.createElement('i');
    icon.className = isFriends ? 'fa-regular fa-user' : 'fa-regular fa-envelope';
    avatar.appendChild(icon);
    if (isFriends && item.userID) {
      const image = document.createElement('img');
      image.src = `/api/inbox/avatars/${encodeURIComponent(item.userID)}`;
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => {
        image.onerror = null;
        image.hidden = true;
      };
      avatar.appendChild(image);
    }

    const info = document.createElement('div');
    info.className = 'inbox-social-info';
    const name = document.createElement('strong');
    name.textContent = item.name;
    const id = document.createElement('code');
    id.textContent = `${isFriends ? 'UID' : 'Thread ID'}: ${isFriends ? item.userID : item.threadID}`;
    info.append(name, id);
    if (!isFriends && item.snippet) {
      const snippet = document.createElement('span');
      snippet.className = 'inbox-social-snippet';
      snippet.textContent = item.snippet;
      info.appendChild(snippet);
    }
    row.append(avatar, info);

    if (!isFriends) {
      const accept = document.createElement('button');
      accept.className = 'btn grad sm';
      accept.type = 'button';
      accept.textContent = 'Accept';
      accept.disabled = inbox.acceptingRequests.has(item.threadID);
      accept.addEventListener('click', () => inboxAcceptMessageRequest(item.threadID));
      row.appendChild(accept);
    }
    list.appendChild(row);
  }
}

async function inboxSocialLoad() {
  const tab = inbox.socialTab;
  const requestId = ++inbox.socialRequest;
  const list = tab === 'friends' ? $('#inboxFriendsList') : $('#inboxMessageRequestsList');
  const endpoint = tab === 'friends' ? '/api/inbox/friends' : '/api/inbox/message-requests';
  list.textContent = 'Loading…';
  setText('#inboxSocialStatus', tab === 'friends' ? 'Loading friends…' : 'Loading message requests…');
  $('#inboxSocialRefresh').disabled = true;
  try {
    const result = await api(endpoint);
    if (tab === 'friends')
      inbox.friends = result.friends || [];
    else
      inbox.requests = result.requests || [];
    if (requestId === inbox.socialRequest && tab === inbox.socialTab) {
      setText('#inboxSocialStatus', tab === 'friends'
        ? `${Number(result.friendCount) || inbox.friends.length} friends`
        : `${inbox.requests.length} message requests`);
      inboxRenderSocialList();
    }
  } catch (error) {
    if (requestId === inbox.socialRequest) {
      list.textContent = error.message;
      setText('#inboxSocialStatus', 'Could not load this list');
      toast('Friends and requests unavailable', error.message, 'err');
    }
  } finally {
    if (requestId === inbox.socialRequest)
      $('#inboxSocialRefresh').disabled = false;
  }
}

async function inboxAcceptMessageRequest(threadID) {
  if (inbox.acceptingRequests.has(threadID)) return;
  inbox.acceptingRequests.add(threadID);
  inboxRenderSocialList();
  try {
    await api(`/api/inbox/message-requests/${encodeURIComponent(threadID)}/accept`, { method: 'POST' });
    inbox.requests = inbox.requests.filter(request => request.threadID !== threadID);
    setText('#inboxSocialStatus', `${inbox.requests.length} message requests`);
    toast('Request accepted', 'The conversation was moved to the inbox.', 'ok');
  } catch (error) {
    toast('Request not accepted', error.message, 'err');
  } finally {
    inbox.acceptingRequests.delete(threadID);
    inboxRenderSocialList();
  }
}

function inboxSocialOpen() {
  const dialog = $('#inboxSocialDialog');
  if (!dialog.open) dialog.showModal();
  if (inbox.socialTab === 'facebook')
    setText('#inboxSocialStatus', 'Facebook friend requests');
  else
    inboxSocialLoad();
}

function inboxRenderMembers() {
  const list = $('#inboxMembersList');
  const query = $('#inboxMemberSearch').value.trim().toLocaleLowerCase();
  const members = inbox.members.filter(member =>
    `${member.name} ${member.userID}`.toLocaleLowerCase().includes(query)
  );
  list.replaceChildren();
  if (!members.length) {
    const empty = document.createElement('div');
    empty.className = 'muted inbox-members-empty';
    empty.textContent = inbox.members.length ? 'No matching members.' : 'No group members returned.';
    list.appendChild(empty);
    return;
  }
  for (const member of members) {
    const row = document.createElement('div');
    row.className = 'inbox-member-row';
    row.setAttribute('role', 'listitem');
    const name = document.createElement('strong');
    name.className = 'inbox-member-name';
    name.textContent = member.name;
    const userID = document.createElement('code');
    userID.className = 'inbox-member-id';
    userID.textContent = member.userID;
    row.append(name, userID);
    list.appendChild(row);
  }
}

async function inboxShowMembers() {
  const thread = inbox.selected;
  if (!thread?.isGroup) return;

  const requestId = ++inbox.membersRequest;
  const dialog = $('#inboxMembersDialog');
  inbox.members = [];
  $('#inboxMemberSearch').value = '';
  setText('#inboxMembersTitle', thread.name);
  setText('#inboxMembersCount', 'Loading members…');
  $('#inboxMembersList').textContent = 'Loading members…';
  $('#inboxMembersButton').disabled = true;
  if (!dialog.open) dialog.showModal();

  try {
    const result = await api(`/api/inbox/threads/${encodeURIComponent(thread.threadID)}/members`);
    if (requestId !== inbox.membersRequest || inbox.selected?.threadID !== thread.threadID) return;
    inbox.members = result.members || [];
    const missingNames = Number(result.missingNameCount) || 0;
    setText('#inboxMembersCount', `${inbox.members.length} members${missingNames ? ` · ${missingNames} names unavailable` : ''}`);
    setText('#inboxMembersButtonLabel', `Members (${inbox.members.length})`);
    inboxRenderMembers();
  } catch (error) {
    if (requestId !== inbox.membersRequest) return;
    setText('#inboxMembersCount', 'Could not load members');
    $('#inboxMembersList').textContent = error.message;
    toast('Group members unavailable', error.message, 'err');
  } finally {
    if (requestId === inbox.membersRequest)
      $('#inboxMembersButton').disabled = false;
  }
}

async function inboxOpenThread(thread) {
  if (inbox.selected?.threadID !== thread.threadID)
    inboxCloseMembers();
  inboxClearReply();
  inbox.selected = thread;
  const requestId = ++inbox.historyRequest;
  $$('.row-item', $('#inboxThreads')).forEach(button => button.classList.toggle('active', button.dataset.thread === thread.threadID));
  setText('#inboxThreadName', thread.name);
  setText('#inboxThreadType', thread.isGroup ? 'Group' : 'Direct message');
  const threadAvatar = $('#inboxThreadAvatar');
  threadAvatar.hidden = !thread.isGroup || !thread.hasImage;
  threadAvatar.alt = thread.isGroup ? `${thread.name} group picture` : '';
  threadAvatar.onerror = () => {
    threadAvatar.onerror = null;
    threadAvatar.hidden = true;
  };
  if (!threadAvatar.hidden)
    threadAvatar.src = `/api/inbox/threads/${encodeURIComponent(thread.threadID)}/avatar`;
  $('#inboxMembersButton').hidden = !thread.isGroup;
  $('#inboxMembersButton').disabled = false;
  setText('#inboxMembersButtonLabel', 'Members');
  $('#inboxInput').disabled = false;
  $('#inboxSend').disabled = false;
  $('#inboxMessages').textContent = 'Loading messages…';
  try {
    const result = await api(`/api/inbox/threads/${encodeURIComponent(thread.threadID)}/messages`);
    if (requestId !== inbox.historyRequest) return;
    const box = $('#inboxMessages');
    box.replaceChildren();
    const messages = (result.messages || []).slice().sort((a, b) => a.timestamp - b.timestamp);
    inbox.messages = messages;
    if (result.profileLookupFailed || result.profileUnavailableCount)
      toast('Some sender profiles unavailable', 'Names or profile pictures could not be loaded for every message sender.', 'warn');
    for (const message of messages) {
      const row = document.createElement('div');
      row.className = `inbox-message${message.senderID === inbox.botID ? ' own' : ''}`;
      row.dataset.messageId = message.messageID;

      const heading = document.createElement('div');
      heading.className = 'inbox-message-head';
      const avatar = document.createElement('img');
      avatar.className = 'inbox-avatar';
      avatar.src = message.avatarUrl || '/assets/images/logo.png';
      avatar.alt = `${message.senderName} profile picture`;
      avatar.loading = 'lazy';
      avatar.referrerPolicy = 'no-referrer';
      avatar.onerror = () => {
        avatar.onerror = null;
        avatar.src = '/assets/images/logo.png';
      };

      const identity = document.createElement('div');
      identity.className = 'inbox-sender-info';
      const senderName = document.createElement('strong');
      senderName.className = 'inbox-sender';
      senderName.textContent = message.senderName;
      const senderID = document.createElement('code');
      senderID.className = 'inbox-sender-id';
      senderID.textContent = `UID: ${message.senderID || 'unavailable'}`;
      const date = message.timestamp ? new Date(message.timestamp).toLocaleString() : '';
      const time = document.createElement('time');
      time.className = 'inbox-message-time';
      time.textContent = date;
      identity.append(senderName, senderID, time);

      const actions = document.createElement('div');
      actions.className = 'inbox-message-actions';
      const replyButton = document.createElement('button');
      replyButton.className = 'inbox-action';
      replyButton.type = 'button';
      replyButton.dataset.messageAction = 'reply';
      replyButton.dataset.messageId = message.messageID;
      replyButton.title = 'Reply to message';
      replyButton.setAttribute('aria-label', 'Reply to message');
      replyButton.disabled = !message.messageID;
      replyButton.innerHTML = '<i class="fa-solid fa-reply"></i>';

      const reactionButton = document.createElement('button');
      reactionButton.className = 'inbox-action';
      reactionButton.type = 'button';
      reactionButton.dataset.messageAction = 'toggle-reactions';
      reactionButton.title = 'React to message';
      reactionButton.setAttribute('aria-label', 'Choose a reaction');
      reactionButton.setAttribute('aria-expanded', 'false');
      reactionButton.innerHTML = '<i class="fa-regular fa-face-smile"></i>';
      actions.append(replyButton, reactionButton);

      const body = document.createElement('div');
      body.className = 'inbox-body';
      body.textContent = message.isUnsent ? '(message unsent)' : message.body;

      const reactionPicker = document.createElement('div');
      reactionPicker.className = 'inbox-reaction-picker';
      reactionPicker.hidden = true;
      for (const reaction of ['👍', '❤️', '😂', '😮', '😢', '😡']) {
        const option = document.createElement('button');
        option.className = 'inbox-reaction-option';
        option.type = 'button';
        option.dataset.messageAction = 'react';
        option.dataset.messageId = message.messageID;
        option.dataset.reaction = reaction;
        option.textContent = reaction;
        option.title = `React with ${reaction}`;
        option.disabled = !message.messageID;
        reactionPicker.appendChild(option);
      }

      heading.append(avatar, identity, actions);
      row.append(heading, body, reactionPicker);
      box.appendChild(row);
    }
    if (!messages.length) box.textContent = 'No text messages in this conversation.';
    box.scrollTop = box.scrollHeight;
  } catch (error) {
    if (requestId !== inbox.historyRequest) return;
    $('#inboxMessages').textContent = error.message;
    toast('Could not load messages', error.message, 'err');
  }
}

async function inboxReact(messageID, reaction) {
  if (!inbox.selected || inbox.reacting.has(messageID)) return;
  const threadID = inbox.selected.threadID;
  inbox.reacting.add(messageID);
  try {
    await api('/api/inbox/reactions', {
      method: 'POST',
      body: { threadID, messageID, reaction }
    });
    toast('Reaction sent', reaction, 'ok');
  } catch (error) {
    toast('Reaction not sent', error.message, 'err');
  } finally {
    inbox.reacting.delete(messageID);
  }
}

function inboxMessageAction(event) {
  const button = event.target.closest('[data-message-action]');
  if (!button) return;
  const messageID = button.dataset.messageId;
  if (button.dataset.messageAction === 'reply') {
    const message = inbox.messages.find(item => item.messageID === messageID);
    if (message) inboxSetReply(message);
    return;
  }
  if (button.dataset.messageAction === 'toggle-reactions') {
    const picker = button.closest('.inbox-message')?.querySelector('.inbox-reaction-picker');
    if (!picker) return;
    picker.hidden = !picker.hidden;
    button.setAttribute('aria-expanded', String(!picker.hidden));
    return;
  }
  if (button.dataset.messageAction === 'react') {
    inboxReact(messageID, button.dataset.reaction);
    button.closest('.inbox-reaction-picker').hidden = true;
  }
}

async function inboxSend() {
  if (!inbox.selected || inbox.busy) return;
  const thread = inbox.selected;
  const input = $('#inboxInput');
  const body = input.value.trim();
  if (!body) return;
  const replyToMessageID = inbox.replyTo?.messageID || null;
  inbox.busy = true;
  $('#inboxSend').disabled = true;
  try {
    await api('/api/inbox/messages', {
      method: 'POST',
      body: { threadID: thread.threadID, body, replyToMessageID }
    });
    input.value = '';
    if (inbox.selected?.threadID === thread.threadID)
      await inboxOpenThread(thread);
  } catch (error) {
    toast('Message not sent', error.message, 'err');
  } finally {
    inbox.busy = false;
    $('#inboxSend').disabled = !inbox.selected;
  }
}

/* ==========================================================================
   GROUP APPROVALS  (/api/approvals)
   ========================================================================== */
const approvalManager = { busy: false, statuses: null };

async function approvalsLoad(quiet = false) {
  if (approvalManager.busy) return;
  approvalManager.busy = true;
  try {
    const result = await api('/api/approvals');
    const threads = result.threads || [];
    const nextStatuses = new Map(threads.map(thread => [thread.threadID, thread.status]));
    if (approvalManager.statuses) {
      const newlyPending = threads.filter(thread => thread.status === 'pending' && approvalManager.statuses.get(thread.threadID) !== 'pending');
      const newlyApproved = threads.filter(thread => thread.status === 'approved' && approvalManager.statuses.get(thread.threadID) !== 'approved');
      if (newlyPending.length)
        toast('New group approval', `${newlyPending.length} group chat${newlyPending.length === 1 ? '' : 's'} need review.`, 'warn', 5000);
      else if (newlyApproved.length)
        toast('Group approved', `${newlyApproved[0].name} is now approved.`, 'ok', 5000);
    }
    approvalManager.statuses = nextStatuses;

    const pendingCount = Number(result.pendingCount) || 0;
    const badge = $('#approvalBadge');
    badge.textContent = String(pendingCount);
    badge.hidden = pendingCount === 0;
    const mode = $('#approvalMode');
    mode.className = `tag ${result.approvalEnabled ? 'no' : 'ok'}`;
    mode.textContent = result.approvalEnabled ? 'Approval required' : 'Approval mode off';
    $('#approvalSummary').textContent = result.approvalEnabled
      ? `${pendingCount} pending · ${threads.length - pendingCount} approved group chat${threads.length - pendingCount === 1 ? '' : 's'}`
      : `${threads.length} group chat${threads.length === 1 ? '' : 's'} · approval mode is off`;

    const list = $('#approvalList');
    list.replaceChildren();
    for (const thread of threads) {
      const row = document.createElement('button');
      row.className = 'approval-row';
      row.type = 'button';
      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-users';
      const main = document.createElement('span');
      main.className = 'approval-row-main';
      const name = document.createElement('strong');
      name.textContent = thread.name;
      const details = document.createElement('small');
      details.textContent = `${thread.memberCount || 0} members · ID ${thread.threadID}`;
      main.append(name, details);
      const state = document.createElement('span');
      state.className = `tag approval-status ${thread.status === 'pending' ? 'no' : 'ok'}`;
      state.textContent = thread.status === 'unrestricted' ? 'Open' : thread.status;
      row.append(icon, main, state);
      row.addEventListener('click', () => approvalOpenThread(thread.threadID));
      list.appendChild(row);
    }
    if (!threads.length) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = 'No group chats were returned by Messenger.';
      list.appendChild(empty);
    }
  } catch (error) {
    const mode = $('#approvalMode');
    mode.className = 'tag no';
    mode.textContent = 'Unavailable';
    $('#approvalSummary').textContent = error.message;
    if (!quiet) toast('Approvals unavailable', error.message, 'err');
  } finally {
    approvalManager.busy = false;
  }
}

async function approvalOpenThread(threadID) {
  try {
    await Promise.resolve(showView('inbox'));
    let thread = inbox.threads.find(item => item.threadID === threadID);
    if (!thread) {
      await inboxLoadThreads(100);
      thread = inbox.threads.find(item => item.threadID === threadID);
    }
    if (!thread) {
      toast('Conversation unavailable', 'Refresh Messenger Inbox and try again.', 'err');
      return;
    }
    await inboxOpenThread(thread);
  } catch (error) {
    toast('Could not open conversation', error.message, 'err');
  }
}

/* ==========================================================================
   ACCOUNT SWITCH
   ========================================================================== */
const accountSwitchView = { busy: false, status: null };

function accountSwitchSetBusy(busy) {
  accountSwitchView.busy = busy;
  const status = accountSwitchView.status || {};
  const unavailable = !accountSwitchView.status;
  const restarting = status.restartPending === true;
  $('#accountSwitchRefresh').disabled = busy || restarting;
  $('#accountSwitchEnable').disabled = busy || unavailable || restarting || status.enabled === true;
  $('#accountSwitchDisable').disabled = busy || unavailable || restarting || status.enabled !== true;
  $('#accountSwitchToPrimary').disabled = busy || unavailable || restarting || status.enabled !== true || status.currentAccount === 'primary';
  $('#accountSwitchToSecondary').disabled = busy || unavailable || restarting || status.enabled !== true || !status.secondaryConfigured || status.currentAccount === 'secondary';
  $('#accountSwitchSaveSecondary').disabled = busy || unavailable || restarting;
  $('#accountSwitchClearSecondary').disabled = busy || unavailable || restarting || !status.secondaryPresent;
}

async function accountSwitchLoad() {
  try {
    const status = await api('/api/account-switch');
    accountSwitchView.status = status;
    const enabled = status.enabled === true;
    const mode = $('#accountSwitchMode');
    mode.className = `tag ${enabled ? 'ok' : 'no'}`;
    mode.textContent = enabled ? 'Enabled' : 'Disabled';
    setText('#accountSwitchCurrent', String(status.currentAccount || 'unknown').toUpperCase());
    setText('#accountSwitchCount', String(status.switchCount ?? 0));
    setText('#accountSwitchPrimary', status.primaryConfigured ? 'Configured' : 'Not configured');
    setText('#accountSwitchSecondary', status.secondaryConfigured ? 'Configured' : 'Not configured');
    if (status.restartPending) {
      mode.className = 'tag no';
      mode.textContent = 'Restarting…';
    }
    accountSwitchSetBusy(accountSwitchView.busy);
  } catch (error) {
    accountSwitchView.status = null;
    const mode = $('#accountSwitchMode');
    mode.className = 'tag no';
    mode.textContent = 'Unavailable';
    setText('#accountSwitchCurrent', error.message);
    accountSwitchSetBusy(false);
    toast('Account switch status unavailable', error.message, 'err');
  }
}

async function accountSwitchRun(action, values = {}) {
  if (accountSwitchView.busy) return;

  if (action === 'switch') {
    const account = values.account;
    if (!(await confirmBox(
      `Switch to ${account}?`,
      'The bot will restart and log in using that account’s appstate.',
      'Switch & restart'
    ))) return;
  } else if (action === 'mode' && values.enabled === false) {
    if (!(await confirmBox(
      'Disable account switching?',
      'Account switching will be disabled. If the secondary account is active, the bot will restart using the primary account.',
      'Disable'
    ))) return;
  } else if (action === 'clear-secondary') {
    if (!(await confirmBox(
      'Clear secondary appstate?',
      'The saved secondary cookies will be deleted. If that account is active, the bot will restart using the primary account.',
      'Clear appstate'
    ))) return;
  }

  accountSwitchSetBusy(true);
  try {
    const body = { action, ...values };
    if (action === 'save-secondary') body.cookieData = $('#secondaryAppstate').value;
    const result = await api('/api/account-switch', { method: 'POST', body });
    if (action === 'save-secondary') $('#secondaryAppstate').value = '';
    toast(
      'Account switch updated',
      result.restartRequired
        ? 'Bot restarting. Sign in to the Dashboard again after it comes back.'
        : 'Settings saved.',
      result.restartRequired ? 'warn' : 'ok'
    );
    if (result.restartRequired) {
      accountSwitchView.status = { ...(accountSwitchView.status || {}), restartPending: true };
      const mode = $('#accountSwitchMode');
      mode.className = 'tag no';
      mode.textContent = 'Restarting…';
      setPill(false, 'Restarting with updated account settings');
      return;
    }
    await accountSwitchLoad();
  } catch (error) {
    toast('Account switch failed', error.message, 'err');
  } finally {
    accountSwitchSetBusy(false);
  }
}

/* ==========================================================================
   FCA SWITCHER  (/api/fca)
   ========================================================================== */
async function fcaLoad() {
  setText('#fcaCurrent', 'Loading FCA package status…');
  try {
    const r = await api('/api/fca');
    setText('#fcaCurrent', `Runtime: ${r.current || 'unknown'} · Saved selection: ${r.selected || 'kurumi-fca'}`);
    $('#fcaPackageSelect').value = r.selected || 'kurumi-fca';
    $('#fcaBody').innerHTML = (r.packages || []).map(p => `
      <tr>
        <td class="mono">${esc(p.name)}</td>
        <td class="mono">${esc(p.version || '—')}</td>
        <td><span class="tag ${p.installed ? 'ok' : 'no'}">${p.alias ? 'Compatibility alias' : p.installed ? 'Installed' : 'Missing'}</span></td>
      </tr>`).join('');
    $('#fcaApply').disabled = !(r.packages || []).some(p => p.name === $('#fcaPackageSelect').value && p.installed);
  } catch (e) {
    setText('#fcaCurrent', 'Unable to load FCA package information.');
    toast('FCA', e.message, 'err');
  }
}

async function fcaSwitch() {
  const selected = $('#fcaPackageSelect').value;
  if (!(await confirmBox(
    'Switch FCA package?',
    `Save ${selected} as the login adapter and restart the bot?`,
    'Switch & restart'
  ))) return;
  try {
    await api('/api/fca', { method: 'POST', body: { package: selected } });
    toast('FCA saved', `Restarting with ${selected}…`, 'warn');
    setPill(false, 'Restarting with the selected FCA package');
    await api('/api/restart', { method: 'POST' });
  } catch (error) {
    toast('FCA switch failed', error.message, 'err');
    fcaLoad();
  }
}

/* ==========================================================================
   SYSTEM actions
   ========================================================================== */
async function restartBot() {
  if (!(await confirmBox('Restart bot?', 'The bot will restart and be offline for a few seconds.', 'Restart'))) return;
  try {
    await api('/api/restart', { method: 'POST' });
    toast('Restarting', 'Bot is restarting…', 'warn');
    setPill(false, 'Restarting');
    setTimeout(refreshOverview, 6000);
  } catch (e) { toast('Restart failed', e.message, 'err'); }
}

async function logout() {
  try { await fetch('/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
  location.href = '/login';
}

/* ==========================================================================
   INIT
   ========================================================================== */
function init() {
  // navigation
  $$('.nav-item[data-view]').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  $$('[data-goto]').forEach(b => b.addEventListener('click', () => showView(b.dataset.goto)));
  $('#menuBtn').addEventListener('click', openSidebar);
  $('#scrim').addEventListener('click', closeSidebar);
  $('#restartBtn').addEventListener('click', restartBot);
  $('#logoutBtn').addEventListener('click', logout);

  // overview
  $('#refreshBtn').addEventListener('click', async () => { await refreshOverview(); toast('Refreshed', '', 'ok', 1400); });

  // console
  $('#conClear').addEventListener('click', () => { con.lines = []; $('#bigConsole').innerHTML = ''; setText('#recentCount', '0 lines'); });
  $('#conAuto').addEventListener('click', (e) => { con.auto = !con.auto; e.currentTarget.textContent = `Auto-scroll: ${con.auto ? 'ON' : 'OFF'}`; });
  $('#conDownload').addEventListener('click', conDownload);
  $('#conFilter').addEventListener('input', (e) => { con.filter = e.target.value.trim().toLowerCase(); conRerender(); });

  // files
  $('#fxRefresh').addEventListener('click', () => fxLoad());
  $('#fxUp').addEventListener('click', () => fxLoad(fx.path.split('/').slice(0, -1).join('/')));
  $('#fxSave').addEventListener('click', fxSave);
  $('#fxDelete').addEventListener('click', fxDelete);
  $('#fxNew').addEventListener('click', fxNew);
  $('#fxEditor').addEventListener('input', () => { fx.dirty = true; });
  $('#fxEditor').addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); fxSave(); } });

  // config
  $('#cfgReload').addEventListener('click', cfgLoad);
  $('#cfgSave').addEventListener('click', cfgSave);
  $('#cfgFormat').addEventListener('click', cfgFormat);

  // cookies
  $('#ckReload').addEventListener('click', ckLoad);
  $('#ckSave').addEventListener('click', () => ckSave(false));
  $('#ckSaveRestart').addEventListener('click', () => ckSave(true));
  $('#ckClear').addEventListener('click', ckClear);

  // scripts
  $$('#scType button').forEach(b => b.addEventListener('click', () => {
    $$('#scType button').forEach(x => x.classList.toggle('active', x === b));
    sc.type = b.dataset.type; sc.file = null; $('#scEditor').value = ''; setText('#scName', 'No script selected');
    scLoadList();
  }));
  $('#scNew').addEventListener('click', scNew);
  $('#scSave').addEventListener('click', scSave);
  $('#scDelete').addEventListener('click', scDelete);
  $('#scEditor').addEventListener('input', () => { sc.dirty = true; });

  // command switches
  $('#commandRefresh').addEventListener('click', commandLoad);
  $('#commandToggle').addEventListener('click', commandToggle);
  $('#commandSource').addEventListener('click', commandOpenSource);

  // account switch
  $('#accountSwitchRefresh').addEventListener('click', accountSwitchLoad);
  $('#accountSwitchEnable').addEventListener('click', () => accountSwitchRun('mode', { enabled: true }));
  $('#accountSwitchDisable').addEventListener('click', () => accountSwitchRun('mode', { enabled: false }));
  $('#accountSwitchToPrimary').addEventListener('click', () => accountSwitchRun('switch', { account: 'primary' }));
  $('#accountSwitchToSecondary').addEventListener('click', () => accountSwitchRun('switch', { account: 'secondary' }));
  $('#accountSwitchSaveSecondary').addEventListener('click', () => accountSwitchRun('save-secondary'));
  $('#accountSwitchClearSecondary').addEventListener('click', () => accountSwitchRun('clear-secondary'));

  // fca
  $('#fcaRefresh').addEventListener('click', fcaLoad);
  $('#fcaApply').addEventListener('click', fcaSwitch);
  $('#fcaPackageSelect').addEventListener('change', () => {
    const row = [...$('#fcaBody').querySelectorAll('tr')].find(item => item.cells[0]?.textContent === $('#fcaPackageSelect').value);
    $('#fcaApply').disabled = !row || row.cells[2]?.textContent.trim() !== 'Installed';
  });

  // code agent
  $('#agentScan').addEventListener('click', agentScan);
  $('#agentPropose').addEventListener('click', agentPropose);
  $('#agentApply').addEventListener('click', agentApply);

  // inbox
  $('#inboxRefresh').addEventListener('click', () => inboxLoadThreads());
  $('#inboxFilter').addEventListener('click', (event) => {
    const button = event.target.closest('[data-inbox-filter]');
    if (button) inboxSetFilter(button.dataset.inboxFilter);
  });
  $('#dmBotToggle').addEventListener('change', dmSettingsChange);
  $('#inboxMembersButton').addEventListener('click', inboxShowMembers);
  $('#inboxMembersClose').addEventListener('click', inboxCloseMembers);
  $('#inboxMembersDialog').addEventListener('click', (event) => {
    if (event.target === $('#inboxMembersDialog'))
      inboxCloseMembers();
  });
  $('#inboxMembersDialog').addEventListener('close', () => {
    inbox.membersRequest++;
  });
  $('#inboxMemberSearch').addEventListener('input', inboxRenderMembers);
  $('#inboxFriendsButton').addEventListener('click', inboxSocialOpen);
  $('#inboxSocialClose').addEventListener('click', () => $('#inboxSocialDialog').close());
  $('#inboxSocialRefresh').addEventListener('click', inboxSocialLoad);
  $('#inboxSocialTabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-social-tab]');
    if (button && button.dataset.socialTab !== inbox.socialTab)
      inboxSocialSetTab(button.dataset.socialTab);
  });
  $('#inboxMessages').addEventListener('click', inboxMessageAction);
  $('#inboxReplyCancel').addEventListener('click', inboxClearReply);
  $('#inboxSend').addEventListener('click', inboxSend);
  $('#inboxInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      inboxSend();
    }
  });
  $('#approvalRefresh').addEventListener('click', () => approvalsLoad());

  // modal keyboard
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) $('#modalCancel').click(); });

  // lazy loaders per view
  VIEW_LOADERS.files = () => fxLoad();
  VIEW_LOADERS.console = () => { conRerender(); };
  VIEW_LOADERS.config = () => cfgLoad();
  VIEW_LOADERS.cookies = () => ckLoad();
  VIEW_LOADERS.scripts = () => scLoadList();
  VIEW_LOADERS.commands = () => commandLoad();
  VIEW_LOADERS.approvals = () => approvalsLoad();
  VIEW_LOADERS['account-switch'] = () => accountSwitchLoad();
  VIEW_LOADERS.fca = () => fcaLoad();
  VIEW_LOADERS.inbox = () => Promise.all([inboxLoadThreads(), dmSettingsLoad()]);

  // start
  conConnect();
  refreshOverview();
  setInterval(refreshOverview, 5000);
  approvalsLoad(true);
  setInterval(() => approvalsLoad(true), 30000);
  const start = (location.hash || '#overview').slice(1);
  showView(start);
}

document.addEventListener('DOMContentLoaded', init);
})();
