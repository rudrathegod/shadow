// Self-check for the pure logic that can fail silently: `node test.js`.
// Only covers modules that don't need an Electron app object.
const assert = require('assert');
const { extractCode, stripFences, runSandboxed } = require('./src/verify');
const { pcmToWav, rms16 } = require('./src/wav');

// --- extractCode -----------------------------------------------------------
assert.strictEqual(extractCode('no fences here'), null);
assert.deepStrictEqual(extractCode('```python\nx = 1\n```'), { lang: 'python', code: 'x = 1\n' });
assert.strictEqual(extractCode('```\nplain\n```').lang, '', 'unlabelled fence has no lang');
assert.strictEqual(stripFences('```js\na\n```'), 'a\n');
assert.strictEqual(stripFences('  bare text  '), 'bare text');

// --- the self-repair splice (main.js verifyAndRepair) ----------------------
// Replacing via /```[\s\S]*?```/ hit the first backtick run, not the block that
// was actually tested, and a string replacement ate $&/$'/$` in the new code —
// both silently showed code that differed from what passed the test.
{
  const answer = 'Use ```str.replace``` carefully.\n\n```javascript\nconst a = 1;\n```\n\nO(n).';
  const extracted = extractCode(answer);
  const fixedCode = 'const fix = s => s.replace(/x/g, "[$&]");';
  const out = answer.replace(extracted.code, () => fixedCode);
  assert.ok(out.includes('Use ```str.replace``` carefully.'), 'prose before the block survives');
  assert.ok(out.includes(fixedCode), '$& is inserted literally, not expanded');
  assert.ok(!out.includes('const a = 1;'), 'the tested block is the one replaced');
}

// An empty fenced block still reports a lang, so verifyAndRepair must reject it
// on code as well — an empty needle would splice the fix in front of the prose.
{
  const empty = extractCode('```js\n```');
  assert.strictEqual(empty.lang, 'js');
  assert.strictEqual(empty.code, '');
  assert.strictEqual('a\n\n```js\n```'.replace(empty.code, () => 'X').slice(0, 1), 'X',
    'documents why the !code.trim() guard exists');
}

// --- store: retired model migration ----------------------------------------
// A saved value beats DEFAULTS in the merge, so bumping DEFAULTS alone never
// reached anyone who had opened Settings before. These must be rewritten.
{
  const { _deepMerge, _dropRetiredModels, _DEFAULTS } = require('./src/store');
  const stale = { models: { gemini: { fast: 'gemini-2.5-flash', smart: 'gemini-1.5-pro' } } };
  const merged = _dropRetiredModels(_deepMerge(_DEFAULTS, stale));
  assert.strictEqual(merged.models.gemini.fast, 'gemini-flash-latest');
  assert.strictEqual(merged.models.gemini.smart, 'gemini-pro-latest');
  // The whole Claude 3.x family is retired, including dated suffixes.
  for (const id of ['claude-3-5-haiku-20241022', 'claude-3-5-sonnet-latest', 'claude-3-7-sonnet-20250219', 'claude-3-opus-20240229']) {
    const m = _dropRetiredModels(_deepMerge(_DEFAULTS, { models: { anthropic: { smart: id } } }));
    assert.strictEqual(m.models.anthropic.smart, 'claude-sonnet-5', id + ' should be replaced');
  }
  // Current ids must not be caught by the claude-3 prefix test.
  for (const id of ['claude-opus-5', 'claude-sonnet-5', 'claude-haiku-4-5-20251001']) {
    const m = _dropRetiredModels(_deepMerge(_DEFAULTS, { models: { anthropic: { smart: id } } }));
    assert.strictEqual(m.models.anthropic.smart, id, id + ' must survive');
  }
  // A model the user deliberately chose must survive untouched.
  const custom = { models: { gemini: { fast: 'gemini-3-something' } } };
  assert.strictEqual(_dropRetiredModels(_deepMerge(_DEFAULTS, custom)).models.gemini.fast, 'gemini-3-something');
  // Prototype pollution via a JSON own-key must not reach Object.prototype.
  _deepMerge({}, JSON.parse('{"__proto__":{"polluted":true}}'));
  assert.strictEqual({}.polluted, undefined, 'deepMerge drops __proto__');
}

