'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const { _electron: electron } = require('playwright-core');
const root=path.resolve(__dirname,'..');
const work=path.join(root,'.aster-tests','accept-'+Date.now());
const profile=path.join(work,'profile');
const folder=path.join(root,'examples','星图搜索');
const shots=path.join(work,'screens');
for(const dir of [profile,shots])fs.mkdirSync(dir,{recursive:true});
const files=fs.readdirSync(folder).sort().map(name=>path.join(folder,name));
const live=process.argv.includes('--live');
let app,w,key='';
async function secret() {
  if(!process.stdin.isTTY)throw Error('Private terminal required');
  process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');
  return new Promise(resolve=>{
    let value='';
    function read(data) {
      value+=data;
      if(!/[\r\n]/.test(value))return;
      process.stdin.off('data',read); process.stdin.pause(); process.stdin.setRawMode(false);
      resolve(value.trim());
    }
    process.stdin.on('data',read);
    console.log('ASTER_PRIVATE_INPUT');
  });
}
const id=name=>w.getByTestId('aster-'+name);
async function boot(){
  const env={...process.env,NODE_ENV:'production',ASTER_DEV_USER_DATA_DIR:profile,ASTER_PROJECT_DIR:folder};
  for (const k of Object.keys(env)) if (/^(ELECTRON_RUN_AS_NODE|ELECTRON_START_URL|NODE_OPTIONS|DEBUG|OPENAI_API_KEY|ANTHROPIC_API_KEY|DEEPSEEK_API_KEY)$/.test(k)) delete env[k];
  app=await electron.launch({executablePath:require('electron'),args:[root,'--lang=zh-CN'],cwd:root,env,timeout:110000});
  const end=Date.now()+80000;
  for(;;){
    w=app.windows().find(x=>/\/dist\/index\.html/.test(x.url()));if(w)break;
    if(Date.now()>end)throw Error('Missing main window');
    await new Promise(r=>setTimeout(r,200));
  }
  w.setDefaultTimeout(30000);
  const info=await app.evaluate(({app,BrowserWindow,dialog},data)=>{
    const target=BrowserWindow.getAllWindows().find(x=>x.webContents.getURL().includes('/dist/index.html'));
    if(target){if(target.isMaximized())target.unmaximize();target.setSize(1400,900);target.center();}
    const choices=[[data.folder],data.files.slice(0,2),data.files.slice(2)];
    // Supply the same test fixtures to native folder/file pickers on each run.
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:choices.shift()||[]});
    return {profile:app.getPath('userData'),session:app.getPath('sessionData'),name:app.getName()};
  },{folder,files});
  assert(info.profile===profile&&info.session===profile&&info.name==='Aster');
}
async function close(){
  if(!app)return;
  const prev=app;app=undefined;
  // Never change confirmation settings in a real profile.
  const actual=await prev.evaluate(({app})=>app.getPath('userData')).catch(()=>'');
  if(actual===profile && w && !w.isClosed()){
    await w.evaluate(()=>window.electron.quitConfirmation.set(false)).catch(()=>{});
  }
  try{await Promise.race([prev.close(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Close timeout')),18000).unref())])}catch{if(prev.process().exitCode===null)await prev.evaluate(({app})=>app.exit(0)).catch(()=>{});}
}
const state=()=>w.evaluate(async()=>{const x=await window.electron.aster({type:'state'});return {model:x.model,p:x.projects.find(p=>p.id===x.activeId),r:x.reminders.length}});
async function until(test,msg,ms=20000){
  const before=Date.now();
  while(Date.now()-before<ms){const s=await state();if(test(s))return s;await w.waitForTimeout(300);}
  const error=await w.locator('[role="alert"],.aw-error').allTextContents();
  throw Error(msg+' '+error.join(' ').slice(0,200));
}
async function shot(name){
  await w.waitForTimeout(550);
  await w.screenshot({path:path.join(shots,name+'.png'),timeout:12000});
}
async function click(n){await id(n).first().click();await w.waitForTimeout(300);}
async function produce(total){
  await click('review');
  if(live&&await id('local').isChecked())throw Error('Remote model unavailable');
  if(!live&&!await id('local').isChecked())await id('local').check();
  await click('generate');
  const s=await until(s=>s.p?.reports.length===total,'Draft not produced',90000);
  await id('body').waitFor();await id('evidence').first().click();
  console.log('report',total,'evidence',s.p.reports[0].evidence.length,'engine',s.p.reports[0].engine);
  await shot('review-'+total);
  return s.p.reports[0];
}
async function main(){
  console.log('Run directory',work);
  if(live) {
    if(files.length!==3||files.map(file=>path.basename(file)).join('|')!=='01-迭代计划.md|02-测试记录.md|03-发布回执.md')throw Error('Unexpected live fixture');
    key=await secret();if(key.length<15)throw Error('Missing credentials');
  }
  await boot();
  await w.locator('#aster-base-url').waitFor();
  await shot('setup');
  if(live){
    await w.locator('#aster-base-url').fill('https://api.deepseek.com/v1');
    await w.locator('#aster-model').fill('deepseek-flash');
    await w.locator('#aster-api-key').fill(key);
    await w.locator('#aster-save').click();
    await w.locator('#aster-save').waitFor({state:'hidden'});
  }else await w.locator('#aster-skip').click();
  await id('page').waitFor();
  if(live)assert.equal((await state()).model,'deepseek-flash');
  await click('create');
  await id('project').waitFor();
  await click('attach');
  await until(s=>s.p?.sources.length===2,'Source import');
  await click('memory');
  await id('note-text').fill('发布结论以生产发布回执为准。只有测试记录时，保留上线待办。');
  await id('note-source').fill('迭代计划 · 发布门槛');
  await click('note-save');await until(s=>s.p.notes.length===1,'Memory');
  await shot('memory');
  await click('plan');
  await id('reminder-title').fill('核对发布后一周的无结果查询比例');
  await click('reminder-save');await until(s=>s.r===1,'Reminder');
  await shot('reminders');
  const first=await produce(1);
  await id('open-items').fill('确认生产发布回执\n收集七天无结果查询比例');
  await click('confirm');
  const accepted=(await until(s=>s.p.reports[0].status==='confirmed','Confirm')).p.reports[0];
  assert(fs.existsSync(accepted.file)&&accepted.openItems.length===2);
  const db=path.join(profile,'aster.sqlite');
  assert(fs.existsSync(db));
  await click('overview');
  await click('attach');
  await until(s=>s.p.sources.length===3,'Source update');
  await w.waitForTimeout(3700);await shot('workspace');
  const second=await produce(2);
  assert.equal(second.previousId,first.id);
  assert.equal(second.evidence.length,3);
  const hidden=await app.evaluate(({BrowserWindow})=>{
    const target=BrowserWindow.getAllWindows().find(x=>x.webContents.getURL().includes('/dist/index.html'));
    target.close();
    const stayedOpen=!target.isDestroyed()&&!target.isVisible();
    if(stayedOpen)target.show();
    return stayedOpen;
  });
  assert(hidden && (await state()).p.reports[0].id===second.id);
  console.log('Window close hides and restores the workspace');
  await close();
  if(live){
    const bytes=fs.readFileSync(db);
    assert(!bytes.includes(key)&&bytes.includes('aster:safe:v1:'));
    console.log('Verified OS encrypted application settings');
  }
  await boot();
  await id('page').waitFor();
  const out=await state();
  assert(out.p.reports.length===2&&out.p.notes.length===1&&out.r===1);
  if(live)assert.equal(out.model,'deepseek-flash');
  await shot('reopened');
  await click('review');
  await id('open-items').fill('收集七天无结果查询比例');
  await click('confirm');
  const final=(await until(s=>s.p.reports[0].status==='confirmed','Confirm after restart')).p.reports[0];
  assert.equal(final.openItems.length,1);
  assert(fs.existsSync(final.file)&&fs.existsSync(accepted.file)&&final.file!==accepted.file);
  fs.copyFileSync(accepted.file,path.join(work,'period-1.md'));
  fs.copyFileSync(final.file,path.join(work,'period-2.md'));
  await shot('confirmed');
  fs.writeFileSync(path.join(work,'result.json'),JSON.stringify({live,model:out.model,reports:out.p.reports.map(r=>({id:r.id,body:r.body,openItems:r.openItems,status:r.status,evidence:r.evidence.map(e=>e.id)})),restart:true},null,2));
  console.log('PASS two periods, evidence, memory, reminders, save, restart');
}
main().catch(async error=>{
  const safe=String(error).split(key||'NEVER_MATCH').join('[redacted]').replace(/sk-[a-zA-Z0-9_-]+/g,'[redacted]');
  console.error(safe.slice(0,420));
  if(w&&!w.isClosed()&&!live)await shot('failure').catch(()=>{});
  process.exitCode=1;
}).finally(async()=>{
  try {
    if(live && app && w && !w.isClosed()){
      // Discard the live test configuration only in the unique, verified, throwaway profile.
      const actual=await app.evaluate(({app})=>app.getPath('userData'));
      if(actual===profile){
        const cleared=await w.evaluate(async()=>{
          const store=window.electron.store;
          await store.remove('app_config');
          return !(await store.get('app_config'));
        });
        if(!cleared)throw Error('Could not clear temporary config');
        console.log('Temporary model configuration cleared');
      }
    }
  }catch{
    process.exitCode=1;
    console.error('Check temporary model configuration cleanup');
  }finally{await close();key='';}
});
