'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {PROVIDERS}=require('./providers.cjs');

function baseURL(value,provider){
  const u=new URL(value);
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('请填写无查询参数的 HTTP(S) Base URL');
  let p=u.pathname;
  while(p.endsWith('/'))p=p.slice(0,-1);
  for(const suffix of ['/chat/completions','/messages','/models'])if(p.endsWith(suffix))p=p.slice(0,-suffix.length);
  if(!p&&['api.openai.com','api.anthropic.com'].includes(u.hostname))p='/v1';
  u.pathname=p||'/';return u;
}
function listEndpoints(value,provider){
  const base=baseURL(value,provider),generic=new URL(base.toString());
  generic.pathname=base.pathname.replace(/\/$/,'')+'/models';
  const host=base.hostname;
  if(provider==='qwen'&&(/^(?:dashscope(?:-intl)?|cn-hongkong\.dashscope)\.aliyuncs\.com$/.test(host)||host.endsWith('.maas.aliyuncs.com'))){
    const native=new URL(base.origin+'/api/v1/models');
    native.searchParams.set('page_size','100');native.searchParams.set('page_no','1');native.searchParams.set('capabilities','TG');
    return [native,generic];
  }
  return [generic];
}
function readModels(json){
  const rows=Array.isArray(json)?json:Array.isArray(json.data)?json.data:json.output?.models||json.data?.models||json.models||json.items;
  if(!Array.isArray(rows))throw Error('接口没有返回可识别的模型列表，可以在聊天里手动添加模型 ID');
  const unique=new Map();
  for(const row of rows){
    const id=typeof row==='string'?row:row?.id||row?.model||row?.model_id||row?.model_name;
    if(typeof id!=='string'||!id.trim()||id.length>200||/[\r\n\0]/.test(id))continue;
    const label=typeof row==='object'&&(row.display_name||row.name)||id;
    unique.set(id,{id,name:String(label).slice(0,160)});
  }
  return [...unique.values()];
}
async function boundedJSON(response){
  let size=0;const parts=[];
  for await(const part of response.body){size+=part.length;if(size>2*1024*1024)throw Error('模型列表响应超过 2 MB');parts.push(part);}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

class ModelCatalog{
  constructor(store,vault){
    this.store=store;this.vault=vault;this.inflight=new Map();
    try{const saved=store.read('model-catalog.json',{version:1,providers:{}});this.cache=saved.version===1&&saved.providers?saved:{version:1,providers:{}};}
    catch{this.cache={version:1,providers:{}};}
  }
  keyVersion(){try{return fs.statSync(path.join(this.store.root,'secrets.json')).mtimeMs;}catch{return 0;}}
  invalidate(providers){for(const id of providers)delete this.cache.providers[id];this.store.write('model-catalog.json',this.cache);}
  async get({provider,base,force=false}){
    if(!Object.hasOwn(PROVIDERS,provider))throw Error('未知模型服务商');
    const key=this.vault.keys[provider];if(!key)throw Error('请先在 API 配置中保存 '+PROVIDERS[provider].name+' 的 Key');
    const normalized=baseURL(base||PROVIDERS[provider].base,provider).toString();
    const cached=this.cache.providers[provider],keyVersion=this.keyVersion();
    if(!force&&cached?.base===normalized&&cached.keyVersion===keyVersion&&Date.now()-cached.fetchedAt<10*60*1000)return {...cached,cached:true};
    const jobKey=provider+'\n'+normalized+'\n'+keyVersion;
    if(this.inflight.has(jobKey))return this.inflight.get(jobKey);
    const task=this.fetch(provider,normalized,key,keyVersion).finally(()=>this.inflight.delete(jobKey));
    this.inflight.set(jobKey,task);return task;
  }
  async fetch(provider,base,key,keyVersion){
    const headers=provider==='anthropic'?{'x-api-key':key,'anthropic-version':'2023-06-01'}:{Authorization:'Bearer '+key};
    let lastError;
    for(const initial of listEndpoints(base,provider)){
      let url=initial,all=[],truncated=false;
      try{
        for(let page=0;page<5;page++){
          const response=await fetch(url,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});
          if(response.status>=300&&response.status<400)throw Error('模型列表地址发生跳转，请把确认后的地址填写为 Base URL');
          if(!response.ok){
            const labels={401:'API Key 无效或地域不匹配',403:'当前 Key 无模型列表访问权限',404:'此接口不支持查询模型列表',429:'模型列表查询被限流'};
            const error=Error((labels[response.status]||'模型列表读取失败')+'（'+response.status+'）');error.status=response.status;throw error;
          }
          const json=await boundedJSON(response);
          if(json.success===false||json.error)throw Error('平台返回了模型列表错误，请检查 URL、Key 和地域');
          const batch=readModels(json),ids=new Set(all.map(m=>m.id));
          const additions=batch.filter(m=>!ids.has(m.id));all.push(...additions);
          if(all.length>=500){all=all.slice(0,500);truncated=true;break;}
          if(!additions.length)break;
          const total=Number(json.output?.total),hasNext=Number.isFinite(total)&&all.length<total;
          if(url.pathname==='/api/v1/models'&&hasNext){
            url=new URL(url);url.searchParams.set('page_no',String(page+2));if(page===4)truncated=true;continue;
          }
          if(provider==='anthropic'&&json.has_more&&json.last_id){
            url=new URL(url);url.searchParams.set('after_id',json.last_id);if(page===4)truncated=true;continue;
          }
          break;
        }
        const result={provider,base,models:all,fetchedAt:Date.now(),keyVersion,source:'api',truncated,cached:false};
        if(this.keyVersion()===keyVersion){this.cache.providers[provider]=result;this.store.write('model-catalog.json',this.cache);}
        return result;
      }catch(e){
        lastError=e;
        // 认证失败不换地址重试，避免把有效 Key 错误发送到其他地方。
        if([401,403,429].includes(e.status))break;
      }
    }
    throw Error((lastError?.message||'无法获取模型列表')+'；仍可在聊天中手动填写模型 ID');
  }
}
module.exports={ModelCatalog,listEndpoints,readModels,baseURL};
