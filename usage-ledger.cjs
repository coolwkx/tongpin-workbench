'use strict';
const {randomUUID}=require('node:crypto');
const finite=value=>Number.isFinite(value)&&value>=0?value:null;

// 估算只用于客户端未上报计量时的参考，不能当作真实账单或剩余额度。
function estimateTokens(text){
  const value=String(text||'');
  const cjk=[...value].filter(c=>/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/u.test(c)).length;
  return Math.ceil(cjk+(value.length-cjk)/4);
}
function normalizeUsage(raw,provider='openai'){
  if(!raw||typeof raw!=='object')return null;
  const input=finite(raw.prompt_tokens)??finite(raw.input_tokens)??finite(raw.inputTokens);
  const output=finite(raw.completion_tokens)??finite(raw.output_tokens)??finite(raw.outputTokens);
  const cached=finite(raw.prompt_tokens_details?.cached_tokens)??finite(raw.prompt_cache_hit_tokens)??finite(raw.cache_read_input_tokens)??finite(raw.cachedInputTokens);
  const adjusted=provider==='anthropic'&&input!==null?input+(finite(raw.cache_read_input_tokens)||0)+(finite(raw.cache_creation_input_tokens)||0):input;
  const total=finite(raw.total_tokens)??finite(raw.totalTokens)??(adjusted!==null&&output!==null?adjusted+output:null);
  if(input===null&&output===null&&total===null)return null;
  return {input:adjusted,output,total,cached,source:'provider',partial:adjusted===null||output===null};
}
function mergeUsage(previous,next){
  if(!previous)return next;if(!next)return previous;
  const result={source:'provider'};
  for(const key of ['input','output','total','cached'])result[key]=next[key]===null?previous[key]:next[key];
  if(result.input!==null&&result.output!==null)result.total=result.input+result.output;
  result.partial=result.input===null||result.output===null;
  return result;
}
function addUsage(left,right){
  if(!left)return right;if(!right)return left;
  const result={source:'provider',partial:!!left.partial||!!right.partial};
  for(const key of ['input','output','total','cached'])result[key]=left[key]===null&&right[key]===null?null:(left[key]||0)+(right[key]||0);
  return result;
}

class UsageLedger{
  constructor(store){this.store=store;this.data=store.read('usage.json',{version:1,records:[],accounts:{}});this.running=new Map();}
  start(data){
    if(!data||typeof data.id!=='string'||this.running.has(data.id)||this.data.records.some(r=>r.id===data.id))throw Error('用量请求编号重复或无效');
    this.running.set(data.id,{id:data.id,agentId:data.agentId,agentName:data.agentName,chatId:data.chatId||'',provider:data.provider||'',model:data.model||'',
      mode:data.mode||'api',startedAt:Date.now(),inputEstimate:estimateTokens(data.prompt),outputEstimate:0,usage:null,networkStarted:false,status:'running'});
  }
  progress(id,{usage,text,networkStarted}={}){const r=this.running.get(id);if(!r)return;if(usage)r.usage=usage;if(networkStarted)r.networkStarted=true;if(typeof text==='string')r.outputEstimate=estimateTokens(text);}
  finish(id,status='success',text=''){
    const r=this.running.get(id);if(!r)return;
    this.running.delete(id);r.status=status;r.finishedAt=Date.now();r.outputEstimate=estimateTokens(text);
    this.data.records.push(r);this.store.write('usage.json',this.data);
    return r;
  }
  recordDemo(data){const id=data.id||randomUUID();this.start({...data,id,mode:'demo'});this.finish(id,'demo',data.reply||'');}
  summary(){
    const agents={};
    for(const r of [...this.data.records,...this.running.values()]){
      const a=agents[r.agentId]??={agentId:r.agentId,requests:0,success:0,failed:0,pending:0,demo:0,measuredRequests:0,unreportedRequests:0,
        actualInput:0,actualOutput:0,actualTotal:0,estimatedInput:0,estimatedOutput:0,partial:false,lastAt:null};
      a.lastAt=Math.max(a.lastAt||0,r.finishedAt||r.startedAt);
      if(r.mode==='demo'){a.demo++;continue;}
      a.requests++;
      if(r.status==='success')a.success++;else if(r.status==='running')a.pending++;else a.failed++;
      if(r.usage){a.measuredRequests++;a.actualInput+=r.usage.input||0;a.actualOutput+=r.usage.output||0;a.actualTotal+=r.usage.total??((r.usage.input||0)+(r.usage.output||0));a.partial ||=r.usage.partial;}
      else if(r.networkStarted){a.unreportedRequests++;a.estimatedInput+=r.inputEstimate;a.estimatedOutput+=r.outputEstimate;}
    }
    return {version:1,agents,accounts:this.data.accounts,updatedAt:Date.now(),estimateMethod:'中文字符约 1 Token，其他文本约 4 字符/Token；不含图片和客户端隐藏上下文'};
  }
  setAccount(id,value){
    if(typeof id!=='string'||id.length>100)throw Error('账户标识无效');
    const quota=String(value.quota||'').trim(),balance=String(value.balance||'').trim();
    if(quota.length>200||balance.length>100)throw Error('额度描述过长');
    this.data.accounts[id]={quota:quota||null,balance:balance||null,source:'manual',updatedAt:Date.now()};
    this.store.write('usage.json',this.data);return this.summary();
  }
  providerAccount(id,value){
    this.data.accounts[id]={...value,source:'provider',updatedAt:Date.now()};this.store.write('usage.json',this.data);
  }
  records(agentId){return this.data.records.filter(r=>!agentId||r.agentId===agentId).slice(-150).reverse();}
}
module.exports={UsageLedger,estimateTokens,normalizeUsage,mergeUsage,addUsage};
