import {downloadAndroid} from './android-export.mjs';
import {mountPreview, portableApp} from './preview-host.mjs';
import {projectZip} from './generator.mjs';

export function mountResearch({graph, startGraph, save, navigate, escape, download}) {
  const get=id=>document.getElementById(id);
  const pane=get('research-room');
  const generated=get('custom-build');
  let busy='', error='', scratch='', unmount=null;
  const session=()=>graph.discovery;
  const say=value=>{get('research-status').textContent=value;};
  const appFor=id=>{
    try{return JSON.parse(localStorage.getItem('pipeworks-build-'+id));}catch{return null;}
  };
  const textList=items=>items.map(x=>'<li>'+escape(x)+'</li>').join('');
  function paletteMarkup(colors) {
    const palette=(colors || []).filter(color=>/^#[0-9a-f]{6}$/i.test(color));
    if(!palette.length) return '';
    return `<div class="visual-palette" role="img" aria-label="Palette ${escape(palette.join(', '))}">${palette.map(color=>`<span style="background:${color}" title="${color}"></span>`).join('')}</div>`;
  }
  function referenceMarkup(lead,kept,selected) {
    return `<article class="reference${selected?' visual-selected':''}">
      <div class="reference-domain">${escape(new URL(lead.url).hostname)}</div>
      <h3>${escape(lead.name)}</h3>
      ${paletteMarkup(lead.visual?.palette)}
      ${lead.visual?`<small class="palette-caption">Palette idea for your app</small><p>${escape(lead.visual.description)}</p>`:''}
      <button class="visual-choice" type="button" data-visual="${escape(lead.id)}" aria-pressed="${selected}" ${busy?'disabled':''}>${selected?'Selected look':'Use this look'}</button>
      <a href="${escape(lead.visual?.sourceUrl || lead.demoUrl || lead.url)}" target="_blank" rel="noopener noreferrer">Open design reference</a>
      <details class="reference-features"><summary>Product fit and features</summary>
        <p>${escape(lead.fit)}</p><p class="pattern">${escape(lead.pattern)}</p>
        <a href="${escape(lead.url)}" target="_blank" rel="noopener noreferrer">View product source</a>
      </details>
      <div class="features">${allFeatures([lead]).map(f=>featureButton(f,kept.has(f.id))).join('')}</div>
    </article>`;
  }
  function comparisonMarkup(app) {
    const direction=app.visualDirection;
    if(!direction?.reference) return '';
    const reference=direction.reference;
    return `<aside class="design-comparison" aria-label="Design reference and adaptation">
      <h3>Design reference</h3><h4>${escape(reference.name)}</h4>
      ${paletteMarkup(reference.visual?.palette)}
      <p>${escape(reference.visual?.description || reference.pattern || '')}</p>
      <a href="${escape(reference.visual?.sourceUrl || reference.demoUrl || reference.url)}" target="_blank" rel="noopener noreferrer">Open original design</a>
      <h3>Your direction</h3><p>${escape(direction.note || 'Adapt this look to my app.')}</p>
      ${app.design?`<h3>Your app’s palette</h3>${paletteMarkup([app.design.palette.background,app.design.palette.surface,app.design.palette.text,app.design.palette.accent])}<p>${escape(app.design.summary)}</p>`:''}
      <button class="secondary-btn" type="button" data-route="describe">Edit design direction</button>
    </aside>`;
  }
  const allFeatures=refs=>refs.flatMap(lead=>lead.features.map((raw,i)=>({
    id:lead.featureIds?.[i] || lead.id+'-'+i,name:raw.replace(/[_-]+/g,' '),product:lead.name,url:lead.url,pattern:lead.pattern
  })));
  const featureButton=(feature,active)=>`<button class="feature-toggle" type="button" data-feature="${escape(feature.id)}" aria-pressed="${active}" ${busy?'disabled':''}><span aria-hidden="true">${active?'✓':'+'}</span> ${escape(feature.name)}</button>`;
  function render() {
    const s=session();
    pane.hidden=!s;
    if(!s) return;
    const leads=s.leads || [];
    const kept=new Set(s.kept.map(x=>x.id));
    get('research-idea').textContent=s.idea;
    get('research-history').innerHTML=s.turns.map(t=>`<p><b>${t.role==='user'?'You':'Pipeworks'}</b> ${escape(t.text)}</p>`).join('');
    get('research-leads').innerHTML=leads.map(lead=>referenceMarkup(lead,kept,s.visualDirection?.reference.url===lead.url)).join('');
    get('visual-selection').textContent=s.visualDirection?`Inspired by ${s.visualDirection.reference.name}`:'Choose a design reference above.';
    get('visual-note').value=s.visualDirection?.note || s.visualNote || '';
    get('visual-note').readOnly=!!busy;
    get('research-kept').innerHTML=s.kept.length?s.kept.map(f=>`<button class="kept" data-remove-feature="${escape(f.id)}" ${busy?'disabled':''} aria-label="Remove ${escape(f.name)}">${escape(f.name)} <small>${escape(f.product)}</small> ×</button>`).join(''):'<p>Select the features you want in your app.</p>';
    get('build-features').disabled=!!busy || !s.kept.length || (!s.visualDirection && !s.buildId);
    get('build-features').title=!s.visualDirection && !s.buildId?'Choose a look and keep the features you want.':'';
    get('send-followup').disabled=!!busy;
    get('followup').value=scratch;
    get('research-date').textContent=s.checkedAt?'Searched '+new Date(s.checkedAt).toLocaleString():'';
    say(error || (busy==='search'?'Searching product and help pages…':busy==='build'?'Generating and checking your app…':''));
  }
  async function request(kind,context) {
    const response=await fetch('/api/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(context),signal:AbortSignal.timeout(kind==='research'?140000:265000)});
    const result=await response.json();
    if(!response.ok) throw new Error(result.error || 'The request failed. Please retry.');
    return result;
  }
  function lock(kind){
    busy=kind;if(kind)error='';get('composer').querySelectorAll('button').forEach(b=>b.disabled=!!kind);
    get('brief').readOnly=!!kind;
    render();
  }
  function context(s) {
    return {idea:s.idea,conversation:s.turns.slice(-8),previous:s.leads.map(l=>({name:l.name,features:allFeatures([l]).map(f=>({id:f.id,name:f.name}))})),kept:s.kept,visualDirection:s.visualDirection};
  }
  async function search(idea,followup='') {
    if(busy) return;
    const fresh=!session() || session().idea!==idea;
    const draft=fresh?{id:crypto.randomUUID(),idea,turns:[],kept:[],leads:[]}:session();
    const label=get('brief-note');
    lock('search');label.textContent='Searching the web for three product references…';
    try {
      const result=await request('research',{...context(draft),message:followup || idea});
      if(!fresh && session()!==draft) return;
      const old=allFeatures(draft.leads);
      for(const id of result.keepFeatureIds || []) {
        const f=old.find(x=>x.id===id);
        if(f && !draft.kept.some(k=>k.id===id)) draft.kept.push(f);
      }
      const known=new Map([...draft.kept,...old].map(f=>[f.url+'|'+f.name,f.id]));
      draft.leads=result.leads.map(l=>{
        const id=crypto.randomUUID();
        const featureIds=l.features.map((name,i)=>known.get(l.url+'|'+name.replace(/[_-]+/g,' ')) || id+'-'+i);
        return {...l,id,featureIds};
      });
      draft.checkedAt=result.checkedAt;
      draft.turns.push({role:'user',text:followup || idea},{role:'assistant',text:result.reply});
      if(fresh) {startGraph(idea);graph.discovery=draft;}
      scratch='';save();label.textContent='';render();pane.scrollIntoView({block:'start'});
    }catch(e){error=e.message;label.textContent=error;}
    finally{lock('');if(error) label.textContent=error;}
  }
  // A revision replaces the saved build only after its script starts in the sandbox.
  function boot(app) {
    return new Promise((resolve,reject)=>{
      const probe=document.createElement('div');
      probe.className='preview-probe';document.body.append(probe);
      let cleanup;
      const finish=message=>{clearTimeout(timer);cleanup?.();probe.remove();message?reject(new Error(message)):resolve();};
      const timer=setTimeout(()=>finish('The preview did not start.'),6500);
      cleanup=mountPreview(probe,{...app,projectId:'probe-'+crypto.randomUUID()},(type,message)=>{
        if(type==='ready') finish();else if(type==='error') finish(message);
      });
    });
  }
  async function build(change='') {
    const s=session();if(!s || busy || !s.kept.length)return;
    const previous=s.buildId?appFor(s.buildId):null;
    if(!s.visualDirection && !previous) {
      error='Choose a look above before building your app.';navigate('describe');render();return;
    }
    const visualDirection=structuredClone(s.visualDirection || previous?.visualDirection || null);
    const payload={idea:s.idea,kept:s.kept,conversation:s.turns.slice(-8),change,visualDirection,
      workflow:{nodes:graph.nodes.map(({id,type,title,setting,service})=>({id,type,title,setting,service})),edges:graph.edges.map(({from,to})=>({from,to}))},
      ...(previous?{previous:{title:previous.title,html:previous.html,js:previous.js,css:previous.css,design:previous.design,visualDirection:previous.visualDirection}}:{})};
    lock('build');const status=get('build-status');if(status)status.textContent='Generating and checking your revision…';
    try {
      let app=await request('build',payload);
      try {await boot(app);} catch(e) {
        app=await request('build',{...payload,previous:app,change:'Repair preview startup: '+e.message+'; retain the requested features.'});
        await boot(app);
      }
      if(session()!==s) return;
      const id=crypto.randomUUID();
      Object.assign(app,{projectId:s.id,id,references:structuredClone(s.kept),visualDirection});
      localStorage.setItem('pipeworks-build-'+id,JSON.stringify(app));
      s.buildId=id;if(change)s.turns.push({role:'user',text:change},{role:'assistant',text:'Updated '+app.title+'.'});
      save();navigate('generate');
    }catch(e){error=e.message;if(status)status.textContent=error;}
    finally{const message=error;lock('');if(message){error=message;render();}}
  }
  function renderBuild() {
    unmount?.();unmount=null;generated.replaceChildren();
    const s=session(), app=s?.buildId && appFor(s.buildId);
    generated.hidden=!s;
    if(!s)return;
    if(!app){generated.innerHTML='<p>Keep features in Research to generate your custom app.</p><button class="secondary-btn" data-route="describe">Open research</button>';return;}
    generated.innerHTML=`<div class="custom-head"><div><h2>${escape(app.title)}</h2><p>${escape(app.description)}</p></div><a class="primary-btn" target="_blank" rel="noopener" href="product.html?id=${encodeURIComponent(app.id)}">Open in new tab</a></div><div class="design-preview${app.visualDirection?.reference?' has-reference':''}">${comparisonMarkup(app)}<div class="custom-frame"></div></div><p id="build-status" role="status"></p><form id="revise"><label for="revision">Change this app</label><div class="reply-row"><input id="revision" maxlength="1200" required placeholder="Make the coral brighter and give the headings more space"><button class="primary-btn">Apply change</button></div></form><details><summary>Features, sources and local limits</summary><ul>${textList(app.implemented)}</ul><ul>${textList(app.limitations)}</ul><ul>${app.references.map(f=>`<li>${escape(f.name)} · <a href="${escape(f.url)}" target="_blank" rel="noreferrer">${escape(f.product)}</a></li>`).join('')}</ul></details><div class="page-actions"><button class="secondary-btn" data-export="apk">Download Android APK</button><button class="secondary-btn" data-export="html">Download HTML</button><button class="secondary-btn" data-export="zip">Download source ZIP</button></div>`;
    unmount=mountPreview(generated.querySelector('.custom-frame'),app,(type,msg)=>{if(type!=='ready')get('build-status').textContent=msg;});
    get('revise').onsubmit=e=>{e.preventDefault();if(!busy)build(get('revision').value.trim());};
    generated.querySelectorAll('[data-export]').forEach(button=>button.onclick=async()=>{
      if(button.dataset.export==='apk'){
        button.disabled=true;get('build-status').textContent='Signing your Android app…';
        try{await downloadAndroid(app,download);get('build-status').textContent='APK ready. Open the download on your Android device to install it.';}
        catch(error){get('build-status').textContent=error.message;}
        finally{button.disabled=false;}
        return;
      }
      const html=portableApp(app);
      if(button.dataset.export==='html') return download(new Blob([html],{type:'text/html'}),'my-app.html');
      const files={'index.html':html,'src/markup.html':app.html,'src/styles.css':app.css,'src/app.js':app.js,'references.json':JSON.stringify(app.references,null,2),'design.json':JSON.stringify({direction:app.visualDirection || null,design:app.design || null},null,2),'README.md':'Open index.html in a browser to run the app. The source parts are in src/. The standalone file embeds its runtime and saves data in this browser. design.json records the chosen reference, client direction and generated palette.'};
      download(projectZip({files}),'my-app-source.zip');
    });
  }
  pane.onclick=e=>{
    const visualButton=e.target.closest('[data-visual]');
    if(visualButton && !busy) {
      const s=session(),lead=s.leads.find(item=>item.id===visualButton.dataset.visual);
      if(!lead) return;
      s.visualDirection={reference:structuredClone({name:lead.name,url:lead.url,demoUrl:lead.demoUrl,pattern:lead.pattern,visual:lead.visual}),note:s.visualDirection?.note || s.visualNote || ''};
      save();render();
      // Rendering replaces the selected button. Restore its keyboard focus.
      pane.querySelector('[data-visual][aria-pressed="true"]')?.focus();
      return;
    }
    const b=e.target.closest('[data-feature],[data-remove-feature]');if(!b || busy) return;
    const s=session(),id=b.dataset.feature || b.dataset.removeFeature;
    const index=s.kept.findIndex(f=>f.id===id);
    if(index>=0)s.kept.splice(index,1);
    else {const f=allFeatures(s.leads).find(x=>x.id===id);if(f)s.kept.push(f);}
    save();render();
  };
  get('visual-note').oninput=e=>{
    const s=session();
    s.visualNote=e.target.value;
    if(s.visualDirection) s.visualDirection.note=e.target.value;
    save();
  };
  get('followup').oninput=e=>{scratch=e.target.value;};
  get('research-reply').onsubmit=e=>{e.preventDefault();if(scratch.trim())search(session().idea,scratch.trim());};
  get('build-features').onclick=()=>build();
  render();
  return {search,build,render,renderBuild};
}
