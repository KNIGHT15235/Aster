// Small deterministic engineering checks. These fixtures are intentionally
// public and are not a held-out data set or a model benchmark.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readSource, retrieveEvidence } from '../src/main/aster/evidence.ts';

const root = path.resolve(import.meta.dirname,'..');
const folder = path.join(root,'examples','星图搜索');
const docs = readdirSync(folder).sort().map(file=>readSource(folder,file));
const prompts = [
  ['发布门槛',0], ['查询解析修复',0], ['下周发布计划',0],
  ['中英文混合检索样例',1], ['48 条固定样例',1], ['项目 API 索引重建',1],
  ['0.8.4 版本',2], ['发布后抽测',2], ['没有回滚',2], ['七天无结果查询比例',2],
];
const results=prompts.map(([question,target])=>{
  const hits=retrieveEvidence(docs,question,2);
  const rank=hits.findIndex(hit=>hit.path===docs[target].path)+1;
  const positions=hits.every(hit=>readFileSync(path.join(folder,hit.path),'utf8').split(/\r?\n/).slice(hit.start-1,hit.end).join('\n').includes(hit.text));
  return {question,expected:docs[target].path,top:hits[0]?.path,rank,positions};
});
const result={samples:results.length,top1:results.filter(x=>x.rank===1).length,top2:results.filter(x=>x.rank>0).length,
  validRanges:results.filter(x=>x.positions).length,results};
mkdirSync(path.join(root,'docs'),{recursive:true});
writeFileSync(path.join(root,'docs','retrieval-results.json'),JSON.stringify(result,null,2)+'\n');
console.log('Samples %d, top1 %d, top2 %d, matching line ranges %d',result.samples,result.top1,result.top2,result.validRanges);
if(result.validRanges!==result.samples || !result.top1)process.exitCode=1;
