import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readLeads, applyVisualDesign, studioRequest} from '../server/studio.mjs';
import {portableApp} from '../web/preview-host.mjs';
import {androidPage} from '../web/android-export.mjs';

test('research needs a completed search and a matching source for each unique product',()=>{
  const leads=['One','Two','Three'].map((name,i)=>({name,url:'https://example.com/'+i,features:['Quick add']}));
  const result={reply:'Found three.',leads};
  const events={output:[{type:'web_search_call',status:'completed',action:{sources:leads.map(l=>({url:l.url+'?utm_source=search'}))}}]};
  assert.equal(readLeads(events,result).leads.length,3);
  assert.throws(()=>readLeads({output:[]},result),/did not complete/);
  assert.throws(()=>readLeads(events,{...result,leads:[leads[0],leads[1],{...leads[2],url:'https://example.net'}]}),/matching source/);
});
test('portable preview preserves one trusted host script when generated text contains HTML endings',()=>{
  const html=portableApp({title:'Planner',projectId:'test',html:'<p>Hi</p>',css:'p{color:black}',js:'document.body.textContent="</script>";'});
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,1);
  new vm.Script(scripts[0][1]);
});

test('visual research rejects unsourced design claims and unsafe palette values',()=>{
  const leads=['One','Two','Three'].map((name,i)=>({name,url:'https://example.com/'+i,features:['Quick add'],visual:{description:'Soft shapes',palette:['#23112f','#fff8f0','#ff785b'],sourceUrl:'https://example.com/style'}}));
  const sources=[...leads.map(item=>({url:item.url})),{url:'https://example.com/style'}];
  const events={output:[{type:'web_search_call',status:'completed',action:{sources}}]};
  assert.equal(readLeads(events,{reply:'Found three.',leads}).leads[0].visual.sourceUrl,sources[3].url);
  const invalid=structuredClone(leads);
  invalid[0].visual.sourceUrl='https://unverified.example.com';
  assert.throws(()=>readLeads(events,{reply:'Found three.',leads:invalid}),/visual reference without a matching source/);
  invalid[0].visual.sourceUrl='';
  invalid[0].visual.palette[0]='red; background:url(https://example.com)';
  assert.throws(()=>readLeads(events,{reply:'Found three.',leads:invalid}),/incomplete palette/);
});

test('the build endpoint carries client direction through generation and all exports retain its palette',async t=>{
  const direction={reference:{name:'Reference',url:'https://example.com',visual:{palette:['#23112f','#fff8f0','#ff785b']}},note:'Deep plum, bright coral, soft corners and calmer spacing'};
  const generated={title:'Planner',description:'Study planner',html:'<main>Today</main>',css:'main{background:var(--app-surface);border-color:var(--app-accent)}',js:'document.querySelector("main").textContent="Today";',implemented:[],limitations:[],design:{summary:'Plum canvas and coral actions',palette:{background:'#23112f',surface:'#35203f',text:'#fff8f0',muted:'#d4bbdc',accent:'#ff785b',accentText:'#23112f'}}};
  const previous={...generated,visualDirection:direction};
  const fetchMock=t.mock.method(globalThis,'fetch',async (url,options)=>{
    const payload=JSON.parse(options.body);
    const context=JSON.parse(payload.input);
    assert.deepEqual(context.visualDirection,direction);
    assert.deepEqual(context.previous.design,previous.design);
    assert.match(payload.instructions,/client's explicit visual note takes priority/i);
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(generated)}]}]});
  });
  const response=await studioRequest(new Request('https://pipeworks.example/api/build',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idea:'Student planner',visualDirection:direction,previous})}),{OPENAI_API_KEY:'test'},'build');
  assert.equal(response.status,200);
  const app={...await response.json(),projectId:'planner-test',visualDirection:direction};
  assert.equal(fetchMock.mock.callCount(),1);
  for(const color of Object.values(app.design.palette)) {
    assert.ok(app.css.includes(color));
    assert.ok(portableApp(app).includes(color));
    assert.ok(androidPage(app).includes(color));
  }
  assert.throws(()=>applyVisualDesign({...generated,design:{palette:{}}}),/incomplete/);
});
