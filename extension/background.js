// Service worker: passes analysis requests from the pages to the engine host (an offscreen document, because a
// service worker cannot start the web workers the engines run in), and handles the on/off shortcut.
importScripts('settings.js');

let creating = null;
async function ensureHost() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({url: 'offscreen.html', reasons: ['WORKERS'],
      justification: 'Runs the chess engines (Stockfish, Pawn) in web workers'}).finally(() => { creating = null; });
  }
  await creating;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.to !== 'background') return false;
  (async () => {
    try {
      await ensureHost();
      sendResponse(await chrome.runtime.sendMessage({...msg, to: 'host'}));
    } catch (e) {
      sendResponse({error: String(e)});
    }
  })();
  return true;
});

chrome.commands.onCommand.addListener(async cmd => {
  if (cmd !== 'toggle') return;
  const {on = CHO_DEFAULTS.on} = await chrome.storage.sync.get('on');
  await chrome.storage.sync.set({on: !on});
});