// --- store: retired shortcut-default migration ------------------------------
// Same problem as retired models: a saved shortcuts object beats DEFAULTS in
// the merge, so moving solve/addShot's defaults alone never reaches an
// existing install — the old key stays live until this rewrites it.
{
  const { _deepMerge, _dropRetiredShortcuts, _DEFAULTS, _DEFAULT_SHORTCUTS } = require('./src/store');
  const stale = { shortcuts: { solve: 'CommandOrControl+H', addShot: 'CommandOrControl+Shift+H' } };
  const merged = _dropRetiredShortcuts(_deepMerge(_DEFAULTS, stale));
  assert.strictEqual(merged.shortcuts.solve, _DEFAULT_SHORTCUTS.solve, 'stale solve default is rewritten');
  assert.strictEqual(merged.shortcuts.addShot, _DEFAULT_SHORTCUTS.addShot, 'stale addShot default is rewritten');
  // A shortcut the user deliberately rebound must survive untouched, even if
  // it happens to collide with the id of a retired default.
  const custom = { shortcuts: { solve: 'CommandOrControl+Alt+9' } };
  assert.strictEqual(_dropRetiredShortcuts(_deepMerge(_DEFAULTS, custom)).shortcuts.solve, 'CommandOrControl+Alt+9');
}

// --- STT provider selection ------------------------------------------------
// Transcription picks its provider independently of solving/chat, because
// Anthropic has no speech API. 'auto' keeps the historic Whisper-then-Gemini
// fallback; an explicit choice must NOT quietly fall back to the other one.
{
  const { createSTT } = require('./src/stt');
  const make = (apiKeys, sttProvider) =>
    createSTT({ apiKeys, sttProvider, models: { gemini: { fast: 'gemini-flash-latest' } } });
  const both = { openai: 'o', gemini: 'g' };

  assert.deepStrictEqual(make(both, 'auto').providers, ['openai', 'gemini'], 'auto prefers Whisper');
  assert.deepStrictEqual(make({ gemini: 'g' }, 'auto').providers, ['gemini'], 'auto falls back');
  assert.deepStrictEqual(make(both, 'openai').providers, ['openai'], 'explicit openai only');
  assert.deepStrictEqual(make(both, 'gemini').providers, ['gemini'], 'explicit gemini only');
  // Existing installs have no sttProvider saved at all.
  assert.deepStrictEqual(make(both, undefined).providers, ['openai', 'gemini'], 'undefined behaves as auto');
  // Choosing a provider whose key is missing must report unavailable rather
  // than silently transcribing with the other one.
  assert.strictEqual(make({ gemini: 'g' }, 'openai').available, false);
  assert.strictEqual(make({ openai: 'o' }, 'gemini').available, false);
  assert.strictEqual(make({}, 'auto').available, false);
  assert.strictEqual(make({ gemini: 'g' }, 'openai').wanted, 'openai', 'caller can name the missing key');
}

// --- rate-limit detection --------------------------------------------------
// Shared by the chat retry loop and the STT cooldown, and the two paths hand it
// different error shapes: the Gemini SDK throws an Error whose message embeds
// the status, while stt.js builds a plain {status, code, message, provider}.
{
  const { isRateLimited } = require('./src/llm');
  const geminiSdkError = new Error(
    'got status: 429 Too Many Requests. {"error":{"message":"exception parsing response","code":429,"status":"Too Many Requests"}}');
  assert.ok(isRateLimited(geminiSdkError), 'message-embedded 429');
  assert.ok(isRateLimited({ status: 429, message: 'x' }), 'stt error shape');
  assert.ok(isRateLimited({ error: { code: 429 }, message: 'x' }), 'nested code');
  assert.ok(isRateLimited({ message: 'Rate limit exceeded' }), 'wording only');
  assert.ok(!isRateLimited({ status: 500, message: 'server error' }), '500 is not a rate limit');
  assert.ok(!isRateLimited({ status: 403, message: 'forbidden' }), '403 must stay a hard failure');
  assert.ok(!isRateLimited(null) && !isRateLimited(undefined), 'null-safe');
}

