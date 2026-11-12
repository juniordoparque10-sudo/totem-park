import assert from 'node:assert/strict';
import {uploadLimitBytes,uploadSizeNotice} from '../src/upload-plan-policy.js';
import {STORAGE_PLAN_LIMIT_BYTES,resolveClientStorageLimit} from '../src/storage-plan-policy.js';
for(const [plan,v,i] of [['Start',50,5],['Business',100,10],['Professional',150,15],['Enterprise',200,20]])for(const [kind,mb] of [['video',v],['image',i]]){const limit=uploadLimitBytes(plan,kind);assert.equal(limit,mb*1024*1024);assert.equal(uploadSizeNotice(plan,kind,limit,limit),null);assert.equal(uploadSizeNotice(plan,kind,limit-1,limit),null);assert.equal(uploadSizeNotice(plan,kind,limit+1,limit).limitMb,mb);}
assert.equal(uploadSizeNotice('Start','video',140*1024*1024,50*1024*1024).upgrade,'Professional');
assert.equal(uploadSizeNotice('Enterprise','video',201*1024*1024,200*1024*1024).upgrade,undefined);
console.log('PASS: 4 plans, both media types, below/at/above limits and upgrade selection');


const {parse}=await import('espree');
const vm=await import('node:vm');
const fs=await import('node:fs');
const source=fs.readFileSync('src/App.jsx','utf8');
const ast=parse(source,{ecmaVersion:'latest',sourceType:'module',ecmaFeatures:{jsx:true},range:true});
const names=['COMMERCIAL_PLANS','LEGACY_PLAN_NAMES'];
const funcs=['getPlanConfig','getPlanLimits','getClientStorageLimit','getClientMaxVideoSize','getClientMaxImageSize'];
const extracted=ast.body.filter(n=>(n.type==='VariableDeclaration'&&n.declarations.some(d=>names.includes(d.id.name)))||(n.type==='FunctionDeclaration'&&funcs.includes(n.id.name))).map(n=>source.slice(...n.range)).join('\n');
for(const player of [false,true]){
 const ctx=vm.createContext({STORAGE_MB:1024*1024,STORAGE_GB:1024*1024*1024,STORAGE_PLAN_LIMIT_BYTES,IS_PLAYER_BUILD:player,uploadLimitBytes,resolveClientStorageLimit});
 vm.runInContext(extracted.replaceAll('import.meta.env.VITE_APP_MODE',JSON.stringify(player?'player':'web')),ctx);
 const old={plan:'Start',maxVideoSizeBytes:100*1024*1024,maxImageSizeBytes:10*1024*1024};
 assert.equal(ctx.getClientMaxVideoSize(old),(player?100:50)*1024*1024);
 assert.equal(ctx.getClientMaxImageSize(old),(player?10:5)*1024*1024);
}
console.log('PASS: existing client overrides updated for manager/web; player values preserved');

const commercial=vm.createContext({STORAGE_MB:1024*1024,STORAGE_GB:1024*1024*1024,STORAGE_PLAN_LIMIT_BYTES,IS_PLAYER_BUILD:false,uploadLimitBytes,resolveClientStorageLimit});
vm.runInContext(`${extracted.replaceAll('import.meta.env.VITE_APP_MODE',JSON.stringify('web'))}\nglobalThis.__plans=COMMERCIAL_PLANS;`,commercial);
const expectedCommercial={
 Demonstracao:{name:'Demonstração',storage:200*1024*1024,price:0,screens:1},
 Start:{name:'Start',storage:500*1024*1024,price:49.9,screens:1},
 Business:{name:'Business',storage:2.5*1024**3,price:99,screens:5},
 Professional:{name:'Professional',storage:5*1024**3,price:199,screens:10},
 Enterprise:{name:'Enterprise',storage:15*1024**3,price:299,screens:30},
};
for(const [key,expected] of Object.entries(expectedCommercial)){
 const plan=commercial.__plans[key];
 assert.equal(plan.name,expected.name);
 assert.equal(plan.storageLimitBytes,expected.storage);
 assert.equal(plan.priceMonthly,expected.price);
 assert.equal(plan.screensLimit,expected.screens);
}
assert.equal(commercial.getClientStorageLimit({plan:'Start',storageLimitBytes:5*1024**3}),500*1024*1024);
assert.equal(commercial.getClientStorageLimit({plan:'Start',storageLimitBytes:750*1024**2}),750*1024**2);
console.log('PASS: storage quotas updated while commercial prices and screens remain unchanged');
