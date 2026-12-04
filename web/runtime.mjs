export const timeLabel = n => `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
export function scheduleTasks(tasks,busy,start=540,end=1020){
  const occupied=busy.map(x=>({...x}));const scheduled=[];const remaining=[];
  for(const task of tasks){
    const duration=Number(task.duration)||30;
    if(duration<=0||duration>1440){remaining.push(task);continue;}
    let cursor=start;
    for(const block of occupied.slice().sort((a,b)=>a.start-b.start)){
      if(block.end<=cursor)continue;
      if(cursor+duration<=block.start)break;
      cursor=Math.max(cursor,block.end);
    }
    if(cursor+duration<=end){const item={...task,kind:'block',start:cursor,end:cursor+duration};occupied.push(item);scheduled.push(item);}
    else remaining.push(task);
  }
  return {scheduled:scheduled.sort((a,b)=>a.start-b.start),remaining};
}
export const defaultInputs={items:[{title:'Finish project outline',duration:60},{title:'Review lecture notes',duration:45},{title:'Reply to project team',duration:30}],busy:[{title:'Class',start:600,end:660},{title:'Lunch',start:720,end:780}],start:540,end:1020};
export function executeWorkflow(graph,inputs=defaultInputs){
  const result=graph.nodes.find(n=>n.type==='result');if(!result)throw new Error('Add a result node.');
  const active=new Set();const visit=id=>{if(active.has(id))return;active.add(id);for(const e of graph.edges.filter(e=>e.to===id))visit(e.from);};visit(result.id);
  const ordered=[];const pending=graph.nodes.filter(n=>active.has(n.id));
  while(pending.length){const i=pending.findIndex(n=>graph.edges.filter(e=>e.to===n.id).every(e=>ordered.some(o=>o.id===e.from)));if(i<0)throw new Error('The workflow contains a loop. Remove a pipe and try again.');ordered.push(...pending.splice(i,1));}
  if(ordered.length<2)throw new Error('Connect at least one step to the result.');
  const data=new Map();const trace={};let warnings=[];
  const dedupe=items=>[...new Map(items.map(x=>[JSON.stringify(x),x])).values()];
  for(const node of ordered){
    const incoming=dedupe(graph.edges.filter(e=>e.to===node.id).flatMap(e=>data.get(e.from)||[]));
    let items=incoming;let message='';
    switch(node.type){
      case 'schedule': items=[];message='Schedule preview only; no background automation is enabled.';break;
      case 'calendar':items=inputs.busy.map(x=>({...x,kind:'event'}));message=`Loaded ${items.length} busy blocks${inputs.sources?.calendar?' from '+inputs.sources.calendar.name:' from editable demo inputs'}`;break;
      case 'tasks':items=inputs.items.map(x=>({...x,kind:'task'}));message=`Loaded ${items.length} tasks${inputs.sources?.tasks?' from '+inputs.sources.tasks.name:' from editable demo inputs'}`;break;
      case 'manual': case 'feeds': case 'inbox':items=inputs.items.map(x=>({...x,kind:'item'}));message=`Loaded ${items.length} local items`;break;
      case 'weather':items=[{title:'Sample forecast: 54°F, clear',kind:'item'}];message='Sample weather only';break;
      case 'plan':{
        const tasks=incoming.filter(x=>x.kind==='task');const busy=incoming.filter(x=>x.kind==='event');
        if(!tasks.length){items=[];warnings.push('Planner needs tasks from a connected input.');break;}
        const result=scheduleTasks(tasks,busy,inputs.start,inputs.end);items=result.scheduled;message=`Placed ${items.length} of ${tasks.length} tasks`;
        warnings.push(...result.remaining.map(x=>`No available time for: ${x.title}`));break;
      }
      case 'filter':items=incoming.filter(x=>x.title.toLowerCase().includes((node.setting||'').trim().toLowerCase()));message=`Kept ${items.length} of ${incoming.length} items`;break;
      case 'digest':items=incoming.slice(0,3);message=`Prepared a short digest of ${items.length} items`;break;
      case 'notify':message=`Message preview for ${node.setting||'your recipient'} · nothing sent`;break;
      case 'save':message='Save preview · no external data written';break;
      case 'writeCalendar':items=incoming.filter(x=>x.kind==='block');message='Calendar preview · no events created';break;
      case 'result':message='Local demo complete';break;
      default:throw new Error('Unsupported workflow step.');
    }
    data.set(node.id,items);
    trace[node.id]={title:node.title,service:node.appName||node.candidates?.find(c=>c.id===node.service)?.name||node.service,message,lines:items.map(x=>x.start!==undefined?`${timeLabel(x.start)}–${timeLabel(x.end)} · ${x.title}`:x.title),warning:false};
  }
  const lines=trace[result.id].lines;
  return {status:`${ordered.length-1} steps completed locally · ${Object.keys(inputs.sources||{}).length?'includes imported data':'demo inputs'} · no external writes`,lines,items:data.get(result.id),trace,warnings};
}