// --- wav -------------------------------------------------------------------
{
  const pcm = Buffer.alloc(8); // 4 samples of silence
  const wav = pcmToWav(pcm, 16000, 1);
  assert.strictEqual(wav.length, 44 + pcm.length);
  assert.strictEqual(wav.toString('ascii', 0, 4), 'RIFF');
  assert.strictEqual(wav.toString('ascii', 8, 12), 'WAVE');
  assert.strictEqual(wav.readUInt32LE(4), 36 + pcm.length, 'RIFF chunk size');
  assert.strictEqual(wav.readUInt32LE(24), 16000, 'sample rate');
  assert.strictEqual(wav.readUInt32LE(40), pcm.length, 'data chunk size');

  assert.strictEqual(rms16(Buffer.alloc(0)), 0);
  assert.strictEqual(rms16(pcm), 0, 'silence is below any gate');
  const loud = Buffer.alloc(8);
  for (let i = 0; i < 8; i += 2) loud.writeInt16LE(1000, i);
  assert.strictEqual(rms16(loud), 1000);
  assert.strictEqual(rms16(Buffer.from([0, 0, 10])), 0, 'odd-length buffer does not throw');
}

// --- stripDataUrl ----------------------------------------------------------
{
  const { stripDataUrl } = require('./src/llm');
  assert.strictEqual(stripDataUrl(''), null);
  assert.strictEqual(stripDataUrl('not-a-data-url'), null);
  assert.deepStrictEqual(stripDataUrl('data:image/png;base64,iVBORw0KGgo='), { mime: 'image/png', b64: 'iVBORw0KGgo=' });
}

