import {connectorRegistry,readConnectorFile} from './connectors.mjs';
const connectorStorage='pipeworks-connections-v1';
export function getConnectionRecords(){try{return JSON.parse(localStorage.getItem(connectorStorage))||{};}catch{return {};}}
export function mountConnections(element,{onUse,onChange}){
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let records=getConnectionRecords();let message='';let error=false;
  const localDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  let day=records.calendar?.date||localDate();let zone=records.calendar?.zone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const persist=()=>{localStorage.setItem(connectorStorage,JSON.stringify(records));onChange();};
  const render=()=>{
    element.innerHTML=`<div class="notice"><strong>Connections are separate from recommendations</strong><p>File imports work now and stay in this browser. Google Calendar, Gmail, and Notion account connections are not activated. Importing does not grant ongoing account access.</p></div><p class="connector-message ${error?'error':''}" role="status">${escape(message)}</p><div class="connector-grid">${connectorRegistry.map(c=>{
      const record=records[c.kind];const count=record?.[c.kind==='calendar'?'busy':'items']?.length||0;
      if(c.mode==='setup')return `<article class="connector-card"><div class="connector-heading"><h2>${escape(c.name)}</h2><span class="connector-badge pending">Not connected</span></div><p>${escape(c.description)}</p><div class="permission"><b>Planned permission</b><span>${escape(c.permission)}</span></div><details><summary>What is needed to connect?</summary><p>Pipeworks cannot reuse ChatGPT's connection without Sites eligibility and visitor consent. That eligibility check is currently unavailable to this build.</p><p>${c.id==='notion'?'Alternative: register a Notion integration and share only your chosen task database.':'Alternative: register a Google OAuth application for Pipeworks and configure server-side credentials.'} We have not activated this alternative.</p><p>No tokens or passwords should be pasted into workflow prompts.</p></details></article>`;
      return `<article class="connector-card"><div class="connector-heading"><h2>${escape(c.name)}</h2><span class="connector-badge ${record?'ready':''}">${record?'File ready':'Not imported'}</span></div><p>${escape(c.description)}</p><div class="permission"><b>Permission</b><span>${escape(c.permission)}</span></div>${c.kind==='calendar'?`<label class="field">Planning day<input id="calendar-date" type="date" value="${day}"></label><label class="field">Timezone<input id="calendar-zone" value="${escape(zone)}" placeholder="America/Chicago"></label><p class="muted">Individual dated events only. Recurring rules must be expanded first. Reimport after changing the day or timezone.</p>`:'<p class="muted">CSV columns: <code>title,minutes</code>. Title aliases: name, task. Missing durations default to 30 minutes.</p>'}<label class="file-button">${record?'Replace file':'Choose '+c.format+' file'}<input type="file" data-import="${c.kind}" accept="${c.format}" aria-label="Import ${c.name.toLowerCase()}"></label>${record?`<div class="connection-preview"><strong>${escape(record.fileName)}</strong><p>${count} ${c.kind==='calendar'?'busy blocks':'tasks'} · imported ${escape(new Date(record.importedAt).toLocaleString())}</p>${record.date?`<p>${escape(record.date)} · ${escape(record.zone)}</p>`:''}<ul>${(record[c.kind==='calendar'?'busy':'items']||[]).slice(0,3).map(x=>`<li>${escape(x.title)}</li>`).join('')}</ul>${record.warnings.map(w=>`<p>${escape(w)}</p>`).join('')}</div><div class="page-actions"><button class="primary-btn" data-use="${c.kind}">Use in workflow</button><button class="secondary-btn" data-disconnect="${c.kind}">Remove local file</button></div>`:'<p class="muted">Nothing imported yet. Maximum file size: 1 MB.</p>'}</article>`;
    }).join('')}</div><details class="advanced"><summary>Connector developer contract</summary><p>Every connector declares an ID, supported action, data format and permission. Connection status is tracked separately. New executable plug-ins must be reviewed and added to the application code; importing arbitrary scripts is not supported.</p><button class="secondary-btn" id="download-connector-contract">Download connector catalog</button></details>`;
  };
  element.addEventListener('change',async event=>{
    if(event.target.id==='calendar-date'){day=event.target.value;return;}
    if(event.target.id==='calendar-zone'){zone=event.target.value.trim();return;}
    const kind=event.target.dataset.import;if(!kind)return;
    day=element.querySelector('#calendar-date')?.value||day;zone=element.querySelector('#calendar-zone')?.value.trim()||zone;
    const file=event.target.files[0];if(!file)return;
    event.target.disabled=true;
    try{const record=await readConnectorFile(file,kind,{date:day,zone});const previous=records;records={...records,[kind]:record};try{persist();}catch(e){records=previous;throw new Error('Browser storage is full. Remove an old import, then retry.');}message=`Imported ${record.fileName}. Choose “Use in workflow” to apply it.`;error=false;}
    catch(e){message=e.message;error=true;}render();
  });
  element.addEventListener('click',event=>{
    const use=event.target.closest('[data-use]')?.dataset.use;const disconnect=event.target.closest('[data-disconnect]')?.dataset.disconnect;
    if(use){onUse(use);return;}
    if(disconnect){const previous=records;records={...records};delete records[disconnect];try{persist();message='Local source removed. Existing app snapshots and downloaded copies are unchanged.';error=false;}catch{records=previous;message='Could not remove the saved source. Please try again.';error=true;}render();}
    if(event.target.id==='download-connector-contract'){
      const definition={schemaVersion:1,connectors:connectorRegistry,states:['not_imported','file_ready','setup_required','connected','reauth_required','error'],security:{arbitraryCode:false,browserSecrets:false,explicitWriteActionRequired:true}};
      const url=URL.createObjectURL(new Blob([JSON.stringify(definition,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='pipeworks-connectors.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
  });render();
  return ()=>{records=getConnectionRecords();render();};
}
