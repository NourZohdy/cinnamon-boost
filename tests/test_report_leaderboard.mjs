import assert from 'node:assert/strict'; import a from '../src/report/analyze.js';
for (const [n,key] of [[0,'unranked'],[1,'bronze'],[59,'bronze'],[60,'silver'],[119,'silver'],[120,'gold'],[149,'gold'],[150,'diamond'],[179,'diamond'],[180,'legendary'],[500,'legendary']]) assert.equal(a.tier(n).key,key);
assert.equal(a.tier(130).left,20);assert.deepEqual(a.tier(130).next,{name:'Diamond',min:150}); assert.equal(a.tier(180).next,null);
assert.equal(a.tierMessage('diamond','seed',20),a.tierMessage('diamond','seed',20));
assert.ok(new Set(Array.from({length:30},(_,i)=>a.tierMessage('diamond',String(i),20))).size>1);
assert.ok(Array.from({length:30},(_,i)=>a.tierMessage('diamond',String(i),20)).some(x=>x.includes('20 min')));assert.ok(!a.tierMessage('diamond','seed',20).includes('{left}'));
const now=new Date('2026-12-10T12:00:00Z');const record=(hours,id)=>({taskId:id,project:1,userId:7,userName:'A',createdAt:new Date(now-hours*3600000).toISOString(),segments:[{start:0,end:60}]});
const rows=[record(23,1),record(25,2),record(-1,3),record(24,4)];assert.equal(a.activity(rows,now).members[7].last24,1);
console.log('report leaderboard analysis tests passed');