// --- renderer tests (driven in jsdom) --------------------------------------
// Boots the real renderer against the real index.html, with the preload API
// stubbed. `state` exposes what the renderer sent back out.
function bootRenderer() {
  const fs = require('fs');
  const path = require('path');
  const { JSDOM } = require('jsdom');
  const ROOT = __dirname;
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'renderer/index.html'), 'utf8'),
    { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const defaults = require('./src/store').defaultShortcuts();
  const actions = Object.keys(defaults).map((id) => ({ id, label: id }));
  const state = { saved: null, captured: [], handlers: {}, defaults, actions, ignoreCalls: [], transcript: '' };
  const noop = () => {};
  window.shadow = {
    platform: 'darwin',
    getVersion: async () => '0', settingsGet: async () => ({
      provider: 'anthropic', smart: true, windowPosition: 'top-center',
      apiKeys: {}, models: { anthropic: {} }, shortcuts: { ...defaults }, onboarded: true
    }),
    settingsSet: async (patch) => { state.settingsSaved = patch; return {}; }, captureState: async () => ({ active: false }),
    // `effective` differs from `shortcuts` exactly as it does after one solve:
    // the rotation is live but never saved.
    shortcutsGet: async () => ({ actions, shortcuts: { ...defaults }, effective: { ...defaults, solve: 'CommandOrControl+J' }, defaults: { ...defaults } }),
    shortcutsSet: async (n) => { state.saved = { ...n }; return { shortcuts: { ...n }, failed: [] }; },
    shortcutsCapture: async (on) => { state.captured.push(on); return true; },
    windowSetPosition: async () => ({}), checkUpdate: async () => ({}), installUpdate: async () => ({}),
    setIgnoreMouse: (v) => state.ignoreCalls.push(v), log: noop, ask: noop, captureToggle: async () => {},
    cancelAsk: async () => true, transcriptGet: async () => state.transcript,
    quitApp: noop, openPane: noop, micPcm: noop, systemPcm: noop, panic: noop,
    on: (ch, cb) => { state.handlers[ch] = cb; }
  };
  window.eval(fs.readFileSync(path.join(ROOT, 'renderer/icons.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'renderer/renderer.js'), 'utf8'));
  return { window, state, tick: () => new Promise((r) => setTimeout(r, 30)) };
}

// The guide is where the rotating solve key is published, so it has to show the
// live binding — not the saved one, and not a hardcoded ⌘H.
async function testHomeScreenKeys() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const $ = (sel) => window.document.querySelector(sel);
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  click($('#logo-btn'));
  while ($('#ob-next').textContent !== 'Done') click($('#ob-next'));
  const body = $('#ob-body').innerHTML;
  assert.ok(/⌘J/.test(body), 'guide shows the live solve key, not the saved one: ' + body);
  assert.ok(!/⌘G<\/span>/.test(body), 'stale ⌘G is gone');
  assert.ok(/⌘\./.test(body), 'the batch key is unchanged and still listed');

  // A rotation pushed from main updates the open guide in place.
  state.handlers['shortcuts:changed']({ effective: { solve: 'CommandOrControl+Alt+G' } });
  assert.ok(/⌘⌥G/.test($('#ob-body').innerHTML), 'guide follows the rotation while open');
}

// --- answer controls -------------------------------------------------------
// Regenerate has to replay the mode main actually ran, which for a shortcut-
// driven run the renderer never saw; and an error message must not become the
// thing Copy hands you.
async function testAnswerControls() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const $ = (s) => window.document.querySelector(s);
  const status = () => $('#toolbar-status-text').textContent;

  // A shortcut-driven leetcode run: preset images can't be replayed.
  state.handlers['llm:start']({ userBubble: null, small: false, mode: 'leetcode', text: '', replayable: false });
  assert.strictEqual(status(), 'Working', 'toolbar reports Working while streaming');
  // Asserted as the class, not the `hidden` attribute or a computed style: the
  // attribute's UA rule loses to `.answer-tools button { display: grid }`, and
  // jsdom's getComputedStyle ignores cascade origin so it would pass either way.
  const regenHidden = () => $('#regenerate-answer').classList.contains('hidden');
  assert.ok(regenHidden(), 'regenerate hidden when the run cannot be replayed');

  state.handlers['llm:token']({ text: 'answer body' });
  state.handlers['llm:done']({});
  assert.strictEqual(status(), 'Ready', 'toolbar returns to Ready when idle');
  $('#copy-answer').click();
  await tick();
  assert.ok($('#answer-tool-status').textContent, 'copy acts on a real answer');

  // An error leaves nothing worth copying.
  state.handlers['llm:start']({ userBubble: null, small: false, mode: 'assist', text: 'hi', replayable: true });
  assert.ok(!regenHidden(), 'regenerate offered for a replayable run');
  state.handlers['llm:error']({ message: 'Error: boom' });
  $('#answer-tool-status').textContent = '';
  $('#copy-answer').click();
  await tick();
  assert.strictEqual($('#answer-tool-status').textContent, 'Nothing to copy',
    'copy refuses an error bubble, and says so');
  assert.strictEqual(status(), 'Ready', 'toolbar recovers after an error');
}

// --- icon integrity --------------------------------------------------------
// A typo'd name renders an <svg> with no children, and a malformed arc (an `a`
// command with anything but 7 params) makes the browser silently drop the rest
// of the subpath — both are invisible until you look at the running app.
async function testIcons() {
  const { window, tick } = bootRenderer();
  await tick();
  const svgs = [...window.document.querySelectorAll('svg')];
  assert.ok(svgs.length > 8, 'renderer painted its icons: ' + svgs.length);
  for (const svg of svgs) {
    assert.ok(svg.children.length, 'empty svg — unknown icon name near: ' + svg.parentElement.id);
  }
  const src = require('fs').readFileSync(require('path').join(__dirname, 'renderer/icons.js'), 'utf8');
  // Numbers in path data may abut (".5.5" is two), so tokenize rather than split.
  const NUM = /-?(?:\d*\.\d+|\d+\.?)/g;
  for (const [, d] of src.matchAll(/\bd="([^"]*)"/g)) {
    for (const [, params] of d.matchAll(/[aA]([-\d.,\s]+)/g)) {
      const n = params.match(NUM).length;
      assert.strictEqual(n % 7, 0, `arc takes 7 params, got ${n}: a${params.trim()}`);
    }
  }
}

