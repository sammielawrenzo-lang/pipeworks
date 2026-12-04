// Connector declarations describe capabilities, not authorization or connection state.
export const connectorRegistry = Object.freeze([
  {id:'calendar-file',name:'Calendar file',kind:'calendar',mode:'local',permission:'Read a file you choose',description:'Import dated events from an .ics export. Nothing is sent to a server.',format:'.ics'},
  {id:'tasks-file',name:'Task spreadsheet',kind:'tasks',mode:'local',permission:'Read a file you choose',description:'Import task titles and estimated minutes from a CSV export.',format:'.csv'},
  {id:'google-calendar',name:'Google Calendar',kind:'calendar',mode:'setup',permission:'Read calendar events',description:'Live account access requires hosted connector eligibility or a registered Google OAuth application.'},
  {id:'gmail',name:'Gmail',kind:'notify',mode:'setup',permission:'Send an email after review',description:'Sending requires separate consent and an authorized account. No inbox access is needed for this action.'},
  {id:'notion',name:'Notion',kind:'tasks',mode:'setup',permission:'Read pages you explicitly share',description:'A task database must be selected and its fields mapped. A ChatGPT connection alone does not authorize this Site.'},
]);
export const localServiceIds={calendar:'ical-import',tasks:'csv-import'};
export const importOptions={
  calendar:{id:'ical-import',name:'Imported calendar',mark:'IC',color:'blue',detail:'Read selected-day events from your local calendar file',integration:'Local file import. No Google or Outlook account is connected.'},
  tasks:{id:'csv-import',name:'Imported tasks',mark:'CSV',color:'green',detail:'Read tasks from your local CSV file',integration:'Local file import. No task-manager account is connected.'},
};
const maximum=1024*1024;
function checkText(text){if(typeof text!=='string'||!text.trim())throw new Error('The file is empty.');if(text.length>maximum)throw new Error('Choose a file smaller than 1 MB.');}
export function parseTasksCSV(text){
  checkText(text);text=text.replace(/^\uFEFF/,'');
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(quoted||!cell)quoted=!quoted;else throw new Error('Malformed CSV quotes.');}
    else if(c===','&&!quoted){row.push(cell);cell='';}
    else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  if(quoted)throw new Error('The CSV has an unclosed quote.');
  row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
  if(rows.length<2)throw new Error('Include a header and at least one task.');
  if(rows.length>1001)throw new Error('Import at most 1,000 tasks at a time.');
  const header=rows.shift().map(x=>x.trim().toLowerCase());
  const titleIndex=header.findIndex(x=>['title','name','task'].includes(x));
  const durationIndex=header.findIndex(x=>['minutes','duration','duration_minutes'].includes(x));
  if(titleIndex<0)throw new Error('Add a title, name, or task column. An optional minutes column sets duration.');
  const items=rows.map((r,index)=>{
    const title=r[titleIndex]?.trim();if(!title)throw new Error(`Row ${index+2} needs a task title.`);
    if(title.length>150)throw new Error(`Row ${index+2}: shorten the task title to 150 characters.`);
    const raw=durationIndex<0?'':r[durationIndex]?.trim();const duration=raw?Number(raw):30;
    if(!Number.isInteger(duration)||duration<1||duration>1440)throw new Error(`Row ${index+2}: minutes must be a whole number from 1 to 1,440.`);
    return {title,duration};
  });
  return {items,warnings:durationIndex<0?['No minutes column found. Each task defaults to 30 minutes.']:[]};
}
function partsAt(epoch,zone){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(epoch).map(x=>[x.type,x.value]));}
function epochAt(fields,zone){
  const [y,m,d,h=0,min=0,s=0]=fields;const target=Date.UTC(y,m-1,d,h,min,s);
  const normalized=new Date(target);if(normalized.getUTCFullYear()!==y||normalized.getUTCMonth()!==m-1||normalized.getUTCDate()!==d||h>23||min>59||s>59)throw new Error('The calendar contains an invalid date.');
  if(zone==='UTC')return target;
  let guess=target;
  for(let i=0;i<4;i++){const p=partsAt(guess,zone);const represented=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);const diff=target-represented;if(!diff)return guess;guess+=diff;}
  throw new Error('An event falls in an unsupported daylight-saving time transition.');
}
function calendarDate(property,defaultZone){
  if(!property)throw new Error('A calendar event is missing its start date.');
  const match=property.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if(!match)throw new Error('Use an iCalendar file with standard DTSTART and DTEND values.');
  const zone=match[7]?'UTC':property.params.TZID?.replace(/^"|"$/g,'')||defaultZone;
  try {new Intl.DateTimeFormat('en',{timeZone:zone});}catch{throw new Error(`Unsupported calendar timezone: ${zone}. Export events in UTC or an IANA timezone.`);}
  return {epoch:epochAt(match.slice(1,7).map(x=>Number(x||0)),zone),allDay:!match[4]};
}
export function parseCalendarICS(text,date,zone){
  checkText(text);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Choose a calendar day first.');
  if(!/BEGIN:VCALENDAR/i.test(text))throw new Error('This is not an iCalendar (.ics) file.');
  const fields=date.split('-').map(Number);const start=epochAt(fields,zone);
  const nextDate=new Date(Date.UTC(fields[0],fields[1]-1,fields[2]+1));
  const end=epochAt([nextDate.getUTCFullYear(),nextDate.getUTCMonth()+1,nextDate.getUTCDate()],zone);
  const unfolded=text.replace(/\r?\n[ \t]/g,'');const events=[...unfolded.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/gi)];
  if(events.length>5000)throw new Error('Import at most 5,000 dated events at a time.');
  const busy=[];let transparent=0;
  for(const event of events){
    const props={};for(const line of event[1].split(/\r?\n/)){const i=line.indexOf(':');if(i<0)continue;const [key,...params]=line.slice(0,i).split(';');props[key.toUpperCase()]={value:line.slice(i+1),params:Object.fromEntries(params.map(p=>{const j=p.indexOf('=');return[p.slice(0,j).toUpperCase(),p.slice(j+1)];}))};}
    if(props.STATUS?.value==='CANCELLED'||props.TRANSP?.value==='TRANSPARENT'){transparent++;continue;}
    if(['RRULE','RDATE','EXDATE','RECURRENCE-ID'].some(k=>props[k]))throw new Error('This file contains recurring events. This first connector supports individual dated events only; expand recurring events before importing. Nothing was imported.');
    const from=calendarDate(props.DTSTART,zone);let until;
    if(props.DTEND)until=calendarDate(props.DTEND,zone).epoch;
    else if(props.DURATION){const duration=props.DURATION.value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);if(!duration)throw new Error('Unsupported event duration. Export explicit end times.');until=from.epoch+(+duration[1]||0)*86400000+(+duration[2]||0)*3600000+(+duration[3]||0)*60000+(+duration[4]||0)*1000;}
    else if(from.allDay){const raw=props.DTSTART.value;const next=new Date(Date.UTC(+raw.slice(0,4),+raw.slice(4,6)-1,+raw.slice(6,8)+1));until=epochAt([next.getUTCFullYear(),next.getUTCMonth()+1,next.getUTCDate()],zone);}
    else throw new Error('A timed event has no end time. Add DTEND or DURATION before importing.');
    if(until<=from.epoch)throw new Error('An event ends before it starts.');
    if(from.epoch>=end||until<=start)continue;
    const wallMinutes=epoch=>{const p=partsAt(epoch,zone);return +p.hour*60+(+p.minute);};
    const blockStart=from.epoch<=start?0:wallMinutes(from.epoch);const blockEnd=until>=end?1440:wallMinutes(until);
    if(blockEnd<=blockStart)throw new Error('A daylight-saving transition makes this event ambiguous. Choose another day or timezone.');
    const title=(props.SUMMARY?.value||'Busy').replace(/\\[nN]/g,' ').replace(/\\([,;\\])/g,'$1').slice(0,150);
    busy.push({title,start:blockStart,end:blockEnd});
  }
  if(busy.length>500)throw new Error('Too many events on this day (maximum 500).');
  return {busy:busy.sort((a,b)=>a.start-b.start),warnings:[...(busy.length?[]:['No busy events on the selected day.']),...(transparent?[`${transparent} free/cancelled events ignored.`]:[])]};
}
export async function readConnectorFile(file,kind,options={}){
  if(!file)throw new Error('Choose a file.');if(file.size>maximum)throw new Error('Choose a file smaller than 1 MB.');
  const extension=kind==='calendar'?'.ics':'.csv';if(!file.name.toLowerCase().endsWith(extension))throw new Error(`Choose a ${extension} file.`);
  const text=await file.text();const data=kind==='calendar'?parseCalendarICS(text,options.date,options.zone):parseTasksCSV(text);
  return {...data,fileName:file.name,importedAt:new Date().toISOString(),date:options.date,zone:options.zone};
}
export function resolveConnectorInputs(graph,records,defaults){
  const input=structuredClone(defaults);input.sources={};
  for(const kind of ['calendar','tasks']){
    const matching=graph.nodes.some(n=>n.type===kind&&n.service===localServiceIds[kind]);if(!matching)continue;
    const record=records[kind];if(!record)throw new Error(`The ${kind} file is disconnected. Import it again on the Connections page.`);
    const key=kind==='calendar'?'busy':'items';input[key]=structuredClone(record[key]);input.sources[kind]={mode:'file',name:record.fileName,date:record.date,zone:record.zone};
  }
  return input;
}
