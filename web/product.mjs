import {mountPreview} from './preview-host.mjs';
const main=document.querySelector('main');
try {
  const id=new URL(location.href).searchParams.get('id');
  const app=JSON.parse(localStorage.getItem('pipeworks-build-'+id));
  if(!app?.js) throw new Error();
  document.title=app.title;
  mountPreview(main,app,(type,message)=>{
    if(type==='ready') return;
    const error=document.querySelector('#problem');error.hidden=false;error.textContent=message;
  });
} catch { main.textContent='This preview is saved in the browser where it was built. Return to Pipeworks and open Your app.'; }