// --- answer rendering ------------------------------------------------------
// The math branch of `assist` returns numbered working, which used to be joined
// into one run-on paragraph because only bullets were handled.
async function testMarkdown() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const render = async (text) => {
    state.handlers['llm:start']({ userBubble: null, small: false });
    state.handlers['llm:token']({ text });
    state.handlers['llm:done']({});
    await tick();
    return window.document.querySelector('.ai-text').innerHTML;
  };

  const steps = await render('1. Let u = 3x^2 + 1.\n2. dy/du = 5u^4.\n3. du/dx = 6x.');
  assert.ok(/<ol>(<li>.*?<\/li>){3}<\/ol>/.test(steps), 'numbered steps become one <ol>: ' + steps);
  assert.ok(!/<p>1\./.test(steps), 'steps are not collapsed into a paragraph');

  // ")" is as common as "." for step markers.
  assert.ok(/<ol><li>first<\/li><li>second<\/li><\/ol>/.test(await render('1) first\n2) second')));

  // Bullets must still work, and switching list type must close the previous one.
  const bullets = await render('- alpha\n- beta');
  assert.ok(/<ul><li>alpha<\/li><li>beta<\/li><\/ul>/.test(bullets), bullets);
  const mixed = await render('- bullet\n1. step');
  assert.ok(/<ul><li>bullet<\/li><\/ul><ol><li>step<\/li><\/ol>/.test(mixed), 'ul closes before ol: ' + mixed);

  // Plain-text math must survive escaping untouched — no LaTeX renderer exists.
  const math = await render('Answer: ∫ x^2 dx = x^3/3 + C, lim(x->a) & d/dx');
  assert.ok(math.includes('∫ x^2 dx = x^3/3 + C'), 'unicode and carets pass through: ' + math);
  assert.ok(math.includes('lim(x-&gt;a) &amp; d/dx'), 'angle bracket and ampersand escaped: ' + math);

  // A fence still closes an open list and stays verbatim.
  const fenced = await render('1. run this\n```\nx < 1 && y\n```');
  assert.ok(/<\/ol><pre><code>x &lt; 1 &amp;&amp; y/.test(fenced), 'list closes before code: ' + fenced);
  window.close();
}

// Opening Settings via ⌘, must drop click-through, or the modal renders under
// a mouse that still passes clicks through to whatever's behind shadow.
async function testSettingsClickThrough() {
  const { window, state, tick } = bootRenderer();
  await tick();
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: ',', metaKey: true }));
  await tick();
  assert.strictEqual(state.ignoreCalls[state.ignoreCalls.length - 1], false,
    'opening settings re-enables mouse events on the panel');
  window.close();
}

// installUpdate can reject (offline mid-download, bad release asset) — the
// button must recover instead of staying stuck disabled on "Installing…".
async function testUpdateButtonRecoversFromFailure() {
  const { window, state, tick } = bootRenderer();
  await tick();
  window.shadow.checkUpdate = async () => ({ current: '1.0.0', latest: '1.1.0', zipUrl: 'https://example.test/x.zip' });
  window.shadow.installUpdate = async () => { throw new Error('network down'); };
  const btn = window.document.querySelector('#update-btn');
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  click(btn); await tick(); // "Checking..." -> finds an update
  click(btn); await tick(); // "Installing..." -> installUpdate rejects
  assert.strictEqual(btn.disabled, false, 'button re-enabled after a failed install');
  assert.match(btn.textContent, /try again/i, 'failure is surfaced, not silently stuck');
  window.close();
}

// Copy-code must offer only the fenced block, and stay hidden for answers that
// don't have one — a bare Copy already covers those, a second identical button
// would just be noise.
async function testCopyCode() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const $ = (s) => window.document.querySelector(s);

  state.handlers['llm:start']({ userBubble: null, small: false, mode: 'ask', text: 'hi', replayable: true });
  state.handlers['llm:token']({ text: 'Approach:\n\n```js\nconst x = 1;\n```\n\nO(1).' });
  state.handlers['llm:done']({});
  assert.ok(!$('#copy-code').classList.contains('hidden'), 'copy-code shown when the answer has a fenced block');
  $('#copy-code').click();
  await tick();
  assert.strictEqual($('#answer-tool-status').textContent, 'Copy unavailable',
    'clicked through to the clipboard call (jsdom has none) rather than being a no-op');

  state.handlers['llm:start']({ userBubble: null, small: false, mode: 'ask', text: 'hi', replayable: true });
  state.handlers['llm:token']({ text: 'Just prose, no code here.' });
  state.handlers['llm:done']({});
  assert.ok($('#copy-code').classList.contains('hidden'), 'copy-code hidden for a plain-text answer');
}

