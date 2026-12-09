import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { setImmediate } from 'node:timers/promises'; import { JSDOM } from 'jsdom';
import cache from '../src/report/cache.js'; import analyze from '../src/report/analyze.js';
async function page(segment) {
 const dom = new JSDOM('<html><head></head><body></body></html>', { runScripts: 'outside-only', url: 'https://annotation.dlnlp.ai/cinnamon/cb-report/' }); const w=dom.window; w.stop=()=>{};
 const key=cache.cacheKey({ base:'https://annotation.dlnlp.ai/cinnamon',userId:9,projects:[2] });
 const record={ taskId:5,project:2,annotationId:7,userId:1,userName:'A',updatedAt:'2026-01-01',segments:[{ id:'a',start:0,end:60,micro_dialect:'Fezzani Arabic (FA)',has_code_switch:'Yes',...segment }] };
 const data={'cinnamonBoost.report.team':[2],[key]:{savedAt:1,tasks:{5:{records:[record]}}}};
 w.CinnamonBoost={reportApi:{createApi:()=>({base:'https://annotation.dlnlp.ai/cinnamon',whoami:async()=>({id:9}),projects:async()=>[]})},reportAnalyze:analyze,reportCache:cache};
 w.chrome={storage:{local:{get:async k=>({[k]:data[k]})}}};w.eval(readFileSync('src/report/report.js','utf8'));await setImmediate();await setImmediate(); return dom;
}
let dom=await page({code_switch_language:'English; French'});let d=dom.window.document;
assert.match(d.getElementById('cs-legend').textContent,/English/); assert.match(d.getElementById('cs-legend').textContent,/French/); assert.equal(d.querySelectorAll('#cs-rows .cs-row').length,1); assert.equal(d.getElementById('cs-old-cache').hidden,true); dom.window.close();
dom=await page({});d=dom.window.document;assert.match(d.getElementById('cs-legend').textContent,/Language not read yet/); assert.equal(d.getElementById('cs-old-cache').hidden,false);dom.window.close();console.log('report code-switch UI tests passed');
