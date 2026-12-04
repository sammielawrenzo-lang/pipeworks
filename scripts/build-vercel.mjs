import fs from 'node:fs/promises';
import path from 'node:path';
import './build.mjs';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'public');
await fs.rm(output, {recursive:true, force:true});
await fs.cp(path.join(root, 'web'), output, {recursive:true});
await fs.mkdir(path.join(output, 'android'), {recursive:true});
await fs.copyFile(
  path.join(root, 'android/demo/Student-Planner.apk'),
  path.join(output, 'android/student-planner.apk')
);
console.log('Built Vercel frontend and shared API runtime.');