// A silently-disabled STT key used to only ever surface as an 11s toast — miss
// that window and "Listening" kept claiming to work. The toolbar state has to
// persist until the key issue is actually resolved.
async function testSttOffPersists() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const $ = (s) => window.document.querySelector(s);
  const statusText = () => $('#toolbar-status-text').textContent;

  state.handlers['capture:state']({ active: true });
  assert.strictEqual(statusText(), 'Listening');
  state.handlers['stt:state']({ off: true });
  assert.strictEqual(statusText(), 'Mic off', 'a disabled key outranks Listening, and does not auto-clear');
  await tick(); await tick();
  assert.strictEqual(statusText(), 'Mic off', 'still showing after time passes, unlike the transient toast');
  state.handlers['stt:state']({ off: false });
  assert.strictEqual(statusText(), 'Listening', 'clears once the key issue is resolved');
}

// The "recap when you stop listening" checkbox has to round-trip through the
// same settingsSet(...) save path as every other setting, or it would silently
// revert the moment Settings is reopened.
async function testRecapOnStopSetting() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const $ = (s) => window.document.querySelector(s);
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  click($('#more-btn'));
  await tick();
  assert.strictEqual($('#recap-on-stop').checked, false, 'defaults off');
  $('#recap-on-stop').checked = true;
  click($('#s-close'));
  await tick();
  assert.strictEqual(state.settingsSaved.recapOnStop, true, 'the toggle is included in the saved settings patch');
}

// Copying the transcript needs to tell the user something either way — silence
// on an empty transcript reads as a bug, not as "nothing to copy".
async function testTranscriptCopy() {
  const { window, state, tick } = bootRenderer();
  await tick();
  const $ = (s) => window.document.querySelector(s);
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  click($('#transcript-btn'));
  await tick();
  assert.strictEqual($('#shadow-status').textContent, 'Nothing captured yet.');

  state.transcript = 'You: hello\nThem: hi there';
  click($('#transcript-btn'));
  await tick();
  assert.strictEqual($('#shadow-status').textContent, 'Copy unavailable.',
    'reached the clipboard call with the fetched transcript (jsdom has no clipboard API)');
}

// The accelerator conversion is the kind of branchy mapping that breaks quietly:
// a wrong key name just produces a shortcut that never fires.
// solve and addShot each rotate to a random key per use. What actually
// matters: the pool has no duplicates, it never collides with a fixed
// default binding, and excluding the currently-bound keys is honored.
function testSolveRotation() {
  const store = require('./src/store');
  const pool = store.ROTATE_POOL;
  // globalShortcut steals the key system-wide, so the pool must never offer a
  // bare CommandOrControl+<letter> — that's where every OS/app convention
  // lives (Q quit, W close, S save, C/V copy-paste, Z undo, R reload, ...).
  // Every entry has to carry Alt.
  pool.forEach((a) => assert.ok(/^CommandOrControl\+Alt\+[A-Z]$/.test(a), 'pool entry is not Alt-modified: ' + a));
  ['Q', 'R', 'S', 'C', 'V', 'Z', 'W'].forEach((letter) => {
    assert.ok(!pool.includes('CommandOrControl+' + letter), 'bare Cmd+' + letter + ' must never be in the pool');
  });
  const fixed = Object.values(store._DEFAULT_SHORTCUTS);
  pool.forEach((a) => assert.ok(!fixed.includes(a), 'pool entry collides with a fixed shortcut: ' + a));
  assert.strictEqual(new Set(pool).size, pool.length, 'pool has no duplicates');

  for (let i = 0; i < 50; i++) {
    const next = store.randomAccel([store._DEFAULT_SHORTCUTS.solve]);
    assert.notStrictEqual(next, store._DEFAULT_SHORTCUTS.solve, 'rotation never lands on an excluded key');
    assert.ok(pool.includes(next), 'rotation always picks from the pool');
  }
  // Excluding the whole pool empties the candidates.
  assert.strictEqual(store.randomAccel(pool), undefined, 'fully-excluded pool yields nothing');
}

