import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleTasks,executeWorkflow,defaultInputs} from '../web/runtime.mjs';
import {validatePlan} from '../server/worker.mjs';
import {exportProject} from '../web/export.mjs';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const nodes=[{id:'c',type:'calendar'},{id:'t',type:'tasks'},{id:'p',type:'plan'},{id:'n',type:'notify'},{id:'r',type:'result'}].map(n=>({...n,title:n.type,service:'demo',setting:''}));
const graph={title:'Test planner',brief:'Plan homework',builtBrief:'Plan homework',nodes,edges:[{from:'c',to:'p'},{from:'t',to:'p'},{from:'p',to:'n'},{from:'n',to:'r'}]};
test('planner respects busy blocks, working hours and overflow',()=>{
  const r=scheduleTasks([{title:'A',duration:60},{title:'B',duration:120},{title:'C',duration:600}],[{start:570,end:630}],540,1020);
  assert.deepEqual(r.scheduled.map(x=>[x.start,x.end]),[[630,690],[690,810]]);assert.equal(r.remaining[0].title,'C');
});
test('graph propagates connected tasks and calendar; disconnected steps are skipped',()=>{
  const r=executeWorkflow({...graph,nodes:[...nodes,{id:'unused',type:'tasks'}]},defaultInputs);
  assert.equal(r.lines.length,3);assert.equal(r.trace.unused,undefined);assert.match(r.trace.n.message,/nothing sent/);
  for(const item of r.items)for(const busy of defaultInputs.busy)assert.ok(item.end<=busy.start||item.start>=busy.end);
});
test('loops fail clearly',()=>assert.throws(()=>executeWorkflow({...graph,edges:[...graph.edges,{from:'n',to:'p'}]}),/loop/));
test('empty graph fails clearly',()=>assert.throws(()=>executeWorkflow({...graph,edges:[]}),/Connect/));
test('filter uses editable setting',()=>{
  const g={nodes:[{id:'i',type:'manual'},{id:'f',type:'filter',setting:'project'},{id:'r',type:'result'}],edges:[{from:'i',to:'f'},{from:'f',to:'r'}]};
  assert.deepEqual(executeWorkflow(g).lines,['Finish project outline','Reply to project team']);
});
test('invalid AI plan without planner inputs is rejected',()=>{
  const candidate={name:'A',reason:'reason',url:'https://example.com',integration:'demo',uiPattern:'List',notableFeature:'Capture'};
  const product={name:'Plan',audience:'Students',visualDirection:'Calm',primaryAction:'Build a day',combinedFeatures:['Capture','Plan']};
  assert.throws(()=>validatePlan({title:'bad',product,steps:[{type:'inbox',title:'Input',setting:'',candidates:[candidate,candidate,candidate]},{type:'plan',title:'Plan',setting:'',candidates:[candidate,candidate,candidate]}]}),/separate calendar/);
});
test('portable export has valid inline JS and safely embeds user text',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async name=>new Response(await fs.readFile(new URL('../web/'+name,import.meta.url),'utf8'));
  try{
    const project=await exportProject({...graph,builtBrief:'</script><script>alert(1)</script>',initialInputs:{items:[{title:'PRIVATE_IMPORTED_TASK'}]},resultData:{lines:['PRIVATE_RESULT']}});
    const html=project.files['index.html'];const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(script);
    assert.equal((html.match(/<script>/g)||[]).length,1);assert.ok(!html.includes('src="runner.mjs"'));assert.ok(!html.includes('OPENAI_API_KEY'));
    assert.ok(!html.includes('PRIVATE_IMPORTED_TASK'));assert.ok(!html.includes('PRIVATE_RESULT'));
    await fs.writeFile('/tmp/pipeworks-export-test.html',html);
  }finally{globalThis.fetch=original;}
});
