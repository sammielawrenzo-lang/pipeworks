// APK Signature Scheme v2, RSA PKCS#1 v1.5 with SHA-256.
// Only the fixed Android shell and its generated web asset enter the archive.
const encoder = new TextEncoder();
const from64 = value => Uint8Array.from(atob(value), ch=>ch.charCodeAt(0));
const view = bytes => new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
function bytes(...parts) {
  const result = new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
  let offset=0;
  for(const part of parts){ result.set(part,offset); offset+=part.length; }
  return result;
}
function le(value,width=4) {
  const data=new Uint8Array(width);
  if(width===2)view(data).setUint16(0,value,true);else view(data).setUint32(0,value,true);
  return data;
}
const lengthPrefixed = value => bytes(le(value.length),value);
const sha256 = async value => new Uint8Array(await crypto.subtle.digest('SHA-256',value));

// aapt2 emits a UTF-16 string pool followed by resource IDs and binary XML nodes.
// Keep indices intact and rebuild only the pool offsets, lengths and version integer.
function editManifest(original, replacements, version) {
  const d=view(original), start=8, length=d.getUint32(start+4,true);
  const count=d.getUint32(start+8,true), flags=d.getUint32(start+16,true);
  const stringsStart=d.getUint32(start+20,true);
  if(flags & 0x100 || d.getUint32(start+12,true)!==0) throw Error('Unexpected shell manifest encoding');
  const header=original.slice(start,start+stringsStart), hd=view(header), chunks=[];
  let size=0;
  for(let i=0;i<count;i++){
    const pos=start+stringsStart+d.getUint32(start+28+4*i,true);
    const n=d.getUint16(pos,true);
    const old=new TextDecoder('utf-16le').decode(original.subarray(pos+2,pos+2+n*2));
    const word=replacements.get(old) ?? old;
    const chunk=new Uint8Array(4+2*word.length), cv=view(chunk);
    cv.setUint16(0,word.length,true);
    for(let j=0;j<word.length;j++)cv.setUint16(2+2*j,word.charCodeAt(j),true);
    hd.setUint32(28+4*i,size,true);size+=chunk.length;chunks.push(chunk);
  }
  const padding=new Uint8Array((4-size%4)%4);
  hd.setUint32(4,header.length+size+padding.length,true);
  const rest=original.slice(start+length), rd=view(rest);let patched=false;
  for(let p=0;p<rest.length;p+=rd.getUint32(p+4,true)){
    if(rd.getUint16(p,true)!==0x102)continue;
    const ext=p+rd.getUint16(p+2,true);
    const first=ext+rd.getUint16(ext+8,true),stride=rd.getUint16(ext+10,true);
    for(let i=0;i<rd.getUint16(ext+12,true);i++){
      const attr=first+i*stride;
      if(rest[attr+15]===16 && rd.getUint32(attr+16,true)===31415926){
        rd.setUint32(attr+16,version,true);patched=true;
      }
    }
  }
  if(!patched)throw Error('Missing shell version marker');
  const output=bytes(original.slice(0,8),header,...chunks,padding,rest);
  view(output).setUint32(4,output.length,true);return output;
}
const crcTable = Uint32Array.from({length:256},(_,i)=>{
  for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;
});
function zipParts(entries) {
  const local=[],central=[];let offset=0;
  for(const [path,data] of entries) {
    const name=encoder.encode(path);
    let crc=0xffffffff;for(const b of data)crc=crcTable[(crc^b)&255]^(crc>>>8);
    const common=bytes(le(20,2),le(0,2),le(0,2),le(0,2),le(33,2),le(~crc),le(data.length),le(data.length),le(name.length,2));
    const pad=(4-(offset+30+name.length)%4)%4;
    const extra=pad?bytes(le(0xd935,2),le(pad,2),new Uint8Array(pad)):new Uint8Array();
    const head=bytes(le(0x04034b50),common,le(extra.length,2),name,extra);
    local.push(head,data);
    central.push(bytes(le(0x02014b50),le(20,2),common,le(0,2),le(0,2),le(0,2),le(0,2),le(0),le(offset),name));
    offset+=head.length+data.length;
  }
  const directory=bytes(...central);
  const end=bytes(le(0x06054b50),le(0,2),le(0,2),le(entries.length,2),le(entries.length,2),le(directory.length),le(offset),le(0,2));
  return [bytes(...local),directory,end];
}
async function signZip(parts,identity) {
  const digests=[];
  for(const part of parts)for(let i=0;i<part.length;i+=1048576){
    const chunk=part.subarray(i,i+1048576);
    digests.push(await sha256(bytes(Uint8Array.of(0xa5),le(chunk.length),chunk)));
  }
  const digest=await sha256(bytes(Uint8Array.of(0x5a),le(digests.length),...digests));
  const algorithm=le(0x0103), prefix=lengthPrefixed;
  const signed=bytes(prefix(prefix(bytes(algorithm,prefix(digest)))),prefix(prefix(from64(identity.cert))),le(0));
  const key=await crypto.subtle.importKey('pkcs8',from64(identity.key),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const signature=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,signed));
  const signer=bytes(prefix(signed),prefix(prefix(bytes(algorithm,prefix(signature)))),prefix(from64(identity.pub)));
  const pair=bytes(le(0x7109871a),prefix(prefix(signer)));
  const blockLength=le(pair.length+32,8);
  const block=bytes(blockLength,le(pair.length,8),pair,blockLength,encoder.encode('APK Sig Block 42'));
  const [local,directory,end]=parts;
  view(end).setUint32(16,local.length+block.length,true);
  return bytes(local,block,directory,end);
}
export async function packageAndroid({projectId,title,html,version},shell,identity) {
  if(typeof projectId!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(projectId)||
     typeof title!=='string'||!title.trim()||typeof html!=='string'||!html.length||
     encoder.encode(html).length>2000000||!Number.isInteger(version)||version<=0||version>2100000000)
    throw new TypeError('Invalid Android app inputs');
  const idHash=await sha256(encoder.encode(projectId));
  const packageName='studio.pipeworks.app.p'+Array.from(idHash.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');
  const substitutions=new Map([['studio.pipeworks.template',packageName],['PW_APP_TITLE',title.trim().slice(0,80)],['PW_VERSION','1.'+version]]);
  const entries=Object.entries(shell).map(([path,b64])=>[path,from64(b64)]);
  for(const e of entries)if(e[0]==='AndroidManifest.xml')e[1]=editManifest(e[1],substitutions,version);
  entries.push(['assets/index.html',encoder.encode(html)]);
  return signZip(zipParts(entries),identity);
}
export async function androidExport(request,env,shell) {
  if(request.method!=='POST')return new Response('Use POST',{status:405});
  if(request.headers.get('origin')!==new URL(request.url).origin || !request.headers.get('content-type')?.includes('application/json'))
    return new Response('Invalid request',{status:403});
  if(!env.ANDROID_SIGNING_IDENTITY)return new Response('Android signing is unavailable.',{status:503});
  if(Number(request.headers.get('content-length'))>2500000)return new Response('App is too large.',{status:413});
  const raw=await request.text();
  if(raw.length>2500000)return new Response('App is too large.',{status:413});
  try {
    const {projectId,title,html}=JSON.parse(raw);
    const version=Math.floor(Date.now()/1000)-1577836800;
    const apk=await packageAndroid({projectId,title,html,version},shell,JSON.parse(env.ANDROID_SIGNING_IDENTITY));
    return new Response(apk,{headers:{'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="pipeworks-app.apk"','Cache-Control':'no-store'}});
  } catch(error) {return new Response(error instanceof TypeError || error instanceof SyntaxError?'Invalid app export.':'Could not sign the app.',{status:error instanceof TypeError || error instanceof SyntaxError?400:500});}
}
