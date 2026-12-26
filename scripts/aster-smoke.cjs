'use strict';

// Real Electron + Cowork + DSH. Only the final, external model is simulated.
// This script never reads a user API key and never sends data to a paid model.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { _electron: electron } = require('playwright-core');
const project = path.resolve(__dirname, '..');
const root = path.join(project,'.aster-tests', 'run-'+Date.now());
const profile = path.join(root, 'profile');
const workspace = path.join(root, 'project');
fs.mkdirSync(profile,{recursive:true});
fs.mkdirSync(workspace,{recursive:true});
const token = 'sk-aster-local-' + crypto.randomUUID();
const model = 'aster-local-check';
const requests = [];
let app,win;
function trace(text) {console.log(new Date().toISOString(),text);}
const server=http.createServer(async(req,res)=>{
  if(!req.url.startsWith('/v1/')){res.writeHead(404).end();return;}
  const hasKey=req.headers.authorization === 'Bearer '+token;
  if(!hasKey){res.writeHead(401).end();return;}
  if(req.url==='/v1/models'){res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({object:'list',data:[{id:model,object:'model'}]}));return;}
  if(!req.url.startsWith('/v1/chat/completions')){trace('Unexpected test path '+req.url.split('?')[0]);res.writeHead(404).end();return;}
  let chunks=[];for await(const chunk of req)chunks.push(chunk);
  const data=JSON.parse(Buffer.concat(chunks).toString());
  const messages=JSON.stringify(data.messages||[]);
  const record={model:data.model===model,hasKey,first:messages.includes('ASTER_PING_ONE'),second:messages.includes('ASTER_PING_TWO'),stream:!!data.stream};
  requests.push(record);trace('provider '+JSON.stringify(record));
  const answer=record.second?'ASTER_PONG_TWO':record.first?'ASTER_PONG_ONE':'Local verification';
  const base={id:'chatcmpl-'+crypto.randomUUID(),model,created:Math.floor(Date.now()/1000)};
  const usage={prompt_tokens:123,completion_tokens:9,total_tokens:132};
  if(data.stream){
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache'});
    for(const [delta,finish_reason] of [[{role:'assistant'},null],[{content:answer},null],[{},'stop']]){
      res.write('data: '+ JSON.stringify({...base,object:'chat.completion.chunk',choices:[{index:0,delta,finish_reason}],...(finish_reason?{usage}:{})})+'\n\n');
    }
    res.end('data: [DONE]\n\n');
  }else{
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({...base,object:'chat.completion',choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:answer}}],usage}));
  }
});
async function screenshot(label){
  if(!win||win.isClosed())return;
  await win.screenshot({path:path.join(root,label+'.png'),timeout:8000});
}
async function launch(){
  const env={...process.env,NODE_ENV:'production',ASTER_DEV_USER_DATA_DIR:profile,ASTER_PROJECT_DIR:workspace};
  for (const k of Object.keys(env)) if (/^(ELECTRON_RUN_AS_NODE|ELECTRON_START_URL|NODE_OPTIONS|OPENAI_API_KEY|ANTHROPIC_API_KEY|DEEPSEEK_API_KEY)$/.test(k))delete env[k];
  app=await electron.launch({cwd:project,executablePath:require('electron'),args:[project],env,timeout:100000});
  const deadline=Date.now()+90000;
  while(Date.now()<deadline){
    win=app.windows().find(w=>/\/dist\/index\.html/.test(w.url()));
    if(win)break;
    await new Promise(r=>setTimeout(r,350));
  }
  if(!win)throw Error('No main window: '+app.windows().map(x=>x.url().split('?')[0]).join(','));
  win.setDefaultTimeout(55000);
  const paths=await app.evaluate(({app})=>({name:app.getName(),profile:app.getPath('userData'),session:app.getPath('sessionData')}));
  assert.equal(paths.name,'Aster');
  assert.equal(path.resolve(paths.profile), profile);
  assert.equal(path.resolve(paths.session), profile);
  trace('Application and Chromium profile isolation OK');
}
async function close(){
  if(!app)return;
  const current=app;app=undefined;
  // Never change confirmation settings in a real profile.
  const actual=await current.evaluate(({app})=>app.getPath('userData')).catch(()=>'');
  if(actual===profile && win && !win.isClosed()){
    await win.evaluate(()=>window.electron.quitConfirmation.set(false)).catch(()=>{});
  }
  try{ await Promise.race([current.close(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Close timeout')),18000).unref())]); }catch{
    if(current.process().exitCode===null)await current.evaluate(({app})=>app.exit(0)).catch(()=>{});
  }
}
function input(){return win.locator('[data-skin-prompt-input="true"] textarea:visible, textarea:visible').last();}
async function chat(ping,pong){
  const box=input();
  await box.waitFor({state:'visible'});
  await box.fill(ping);
  await box.press('Enter');
  trace('submitted '+ping);
  await win.getByText(pong,{exact:false}).first().waitFor({state:'visible',timeout:105000});
  await win.waitForTimeout(1600);
}
(async()=>{
  trace('Profile at '+root);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  await launch();
  await win.locator('#aster-base-url').waitFor();
  await screenshot('setup');
  await win.locator('#aster-base-url').fill('http://127.0.0.1:'+server.address().port+'/v1');
  await win.locator('#aster-model').fill(model);
  await win.locator('#aster-api-key').fill(token);
  await win.locator('#aster-save').click();
  await win.locator('#aster-save').waitFor({state:'hidden'});
  await win.getByTestId('aster-chat').click();
  await input().waitFor({state:'visible'});
  await screenshot('ready');
  await chat('ASTER_PING_ONE','ASTER_PONG_ONE');
  assert(requests.some(x=>x.first&&x.model&&x.hasKey));
  await screenshot('first-reply');
  await close();
  const db=path.join(profile,'aster.sqlite');
  assert(fs.existsSync(db));
  assert(!fs.existsSync(path.join(profile,'lobsterai.sqlite')));
  const bytes=fs.readFileSync(db);
  assert(!bytes.includes(token) && bytes.includes('aster:safe:v1:'));
  trace('OS encrypted model settings verified');
  await launch();
  await win.getByTestId('aster-chat').click();
  await input().waitFor({state:'visible'});
  assert.equal(await win.locator('#aster-save:visible').count(),0);
  trace('No second setup required');
  await chat('ASTER_PING_TWO','ASTER_PONG_TWO');
  assert(requests.some(x=>x.second&&x.model&&x.hasKey));
  await screenshot('restarted');
  fs.writeFileSync(path.join(root,'result.json'),JSON.stringify({desktop:true,isolated:true,localMock:true,requests,restart:true},null,2));
  trace('PASS Aster desktop, custom endpoint, authenticated replies and persisted settings');
})().catch(async e=>{
  console.error(String(e.stack||e).replaceAll(token,'[test secret]'));
  await screenshot('failure').catch(()=>{});
  process.exitCode=1;
}).finally(async()=>{await close();server.closeAllConnections();server.close()});
