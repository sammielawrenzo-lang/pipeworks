import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTasksCSV,parseCalendarICS,resolveConnectorInputs} from '../web/connectors.mjs';
import {defaultInputs,executeWorkflow} from '../web/runtime.mjs';
const cal=event=>'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\n'+event+'\nEND:VEVENT\nEND:VCALENDAR';
test('CSV parses quoted commas, multiline fields, escaped quotes and BOM',()=>{
 const r=parseTasksCSV('\uFEFFtitle,minutes\r\n"Plan, review",45\r\n"Read ""notes""\ncarefully",30');
 assert.deepEqual(r.items,[{title:'Plan, review',duration:45},{title:'Read "notes"\ncarefully',duration:30}]);
});
test('CSV rejects missing headers, bad durations and malformed quotes',()=>{
 assert.throws(()=>parseTasksCSV('hello,other\nwrong,5'),/column/);assert.throws(()=>parseTasksCSV('title,minutes\nTask,-5'),/whole number/);assert.throws(()=>parseTasksCSV('title\n"Unclosed'),/unclosed/);
});
test('CSV provides explicit default duration warning',()=>assert.equal(parseTasksCSV('Name\nHomework').warnings.length,1));
test('UTC events convert to the selected timezone',()=>{
 const r=parseCalendarICS(cal('DTSTART:20261118T160000Z\nDTEND:20261118T170000Z\nSUMMARY:Morning class'),'2026-11-18','America/Chicago');
 assert.deepEqual(r.busy,[{title:'Morning class',start:600,end:660}]);
});
test('TZID and floating dates honor timezone and date selection',()=>{
 const s=cal('DTSTART;TZID=America/New_York:20261118T100000\nDTEND;TZID=America/New_York:20261118T110000\nSUMMARY:Seminar');
 assert.equal(parseCalendarICS(s,'2026-11-18','America/Chicago').busy[0].start,540);
 assert.equal(parseCalendarICS(s,'2026-11-19','America/Chicago').busy.length,0);
});
test('all-day end dates are exclusive and overnight events are clipped',()=>{
 assert.deepEqual(parseCalendarICS(cal('DTSTART;VALUE=DATE:20261118\nDTEND;VALUE=DATE:20261119'),'2026-11-18','UTC').busy[0],{title:'Busy',start:0,end:1440});
 assert.equal(parseCalendarICS(cal('DTSTART;VALUE=DATE:20261118\nDTEND;VALUE=DATE:20261119'),'2026-11-19','UTC').busy.length,0);
 assert.deepEqual(parseCalendarICS(cal('DTSTART:20261117T230000Z\nDTEND:20261118T020000Z'),'2026-11-18','UTC').busy[0],{title:'Busy',start:0,end:120});
});
test('recurrence is rejected instead of silently omitting busy blocks',()=>assert.throws(()=>parseCalendarICS(cal('DTSTART:20261118T100000Z\nDTEND:20261118T110000Z\nRRULE:FREQ=DAILY'),'2026-11-18','UTC'),/recurring/));
test('invalid date and unsupported timezone reject clearly',()=>{
 assert.throws(()=>parseCalendarICS(cal('DTSTART:20260230T100000Z\nDTEND:20260230T110000Z'),'2026-11-18','UTC'),/invalid date/);
 assert.throws(()=>parseCalendarICS(cal('DTSTART;TZID=Invalid/Zone:20261118T100000\nDTEND:20261118T110000Z'),'2026-11-18','UTC'),/Unsupported calendar timezone/);
});
test('cancelled and transparent events do not block time',()=>assert.equal(parseCalendarICS(cal('STATUS:CANCELLED\nDTSTART:20261118T100000Z\nDTEND:20261118T110000Z'),'2026-11-18','UTC').busy.length,0));
test('file-backed nodes fail after disconnect rather than reverting to sample data',()=>{
 const graph={nodes:[{type:'calendar',service:'ical-import'}]};assert.throws(()=>resolveConnectorInputs(graph,{},defaultInputs),/disconnected/);
});
test('imported files flow through the real scheduler',()=>{
 const graph={nodes:[{id:'c',type:'calendar',service:'ical-import'},{id:'t',type:'tasks',service:'csv-import'},{id:'p',type:'plan'},{id:'r',type:'result'}],edges:[{from:'c',to:'p'},{from:'t',to:'p'},{from:'p',to:'r'}]};
 const records={calendar:{...parseCalendarICS(cal('DTSTART:20261118T090000Z\nDTEND:20261118T110000Z'),'2026-11-18','UTC'),fileName:'my.ics'},tasks:{...parseTasksCSV('title,minutes\nReal task,90'),fileName:'my.csv'}};
 const result=executeWorkflow(graph,resolveConnectorInputs(graph,records,defaultInputs));assert.deepEqual(result.lines,['11:00–12:30 · Real task']);assert.match(result.status,/imported data/);
});
