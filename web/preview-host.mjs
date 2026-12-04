// This host also ships inside the standalone HTML export. Keep it self-contained.
export function mountPreview(container, artifact, onStatus = () => {}) {
  const frame = document.createElement('iframe');
  frame.title = artifact.title;
  frame.setAttribute('sandbox','allow-scripts');
  frame.setAttribute('referrerpolicy','no-referrer');
  frame.style.cssText = 'display:block;width:100%;height:100%;min-height:440px;border:0;background:white';
  const key = 'pipeworks-data-' + artifact.projectId;
  let initial = {};
  try { initial = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const literal = value => JSON.stringify(value).replace(/</g,'\\u003c');
  const bridge = function(initial, code) {
    let failed = false;
    const report = (type, value) => parent.postMessage({pipeworks:type,value},'*');
    const fail = msg => {failed=true;report('error',String(msg).slice(0,500));};
    window.addEventListener('error', event => fail(event.message || 'Script error'));
    window.addEventListener('unhandledrejection', event => fail(event.reason?.message || event.reason));
    const values = Object.assign(Object.create(null),initial);
    window.appStore = Object.freeze({
      get:(key,fallback) => Object.hasOwn(values,key) ? values[key] : fallback,
      set:(key,value) => {values[key]=value;report('save',JSON.stringify(values));}
    });
    const script=document.createElement('script');
    script.textContent=code;
    document.body.append(script);
    if(!failed) report('ready',true);
  };
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'";
  const bootstrap='('+bridge.toString()+')('+literal(initial)+','+literal(artifact.js)+')';
  const listen = event => {
    if(event.source!==frame.contentWindow || event.origin!=='null') return;
    const {pipeworks,value}=event.data || {};
    if(pipeworks==='ready' || pipeworks==='error') onStatus(pipeworks,String(value).slice(0,500));
    if(pipeworks==='save' && typeof value==='string' && value.length<1000000) {
      try {const parsed=JSON.parse(value);if(parsed && typeof parsed==='object' && !Array.isArray(parsed))localStorage.setItem(key,value);}
      catch {onStatus('storage','Browser storage is unavailable.');}
    }
  };
  window.addEventListener('message',listen);
  container.replaceChildren(frame);
  frame.srcdoc='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+artifact.css.replace(/<\/style/gi,'<\\/style')+'</style></head><body>'+artifact.html+'<script>'+bootstrap+'<\/script></body></html>';
  return () => { window.removeEventListener('message',listen); frame.remove(); };
}
export function portableApp(artifact) {
  const data=JSON.stringify(artifact).replace(/</g,'\\u003c');
  const title=artifact.title.replace(/[<>&"]/g,'');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>html,body,main{margin:0;height:100%}</style></head><body><main></main><script>('+mountPreview.toString()+')(document.querySelector("main"),'+data+');<\/script></body></html>';
}