async function testKeybinds() {
  const { window, state, tick } = bootRenderer();
  const defaults = state.defaults, actions = state.actions;
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const press = (init) => window.document.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, ...init }));
  const keyBtn = (id) => window.document.querySelector(`.s-key-btn[data-id="${id}"]`);
  await tick();

  click(window.document.querySelector('#more-btn'));
  await tick();

  // The transcription selector defaults to Auto when nothing is saved.
  const sttOn = [...window.document.querySelectorAll('#stt-seg button')].filter((b) => b.classList.contains('on'));
  assert.strictEqual(sttOn.length, 1, 'exactly one transcription provider selected');
  assert.strictEqual(sttOn[0].dataset.stt, 'auto');
  click(window.document.querySelector('#stt-seg button[data-stt="gemini"]'));
  await tick();
  assert.strictEqual(window.document.querySelector('#stt-seg button[data-stt="gemini"]').classList.contains('on'), true);
  assert.strictEqual(window.document.querySelector('#stt-seg button[data-stt="auto"]').classList.contains('on'), false,
    'selecting one deselects the others');

  assert.strictEqual(window.document.querySelectorAll('#keys-list .s-key-row').length, actions.length,
    'one row per action');
  assert.strictEqual(keyBtn('solve').textContent, '⌘G', 'mac glyphs for the default binding');

  click(keyBtn('solve'));
  await tick();
  assert.strictEqual(state.captured[0], true, 'globals released while recording');
  press({ key: 'j', code: 'KeyJ', ctrlKey: true, shiftKey: true });
  await tick();
  assert.strictEqual(state.saved.solve, 'CommandOrControl+Shift+J');
  assert.strictEqual(keyBtn('solve').textContent, '⌘⇧J');

  // A bare key would swallow that character system-wide — must be refused.
  click(keyBtn('assist'));
  await tick();
  press({ key: 'a', code: 'KeyA' });
  await tick();
  assert.strictEqual(keyBtn('assist').textContent, 'Press keys…', 'still recording after a bare key');

  press({ key: 'Backspace', code: 'Backspace' });
  await tick();
  assert.strictEqual(state.saved.assist, '', 'Backspace unbinds');

  click(window.document.querySelector('#keys-reset'));
  await tick();
  assert.deepStrictEqual(state.saved, defaults, 'reset restores every default');
  window.close();
}

