export function androidPage(app) {
  const safe=value=>JSON.stringify(value).replace(/</g,'\\u003c');
  // A stable app package owns this WebView's entire data directory.
  const bridge=`(function(){var cache={};window.appStore={get:function(k,d){try{var v=localStorage.getItem('app:'+k);return v===null?d:JSON.parse(v)}catch(e){return k in cache?cache[k]:d}},set:function(k,v){cache[k]=v;localStorage.setItem('app:'+k,JSON.stringify(v));}}})();`;
  const script='var code=document.createElement("script");code.textContent='+safe(app.js)+';document.body.appendChild(code);';
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data: blob:; font-src data:; form-action \'none\'; base-uri \'none\'"><style>'+app.css.replace(/<\/style/gi,'<\\/style')+'</style></head><body>'+app.html+'<script>'+bridge+script+'<\/script></body></html>';
}
export async function downloadAndroid(app,download) {
  return downloadAndroidHtml(app.projectId,app.title,androidPage(app),download);
}
export async function downloadAndroidHtml(projectId,title,html,download) {
  const res=await fetch('/api/android/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId,title,html})});
  if(!res.ok)throw Error((await res.text()).slice(0,180)||'APK export failed.');
  download(await res.blob(),(title.replace(/[^\w-]+/g,'-')||'Pipeworks')+'.apk');
}
