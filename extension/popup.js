// Settings popup: every field saves at once; Reset puts the defaults back.
const D = globalThis.CHO_DEFAULTS;
const ids = Object.keys(D);
async function load() {
  const v = {...D, ...(await chrome.storage.sync.get(null))};
  for (const k of ids) {
    const el = document.getElementById(k);
    if (el.type === 'checkbox') el.checked = !!v[k]; else el.value = v[k];
  }
}
for (const k of ids) {
  document.getElementById(k).addEventListener('change', e => {
    const el = e.target;
    const val = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    chrome.storage.sync.set({[k]: val});
  });
}
document.getElementById('reset').onclick = async () => { await chrome.storage.sync.clear(); load(); };
load();
