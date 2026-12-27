// Editing a saved text in the compact layout. Run: node tests/test_text_boxes.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

const f = fakeLS(); await f.flush();
const form = f.d.querySelector('form'), root = f.d.querySelector('[data-so="root"]');
form.insertAdjacentHTML('beforeend', '<div style="border: 1px solid"><h3>Code-switching?</h3><div><textarea data-testid="htx-textbox-input"></textarea><button type="button" data-testid="htx-textbox-save"></button></div></div>');
f.advance(600); await f.flush(); f.advance(600);
const box = form.querySelector('[data-testid="htx-textbox-input"]');
assert.equal(box.closest('[data-so]').dataset.so, 'code');
const bottom = (el, value) => { el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: value, right: 400, bottom: value }); };

bottom(root, 500); bottom(box.parentElement, 540);
box.focus(); f.advance(50);
assert.equal(root.scrollTop, 48, 'Save is scrolled into view, with a little room');
bottom(box.parentElement, 480);
box.dispatchEvent(new f.w.Event('input', { bubbles: true })); f.advance(50);
assert.equal(root.scrollTop, 48, 'already visible: nothing moves');
f.d.querySelector('[data-so="trans"] textarea').focus(); bottom(box.parentElement, 900); f.advance(50);
assert.equal(root.scrollTop, 48, 'the transcription box does not scroll the page');
assert.deepEqual(f.errors, []);
f.dom.window.close();
console.log('text box tests passed');
