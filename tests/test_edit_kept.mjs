// A saved text that is being edited is saved, not lost, when a button of the extension is pressed. Run: node tests/test_edit_kept.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

const f = fakeLS({ settings: {} }); await f.flush(); f.advance(600);
const log = [], select = f.ann.selectArea; f.ann.selectArea = r => { log.push('open ' + r.id); select(r); };
let box;
function edit() {                                        // LS HtxTextBox: saves when it is left; any click closes it, without saving
  box = f.d.createElement('textarea'); box.dataset.testid = 'htx-textbox-input'; f.d.body.append(box);
  const own = box; own.addEventListener('blur', () => log.push('saved'));
  f.w.addEventListener('click', e => { if (e.target !== own && own.isConnected) { log.push('closed'); own.replaceWith(); } }, { capture: true });
  own.focus(); log.length = 0;
}
const down = target => { const e = new f.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }); target.dispatchEvent(e); return e; };

edit();
const row = f.d.querySelector('.so-segs-row');
assert.equal(down(row).defaultPrevented, true, 'the button itself takes no focus');
assert.deepEqual(log, [], 'nothing changes before the click, so the list is not rebuilt under the mouse');
row.click();
assert.deepEqual(log, ['saved', 'closed', 'open a']);

edit(); const bar = f.d.querySelector('.so-bar button:enabled'); down(bar); bar.click();
assert.deepEqual(log.slice(0, 2), ['saved', 'closed'], 'a toolbar button too');

edit(); box.click();
assert.equal(f.d.activeElement, box, 'a click in the box itself keeps it open');
assert.deepEqual(log, []);
assert.deepEqual(f.errors, []); f.dom.window.close();
console.log('ok - an edited text is saved before a button closes its box');
