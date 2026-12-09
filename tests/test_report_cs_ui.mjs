import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { setImmediate } from 'node:timers/promises'; import { JSDOM } from 'jsdom';
import cache from '../src/report/cache.js'; import analyze from '../src/report/analyze.js';
async function page(old = false) {
 const dom = new JSDOM('<html><head></head><body></body></html>', { runScripts: 'outside-only', url: 'https://annotation.dlnlp.ai/cinnamon/cb-report/' }); const w=dom.window; w.stop=()=>{};
 const key=cache.cacheKey({ base:'https://annotation.dlnlp.ai/cinnamon',userId:9,projects:[2] });
 const languages = old ? {} : { code_switch_language:'English; French' };
 const record={ taskId:5,project:2,annotationId:7,userId:1,userName:'A',updatedAt:'2026-01-01',segments:[
  { id:'a',start:0,end:120,micro_dialect:'Fezzani Arabic (FA)',has_code_switch:'Yes',...languages },
  { id:'b',start:0,end:60,micro_dialect:'Cyrenaican Arabic (CA)',has_code_switch:'Yes',...languages },
  { id:'c',start:0,end:180,micro_dialect:'Cyrenaican Arabic (CA)',has_code_switch:'No',...languages },
  { id:'d',start:0,end:60,country:'MSA (Skip)' }, { id:'e',start:0,end:120,country:'Wrong dialect (Skip)' },
 ] };
 const data={'cinnamonBoost.report.team':[2],[key]:{savedAt:1,tasks:{5:{records:[record]}}}};
 w.CinnamonBoost={reportApi:{createApi:()=>({base:'https://annotation.dlnlp.ai/cinnamon',whoami:async()=>({id:9}),projects:async()=>[]})},reportAnalyze:analyze,reportCache:cache};
 w.chrome={storage:{local:{get:async k=>({[k]:data[k]})}}};w.eval(readFileSync('src/report/report.js','utf8'));await setImmediate();await setImmediate(); return dom;
}
let dom=await page();let d=dom.window.document;
assert.equal(d.querySelectorAll('#cs-track').length, 1); assert.equal(d.querySelectorAll('#cs-track .cs-part').length, 2);
assert.match(d.getElementById('cs-total').textContent, /3 min.*50%/); assert.match(d.getElementById('cs-legend').textContent, /FA 2 min/); assert.match(d.getElementById('cs-legend').textContent, /CA 1 min/);
assert.match(d.querySelector('#cs-track .cs-part').title, /English/); assert.equal(d.querySelectorAll('.cs-card').length, 0);
assert.match(d.querySelector('#cs-track .cs-part').style.width, /^33\.333/); assert.equal(d.querySelector('#dialects .drow b').title, 'Cyrenaican Arabic (CA)');
assert.equal(d.querySelector('#dialects .dialect-dot').style.backgroundColor, d.querySelector('#cs-track .cs-part').style.backgroundColor);
assert.equal(d.querySelectorAll('#skipped-track').length, 1); assert.equal(d.querySelectorAll('#skipped-track .skip-part').length, 2); assert.match(d.getElementById('skipped-total').textContent, /3 min/); assert.match(d.getElementById('skipped-legend').textContent, /MSA/); assert.match(d.getElementById('skipped-legend').textContent, /Wrong dialect/); dom.window.close();
dom=await page(true);d=dom.window.document;assert.doesNotMatch(d.getElementById('cs-legend').textContent,/Language not read yet/);assert.equal(d.getElementById('cs-old-cache'),null);dom.window.close();console.log('report code-switch UI tests passed');
