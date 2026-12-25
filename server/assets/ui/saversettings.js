/*
 * The settings a screen saver declares in its saver.json, under it on the
 * Screensaver tab (lib/saversettings.js keeps them). They belong to the option
 * picked, so picking another shows that one's.
 */
const SS_SET_WAIT_MS = 600;
let ssSetKey_ = '';
let ssSetSaver = '';
let ssSetValues = {};
let ssSetTimer = 0;
let ssSetBusy = false;

function renderSsSettings(active, locked) {
  const settings = active && active.settings;
  q('ss-set-row').hidden = !settings;
  if (!settings) return;
  // A change on its way would be drawn over with the value before it.
  if (ssSetTimer || ssSetBusy) return;
  ssSetSaver = active.id;
  q('ss-set-reset').hidden = !settings.changed;
  q('ss-set-reset').disabled = locked;
  const key = JSON.stringify([active.id, locked, settings.groups]);
  if (key === ssSetKey_) return;
  ssSetKey_ = key;
  const box = q('ss-set-groups');
  const focused = box.contains(document.activeElement) ? document.activeElement.id : '';
  box.innerHTML = settings.groups.map(g => `<div class="ss-video-col">
      ${g.label ? `<div class="ss-set-head">${esc(g.label)}</div>` : ''}
      ${g.items.map(s => ssSettingHtml(s, locked)).join('')}
    </div>`).join('');
  if (focused && q(focused)) q(focused).focus();
}

function ssSettingHtml(s, locked) {
  const id = 'ss-set-' + s.id;
  const attrs = `id="${id}" data-ss-set="${esc(s.id)}" aria-labelledby="${id}-lbl"${locked ? ' disabled' : ''}`;
  let control;
  if (s.type === 'list') {
    control = `<select class="pill-sel ss-sel" ${attrs}>${s.options.map(o =>
      `<option value="${esc(o.value)}"${o.value === s.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  } else if (s.type === 'range') {
    control = `<div class="lgs-range"><input type="range" ${attrs} min="${s.min}" max="${s.max}" step="${s.step}"
      value="${s.value}" data-unit="${esc(s.unit)}"><span class="num" id="${id}-num">${esc(s.value + s.unit)}</span></div>`;
  } else if (s.type === 'color') {
    control = `<input type="color" ${attrs} value="#${esc(s.value)}">`;
  } else {
    control = renderToggle({ cls: s.value ? 'good' : 'idle', on: s.value, attrs,
      label: s.value ? t('common.on', 'On') : t('common.off', 'Off') });
  }
  return `<div class="ss-set ss-set-${esc(s.type)}"><div class="ss-level-lbl" id="${id}-lbl">${esc(s.label)}</div>${control}</div>`;
}

// Sent once the changes stop, so a slider moved by its keys is saved once.
function ssSettingChanged(id, value) {
  ssSetValues[id] = value;
  clearTimeout(ssSetTimer);
  ssSetTimer = setTimeout(ssSettingsSend, SS_SET_WAIT_MS);
}

async function ssSettingsSend() {
  ssSetTimer = 0;
  // One at a time: the next goes once this one is answered.
  if (ssSetBusy) return;
  const values = ssSetValues;
  ssSetValues = {};
  ssSetBusy = true;
  await sendCommand('screensaverSettings', { saver: ssSetSaver, values });
  ssSetBusy = false;
  if (Object.keys(ssSetValues).length) { if (!ssSetTimer) ssSettingsSend(); return; }
  // Drawn again even where nothing changed: a refused value goes back.
  ssSetKey_ = '';
  loadScreensavers();
}

// Changes not sent yet, before something else is picked for the saver.
async function ssSettingsFlush() {
  if (!ssSetTimer) return;
  clearTimeout(ssSetTimer);
  await ssSettingsSend();
}

async function ssSettingsReset() {
  clearTimeout(ssSetTimer);
  ssSetTimer = 0;
  ssSetValues = {};
  q('ss-set-reset').disabled = true;
  await sendCommand('screensaverSettings', { saver: ssSetSaver, values: null });
  ssSetKey_ = '';
  loadScreensavers();
}

function initSsSettings() {
  const box = q('ss-set-groups');
  box.addEventListener('input', e => {
    if (e.target.type === 'range') q(e.target.id + '-num').textContent = e.target.value + e.target.dataset.unit;
  });
  box.addEventListener('change', e => {
    const el = e.target, id = el.dataset.ssSet;
    if (!id) return;
    ssSettingChanged(id, el.type === 'range' ? Number(el.value) : el.type === 'color' ? el.value.slice(1).toLowerCase() : el.value);
  });
  box.addEventListener('click', e => {
    const btn = e.target.closest('button[data-ss-set]');
    if (!btn) return;
    const on = !btn.dataset.on;
    updateToggle(btn, { cls: on ? 'good' : 'idle', label: on ? t('common.on', 'On') : t('common.off', 'Off'), on });
    ssSettingChanged(btn.dataset.ssSet, on);
  });
}

initSsSettings();
