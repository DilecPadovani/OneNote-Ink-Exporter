import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runParallel, workerLimit} from '../src/parallel.ts';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

test('limits simultaneous work and starts the next job as soon as a slot frees', async () => {
  const started: number[] = [];
  const completed: number[] = [];
  const release = new Map<number, () => void>();
  let active = 0, peak = 0;
  const run = runParallel([0,1,2,3], 2, async id => {
    started.push(id);
    active++;
    peak = Math.max(peak, active);
    await new Promise<void>(resolve => release.set(id, resolve));
    active--;
    return id * 10;
  }, id => completed.push(id));
  assert.deepEqual(started, [0,1]);
  release.get(1)!();
  await tick();
  assert.deepEqual(started, [0,1,2]);
  release.get(2)!();
  await tick();
  assert.deepEqual(started, [0,1,2,3]);
  release.get(3)!();
  release.get(0)!();
  const results = await run;
  assert.equal(peak, 2);
  assert.equal(active, 0);
  assert.deepEqual(completed, [1,2,3,0]);
  assert.deepEqual(results, [0,10,20,30].map(value=>({status:'fulfilled',value})));
});

test('failed jobs do not interrupt the queue or prevent other completions', async () => {
  const seen: number[] = [];
  const results = await runParallel([1,2,3,4], 2, async id => {
    if(id===2) throw new Error('test failure');
    return id;
  }, id => seen.push(id));
  assert.equal(results[1].status,'rejected');
  assert.equal(results.filter(r=>r.status==='fulfilled').length,3);
  assert.deepEqual(seen.sort(),[1,2,3,4]);
});

test('one worker is sequential and empty queue is a no-op',async()=>{
  const trace: string[]=[];
  await runParallel([1,2,3],1,async id=>{trace.push(`start${id}`);await tick();trace.push(`end${id}`);return id;},()=>{});
  assert.deepEqual(trace,['start1','end1','start2','end2','start3','end3']);
  assert.deepEqual(await runParallel([],4,async()=>assert.fail('unexpected task'),()=>assert.fail('unexpected completion')),[]);
});

test('worker limit is conservative and never zero',()=>{
  assert.equal(workerLimit(64),8);
  assert.equal(workerLimit(2),2);
  assert.equal(workerLimit(0),1);
  assert.equal(workerLimit(NaN),1);
});
