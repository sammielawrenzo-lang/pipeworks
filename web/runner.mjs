import {executeWorkflow,defaultInputs,timeLabel} from './runtime.mjs';
import {readConnectorFile} from './connectors.mjs';
const get=id=>document.getElementById(id);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const minutes=value=>{const [h,m]=value.split(':').map(Number);return h*60+m;};
let graph;let input;let lastResult;
const appId=new URL(location.href).searchParams.get('id');
try{graph=window.PIPEWORKS_APP||JSON.parse(localStorage.getItem('pipeworks-app-'+appId));if(!graph?.nodes?.length)throw new Error('Missing workflow');}catch{}
if(!graph){get('app-error').hidden=false;get('app-error').textContent='This app snapshot is not available in this browser. Return to Pipeworks → Your app and open a new preview.';document.querySelector('.app-layout').hidden=true;}
else{
  const storage='pipeworks-inputs-'+(window.PIPEWORKS_APP?.exportId||appId);
  try{input=JSON.parse(localStorage.getItem(storage));}catch{}
  if(!input||!Array.isArray(input.items)||!Array.isArray(input.busy))input=structuredClone(graph.initialInputs||defaultInputs);
  input.sources ||= {};
  const needsCalendar=graph.nodes.some(n=>n.service==='ical-import');const needsTasks=graph.nodes.some(n=>n.service==='csv-import');
  if(needsCalendar&&!input.sources.calendar)input.busy=[];
  if(needsTasks&&!input.sources.tasks)input.items=[];
  const isPlanner=graph.nodes.some(n=>n.type==='plan');
  const hasCalendar=graph.nodes.some(n=>n.type==='calendar');
  if(!isPlanner && !graph.nodes.some(n=>n.type==='tasks') && !input.edited)input.items=[{title:'Project update: prototype ready for review',duration:30},{title:'Reminder: team meeting tomorrow',duration:30},{title:'New idea: organize our study group',duration:30}];
  get('app-title').textContent=graph.title;document.title=graph.title+' · Pipeworks';get('app-brief').textContent=graph.builtBrief;
  if(graph.research?.product){
    const product=graph.research.product;
    const selected=graph.nodes.filter(n=>n.type!=='result').map(n=>({node:n,app:n.candidates?.find(c=>c.id===n.service)})).filter(x=>x.app);
    get('app-title').textContent=product.name;
    document.title=product.name+' · Pipeworks';
    const story=get('product-story');story.hidden=false;
    story.innerHTML=`<div class="product-intro"><span class="eyebrow">YOUR COMBINED PRODUCT</span><h2>${escape(product.primaryAction)}</h2><p>${escape(product.visualDirection)}</p><small>Designed for ${escape(product.audience)} · Local interactive preview</small></div><div class="product-features"><h3>Feature direction</h3><div class="feature-grid">${product.combinedFeatures.map(feature=>`<span>${escape(feature)}</span>`).join('')}</div><p class="muted">The working controls below cover the supported workflow. Other features are design direction.</p></div><details class="inspiration"><summary>How the selected apps shaped this design</summary><div class="inspiration-grid">${selected.map(({node,app})=>`<article><b>${escape(app.name)}</b><small>${escape(node.title)}</small><p>${escape(app.uiPattern||app.reason||'Selected service')}</p><p><strong>Adapt:</strong> ${escape(app.notableFeature||app.reason||'Workflow input')}</p><a href="${escape(/^https:\/\//.test(app.url||'')?app.url:'#')}" target="_blank" rel="noopener noreferrer">Official reference ↗</a></article>`).join('')}</div></details>`;
  }
  get('planner-settings').hidden=!hasCalendar&&!isPlanner;get('duration-label').hidden=!isPlanner;
  get('input-heading').textContent=isPlanner?'Tasks to make time for':'Items to process';
  get('day-start').value=timeLabel(input.start);get('day-end').value=timeLabel(input.end);
  const save=()=>{input.edited=true;try{localStorage.setItem(storage,JSON.stringify(input));}catch{get('save-note').textContent='Browser storage unavailable. Download your result before closing.';}lastResult=null;get('save-result').disabled=true;get('run-status').textContent='Inputs changed. Run again to update your result.';get('app-result').replaceChildren();get('run-warnings').replaceChildren();};
  if(needsCalendar||needsTasks){
    const importBox=document.createElement('section');importBox.className='import-box';
    importBox.innerHTML=`<h3>File connectors</h3><p class="muted">Files stay in this browser. Reimport to refresh a source.</p>${needsCalendar?'<label>Calendar day<input id="import-day" type="date" required></label><label>Calendar timezone<input id="import-zone"></label><label>Calendar file<input id="runner-calendar" type="file" accept=".ics"></label><p class="muted">Only individual dated events; recurring rules must be expanded first.</p>':''}${needsTasks?'<label>Tasks CSV<input id="runner-tasks" type="file" accept=".csv"></label>':''}<p id="import-status" role="status"></p>`;
    get('item-form').before(importBox);
    if(needsCalendar){const d=new Date();get('import-day').value=input.sources.calendar?.date||`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;get('import-zone').value=input.sources.calendar?.zone||Intl.DateTimeFormat().resolvedOptions().timeZone;}
    get('import-status').textContent=Object.values(input.sources).map(s=>'Imported: '+s.name).join(' · ')||'Import the required files before running.';
    for(const kind of ['calendar','tasks']){
      const control=get('runner-'+kind);if(!control)continue;
      control.onchange=async()=>{
        try{const record=await readConnectorFile(control.files[0],kind,{date:get('import-day')?.value,zone:get('import-zone')?.value});input[kind==='calendar'?'busy':'items']=record[kind==='calendar'?'busy':'items'];input.sources[kind]={mode:'file',name:record.fileName,date:record.date,zone:record.zone};save();render();get('import-status').textContent='Imported '+record.fileName+'. '+record.warnings.join(' ');}
        catch(error){get('import-status').textContent=error.message;}
      };
    }
  }
  const render=()=>{
    get('item-list').innerHTML=input.items.map((item,i)=>`<li><span>${escape(item.title)}${isPlanner?`<small>${item.duration} min</small>`:''}</span><button class="remove" data-item="${i}" aria-label="Remove ${escape(item.title)}">×</button></li>`).join('')||'<li class="muted">Add your first item above.</li>';
    get('busy-list').innerHTML=input.busy.map((item,i)=>`<li><span>${escape(item.title)}<small>${timeLabel(item.start)}–${timeLabel(item.end)}</small></span><button class="remove" data-busy="${i}" aria-label="Remove busy block ${escape(item.title)}">×</button></li>`).join('');
  };
  get('item-form').onsubmit=event=>{event.preventDefault();const f=new FormData(event.target);const title=f.get('title').trim();if(!title)return;input.items.push({title,duration:Number(f.get('duration'))||30});event.target.elements.title.value='';save();render();};
  get('busy-form').onsubmit=event=>{event.preventDefault();const f=new FormData(event.target);const start=minutes(f.get('start')),end=minutes(f.get('end'));if(end<=start){get('run-status').textContent='Busy block end must be later than its start.';return;}input.busy.push({title:f.get('title').trim(),start,end});save();render();};
  document.addEventListener('click',event=>{const item=event.target.closest('[data-item]'),busy=event.target.closest('[data-busy]');if(item)input.items.splice(Number(item.dataset.item),1);if(busy)input.busy.splice(Number(busy.dataset.busy),1);if(item||busy){save();render();}});
  for(const id of ['day-start','day-end'])get(id).onchange=()=>{input.start=minutes(get('day-start').value);input.end=minutes(get('day-end').value);save();};
  const flow=()=>{get('workflow-steps').innerHTML=graph.nodes.filter(n=>n.type!=='result').map(node=>{const c=node.candidates?.find(c=>c.id===node.service);const trace=lastResult?.trace[node.id];return `<article class="step"><strong>${escape(node.title)}</strong><span>${escape(node.appName||c?.name||node.service)}</span><p>${escape(trace?.message||node.purpose||'Ready for a local demo run.')}</p>${c?.integration?`<small>${escape(c.integration)}</small>`:''}${!trace&&lastResult?'<p>Not connected to the result; skipped.</p>':''}</article>`;}).join('');};
  get('run-app').onclick=()=>{
    try{
      if(needsCalendar&&!input.sources.calendar)throw new Error('Import a calendar file before running.');
      if(needsTasks&&!input.sources.tasks)throw new Error('Import a task CSV before running.');
      if(!Number.isFinite(input.start)||!Number.isFinite(input.end)||input.end<=input.start)throw new Error('Set a valid day start and a later end time.');
      lastResult=executeWorkflow(graph,input);get('run-status').textContent=lastResult.status;
      get('app-result').innerHTML=lastResult.lines.map(line=>`<li>${escape(line)}</li>`).join('')||'<li>No items reached the result. Check your inputs and connections.</li>';
      get('run-warnings').innerHTML=lastResult.warnings.map(line=>`<p>${escape(line)}</p>`).join('');get('save-result').disabled=false;flow();
    }catch(error){get('run-status').textContent=error.message;}
  };
  get('save-result').onclick=()=>{const text=graph.title+'\nLOCAL RUN — no external actions performed\n\n'+lastResult.lines.join('\n')+'\n'+lastResult.warnings.join('\n');const url=URL.createObjectURL(new Blob([text],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='workflow-result.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  if(window.PIPEWORKS_APP)get('back-studio').removeAttribute('href');
  render();flow();
}