// --- runSandboxed ----------------------------------------------------------
(async () => {
  await testMarkdown();
  await testKeybinds();
  testSolveRotation();
  await testHomeScreenKeys();
  await testIcons();
  await testAnswerControls();
  await testSettingsClickThrough();
  await testUpdateButtonRecoversFromFailure();
  await testCopyCode();
  await testSttOffPersists();
  await testRecapOnStopSetting();
  await testTranscriptCopy();

  assert.deepStrictEqual(await runSandboxed('rust', 'fn main(){}'), { supported: false });

  const pass = await runSandboxed('javascript', 'if (1 + 1 !== 2) process.exit(1);');
  assert.ok(pass.supported && pass.ok, 'passing JS exits 0: ' + pass.error);

  const fail = await runSandboxed('javascript', 'throw new Error("boom");');
  assert.ok(fail.supported && !fail.ok && /boom/.test(fail.error), 'failure surfaces stderr');

  // The jsdom bootstrap is the whole reason DOM answers can be verified at all.
  const dom = await runSandboxed('javascript',
    'document.body.innerHTML = "<p>hi</p>";' +
    'if (document.querySelector("p").textContent !== "hi") process.exit(1);');
  assert.ok(dom.ok, 'jsdom bootstrap provides a real document: ' + dom.error);

  const loop = await runSandboxed('javascript', 'while (true) {}', 1000);
  assert.ok(!loop.ok && /timed out/.test(loop.error), 'infinite loop is killed');

  // --- watchdog scripts -------------------------------------------------------
  {
    const { execFileSync, spawnSync } = require('node:child_process');
    const os = require('node:os');
    const fs = require('node:fs');
    const path = require('node:path');

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-watchdog-test-'));
    const LABEL = 'com.shadow.overlay.watchdog';
    const plistPath = path.join(tmp, 'Library/LaunchAgents', `${LABEL}.plist`);

    const install = path.resolve(__dirname, 'scripts/install-watchdog.sh');
    const uninstall = path.resolve(__dirname, 'scripts/uninstall-watchdog.sh');

    // No app found → exits non-zero with helpful message
    const noApp = spawnSync('bash', [install], {
      env: { ...process.env, HOME: tmp, SHADOW_APP: path.join(tmp, 'nonexistent.app') },
      encoding: 'utf8'
    });
    assert.ok(noApp.status !== 0, 'install fails when shadow.app is absent');
    assert.ok(/not found|not runnable/i.test(noApp.stdout + noApp.stderr),
      'install prints a useful error');

    // Build a minimal fake shadow.app so the script can find the executable
    const fakeExe = path.join(tmp, 'shadow.app/Contents/MacOS/shadow');
    fs.mkdirSync(path.dirname(fakeExe), { recursive: true });
    fs.writeFileSync(fakeExe, '#!/bin/sh\necho shadow\n');
    fs.chmodSync(fakeExe, 0o755);

    // Dry-run: generate the plist without actually loading it via launchctl
    // We stub launchctl by prepending a fake one earlier in PATH.
    const fakeBin = path.join(tmp, 'bin');
    fs.mkdirSync(fakeBin);
    const fakeLaunchctl = path.join(fakeBin, 'launchctl');
    fs.writeFileSync(fakeLaunchctl, '#!/bin/sh\nexit 0\n');
    fs.chmodSync(fakeLaunchctl, 0o755);

    const ok = spawnSync('bash', [install], {
      env: {
        ...process.env,
        HOME: tmp,
        SHADOW_APP: path.join(tmp, 'shadow.app'),
        PATH: `${fakeBin}:${process.env.PATH}`
      },
      encoding: 'utf8'
    });
    assert.strictEqual(ok.status, 0, `install failed: ${ok.stdout}${ok.stderr}`);

    // Plist was written
    assert.ok(fs.existsSync(plistPath), 'install writes the plist');

    // Plist is valid XML and contains the right keys
    const plist = fs.readFileSync(plistPath, 'utf8');
    assert.ok(plist.includes(LABEL), 'plist contains label');
    assert.ok(plist.includes(fakeExe), 'plist contains executable path');
    assert.ok(plist.includes('<key>Crashed</key>'), 'plist uses Crashed keep-alive (not unconditional)');
    assert.ok(!plist.includes('<key>KeepAlive</key>\n  <true/>'), 'plist does not use unconditional KeepAlive');
    assert.ok(plist.includes('<key>RunAtLoad</key>'), 'plist has RunAtLoad');
    assert.ok(plist.includes('<false/>'), 'RunAtLoad is false');

    // Validate plist is well-formed XML
    const plutil = spawnSync('/usr/bin/plutil', ['-lint', plistPath], { encoding: 'utf8' });
    assert.strictEqual(plutil.status, 0, `plist is not valid: ${plutil.stdout}${plutil.stderr}`);

    // uninstall removes the plist
    const rm = spawnSync('bash', [uninstall], {
      env: { ...process.env, HOME: tmp, PATH: `${fakeBin}:${process.env.PATH}` },
      encoding: 'utf8'
    });
    assert.strictEqual(rm.status, 0, `uninstall failed: ${rm.stdout}${rm.stderr}`);
    assert.ok(!fs.existsSync(plistPath), 'uninstall removes the plist');

    // uninstall is idempotent
    const rm2 = spawnSync('bash', [uninstall], {
      env: { ...process.env, HOME: tmp, PATH: `${fakeBin}:${process.env.PATH}` },
      encoding: 'utf8'
    });
    assert.strictEqual(rm2.status, 0, 'uninstall is idempotent when plist is absent');
    assert.ok(/not installed/i.test(rm2.stdout), 'uninstall reports not installed');

    fs.rmSync(tmp, { recursive: true });
  }

  console.log('all tests passed');
})();
