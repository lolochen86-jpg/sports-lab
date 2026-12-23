import test from 'node:test';
import assert from 'node:assert/strict';
import {createSnapshotRefresh,selectGameDate} from '../public/snapshot-refresh.js';
test('the default follows Taipei today and retains a manually selected date',()=>{
 const dates=['2026-11-29','2026-11-28','2026-11-27'];
 assert.equal(selectGameDate(dates,'2026-11-28'),'2026-11-28');
 assert.equal(selectGameDate(dates,'2026-11-29'),'2026-11-29');
 assert.equal(selectGameDate(dates,'2026-11-29','2026-11-27'),'2026-11-27');
 assert.equal(selectGameDate(['2026-11-29','2026-11-27'],'2026-11-28'),'2026-11-27');
});
const snap=(n)=>({schemaVersion:1,runId:String(n),generatedAt:`2026-11-03T${n}:00:00Z`,targetDates:['2026-11-03']});
test('refresh applies only new snapshots and preserves usable data on failure or rollback',async()=>{
 let next=snap(10),applied=[],errors=[],checks=0;
 const refresh=createSnapshotRefresh({fetchSnapshot:async()=>{if(next instanceof Error)throw next;return next;},apply:n=>applied.push(n),status:()=>checks++,failed:(e,previous)=>errors.push(previous)});
 await refresh();await refresh();assert.equal(applied.length,1);assert.equal(checks,2);
 next=new Error('offline');await refresh();assert.equal(errors[0].runId,'10');
 next=snap(11);await refresh();assert.equal(applied.length,2);
 next=snap(10);await refresh();assert.equal(applied.length,2);assert.equal(errors[1].runId,'11');
 next={};await refresh();assert.equal(applied.length,2);
});
test('overlapping timer and visibility updates share one request',async()=>{
 let resolve,count=0;const refresh=createSnapshotRefresh({fetchSnapshot:()=>{count++;return new Promise(r=>resolve=r);},apply:()=>{},status:()=>{},failed:()=>{}});
 const a=refresh(),b=refresh();assert.equal(a,b);assert.equal(count,1);resolve(snap(10));await a;
});
test('the optional schedule revision may update independently of the main snapshot',async()=>{
 let next={...snap(10),futureSchedule:{observedAt:'2026-11-03T10:00:00Z'}};
 const applied=[];
 const refresh=createSnapshotRefresh({fetchSnapshot:async()=>next,apply:row=>applied.push(row),status:()=>{},failed:()=>{},
  hasAdditionalChange:(a,b)=>a.futureSchedule.observedAt!==b.futureSchedule.observedAt});
 await refresh();
 next={...next,futureSchedule:{observedAt:'2026-11-03T10:10:00Z'}};
 await refresh();await refresh();
 assert.equal(applied.length,2);
 assert.equal(applied.at(-1).futureSchedule.observedAt,'2026-11-03T10:10:00Z');
});
