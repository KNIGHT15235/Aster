'use strict';
// Build one portable HTML file directly from verified local screenshots. No remote assets.
const fs=require('node:fs'), path=require('node:path');
const docs=path.resolve(__dirname,'..','docs'), dir=path.join(docs,'展示');
const run=JSON.parse(fs.readFileSync(path.join(docs,'acceptance.json'),'utf8').replace(/^\uFEFF/,''));
const slides=[
  ['workspace','项目概览','上周的两件事，这周处理到哪了？','上期保留了发布确认和七天指标两项待办。工作台将新增回执和待办放在一起，方便决定本期先查什么。'],
  ['review-1','第一期','测试通过，可以写成已上线吗？','只有迭代计划和测试记录时，检查右侧原文。48 条样例都通过只能证明测试结果。核对后，保留“确认生产发布回执”。'],
  ['review-2','第二期','新回执改变了哪条结论？','加入第三份材料后重新生成。12 月 23 日的回执能证明版本 0.8.4 已发布。抽测 8 条查询无法替代七天指标，仍需跟进。'],
  ['confirmed','确认导出','一次确认，留下下期的起点','退出并重新打开应用，确认第二份复盘，保留七天指标待办。每次确认都单独保存 Markdown，文末标明来源、版本和行号。'],
  ['memory','项目记忆','让规则只在当前项目生效','将“发布结论以生产发布回执为准”保存为带来源的项目记忆。规则可编辑、可删除，复盘时只装入当前项目的已确认内容。'],
  ['reminders','计划与提醒','何时提醒，何时可以读资料？','给指标核对设置一次提醒。每周自动生成需要单独授权，后台只生成草稿。可以设置静默时段，也可以把当前提醒延后十分钟。'],
  ['setup','首次使用','从自己的模型开始','填写兼容服务的地址、模型和密钥即可使用。也可以跳过，在本机摘录资料、保存记忆和创建提醒。图中为填写前的空白配置。'],
];
const esc=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const tabs=slides.map((s,i)=>'<button type="button" data-slide="'+i+'" aria-pressed="'+(!i)+'">'+s[1]+'</button>').join('');
const pages=slides.map(([file,label,title,desc],i)=>{
  const img=fs.readFileSync(path.join(dir,file+'.png'));
  if(img.readUInt32BE(0)!==0x89504e47)throw Error('Invalid screenshot');
  return '<article '+(i?'hidden':'')+'><div class="text"><div><small>0'+(i+1)+' / 0'+slides.length+'　·　'+label+'</small><h1>'+title+'</h1></div><p>'+desc+'</p></div><a href="#screen" class="zoom" aria-label="放大'+label+'截图"><img src="data:image/png;base64,'+img.toString('base64')+'" alt="'+label+'的 Aster 桌面截图"></a></article>';
}).join('');
const outputs=[1,2].map(i=>{
  const content=fs.readFileSync(path.join(dir,'第'+i+'期复盘.md'),'utf8');
  if(/sk-[A-Za-z0-9_-]{12,}/.test(content))throw Error('Unexpected content');
  return '<details><summary>第 '+i+' 期 · 查看确认后导出的 Markdown</summary><pre>'+esc(content)+'</pre></details>';
}).join('');
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
<title>Aster · 从测试通过到发布确认</title>
<style>
*{box-sizing:border-box}body{margin:auto;padding:24px 4vw 50px;color:#162e34;background:#f5f7f5;font:15px/1.72 "Segoe UI","Microsoft YaHei",sans-serif;max-width:1330px}header,nav,.text,.foot{display:flex;align-items:center;justify-content:space-between;gap:15px}header{border-bottom:1px solid #d8e2df;padding-bottom:17px}strong{font-size:24px;letter-spacing:-.6px}strong b{display:inline-grid;place-items:center;background:#5148a2;color:#fff;border-radius:11px;height:36px;width:36px;margin-right:9px}span,small{color:#50726d}nav{justify-content:flex-start;gap:6px;flex-wrap:wrap;margin-top:22px}button{border:1px solid #d6e1dd;cursor:pointer;padding:8px 16px;border-radius:50px;background:#fff;color:#24453f;font:inherit}button:hover{background:#e0ece6}button[aria-pressed=true]{background:#195e54;color:white;border-color:#195e54}.text{align-items:flex-end;margin:27px auto 20px}.text>div{flex:1}small{color:#167366;letter-spacing:1px;font-weight:600}h1{letter-spacing:-1px;font-size:clamp(23px,2.4vw,33px);margin:3px 0 0;line-height:1.34}p{margin:0;max-width:47%;color:#3f5558}.zoom{display:block;max-width:100%;cursor:zoom-in}img{display:block;width:100%;border:1px solid #dde5e2;border-radius:16px;box-shadow:0 14px 36px #102b3410}.foot{margin:20px 0 28px}.foot button{min-width:72px}.foot span{font-size:13px;text-align:center}details{padding:14px 0;border-top:1px solid #d8e2df}summary{cursor:pointer;font-weight:600}pre{font:14px/1.8 Consolas,"Microsoft YaHei",monospace;white-space:pre-wrap;color:#263943}dialog{background:#fff;max-height:96vh;max-width:98vw;border:none;border-radius:14px;padding:9px;cursor:zoom-out}dialog img{width:auto;max-width:94vw;max-height:91vh}dialog::backdrop{background:#102126d9}footer{color:#617671;font-size:13px;margin-top:24px}
@media(max-width:780px){.text{display:block}.text p{max-width:100%;margin-top:10px}.foot span{font-size:12px}nav button{padding:6px 12px}header span{font-size:12px}.foot{gap:6px}body{font-size:14px}strong{font-size:22px}}
@media print{nav,.foot,dialog{display:none}article[hidden],article{display:block;break-after:page}.text{margin-top:12px}img{max-height:72vh;object-fit:contain}}
</style></head>
<body><header><strong><b>✳</b>Aster</strong><span>个人研发项目桌面 Agent　/　星图搜索</span></header>
<nav aria-label="场景选择">${tabs}</nav><main aria-live="polite">${pages}</main>
<div class="foot"><button id="prev">上一个</button><span>使用方向键切换 · 点击截图放大 · ${run.live?'DeepSeek 在线复盘':'本机离线摘录'}实拍</span><button id="next">下一个</button></div>
${outputs}<footer>基于网易有道 LobsterAI 二次开发 · Windows 桌面实测 · 脱敏模拟项目，两期回放由验收脚本操作确认。图中业务指标只属于样例。</footer>
<dialog aria-label="截图放大预览"><img alt="当前页放大截图"></dialog>
<script>
const views=Array.from(document.querySelectorAll('article')),tabs=Array.from(document.querySelectorAll('[data-slide]')),modal=document.querySelector('dialog');
let index=0;
function go(i){index=(i+views.length)%views.length;views.forEach((v,j)=>{v.hidden=j!==index;tabs[j].setAttribute('aria-pressed',String(j===index))})}
tabs.forEach((t,i)=>t.onclick=()=>go(i));document.getElementById('prev').onclick=()=>go(index-1);document.getElementById('next').onclick=()=>go(index+1);
document.querySelectorAll('.zoom').forEach(a=>a.onclick=e=>{e.preventDefault();modal.querySelector('img').src=a.querySelector('img').src;modal.showModal()});modal.onclick=()=>modal.close();
document.addEventListener('keydown',e=>{if(modal.open)return;if(e.key==='ArrowRight')go(index+1);if(e.key==='ArrowLeft')go(index-1)});
</script></body></html>`;
fs.writeFileSync(path.join(docs,'演示.html'),html);
console.log('Built portable Aster gallery with '+slides.length+' screenshots and two exports.');
