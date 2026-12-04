import fs from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const assets = {};
for (const name of await fs.readdir(path.join(root, 'web'))) {
  assets['/' + name] = await fs.readFile(path.join(root, 'web', name), 'utf8');
}
const studio = await fs.readFile(path.join(root,'server/studio.mjs'),'utf8');
const worker = await fs.readFile(path.join(root, 'server/worker.mjs'), 'utf8');
const plannerApk = (await fs.readFile(path.join(root,'android/demo/Student-Planner.apk'))).toString('base64');
const androidShell = await fs.readFile(path.join(root,'android/shell.json'),'utf8');
const android = await fs.readFile(path.join(root,'server/android.mjs'),'utf8');
const androidModule = [
  'const plannerApk = '+JSON.stringify(plannerApk)+';',
  'const androidShell = '+androidShell+';',
  'const androidExport = (()=>{'+android.replace(/^export /gm,'')+';return androidExport;})();'
].join('\n')+'\n';
const source = androidModule + studio.replace(/^export /gm, '') + '\n' + worker.replace("import {androidExport} from './android.mjs';", '').replace("import {studioRequest} from './studio.mjs';", '');
await fs.rm(path.join(root,'dist'),{recursive:true,force:true});
await fs.mkdir(path.join(root, 'dist/server'), {recursive:true});
await fs.mkdir(path.join(root, 'dist/.openai'), {recursive:true});
await fs.writeFile(path.join(root, 'dist/server/index.js'), 'const assets = ' + JSON.stringify(assets) + ';\n' + source);
await fs.copyFile(path.join(root, '.openai/hosting.json'), path.join(root, 'dist/.openai/hosting.json'));
console.log('Built Worker with ' + Object.keys(assets).length + ' embedded assets.');
