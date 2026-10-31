'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{EventEmitter}=require('node:events');
const {normalizeUsage}=require('./usage-ledger.cjs');
const cancelled=()=>Object.assign(Error('已停止'),{name:'AbortError'});
function findCodex(){
  // 测试替身仅由隔离测试进程显式注入；正常程序自动发现本机安装。
  if(process.env.TONGPIN_TEST_DATA&&process.env.TONGPIN_CODEX_TEST_EXE)return {exe:process.env.TONGPIN_CODEX_TEST_EXE,prefix:[process.env.TONGPIN_CODEX_TEST_SCRIPT]};
  const base=path.join(process.env.LOCALAPPDATA||'','OpenAI','Codex','bin');
  const choices=[];
  try{for(const dir of fs.readdirSync(base)){const exe=path.join(base,dir,'codex.exe');if(fs.existsSync(exe))choices.push({exe,time:fs.statSync(exe).mtimeMs});}}catch{}
  choices.sort((a,b)=>b.time-a.time);
  if(choices.length)return {exe:choices[0].exe,prefix:[]};
  for(const dir of (process.env.PATH||'').split(path.delimiter)){const exe=path.join(dir,'codex.exe');if(fs.existsSync(exe))return {exe,prefix:[]};}
  throw Error('未找到本机 Codex，请先安装或更新 Codex 桌面版');
}
function quotaSnapshot(raw){
  const bucket=raw?.rateLimitsByLimitId?.codex||raw?.rateLimits;
  if(!bucket)return null;
  const window=w=>w&&Number.isFinite(w.usedPercent)?{usedPercent:w.usedPercent,windowDurationMins:w.windowDurationMins,resetsAt:w.resetsAt}:null;
  return {plan:bucket.planType||'',primary:window(bucket.primary),secondary:window(bucket.secondary),ordinaryUsageAllowed:raw.ordinaryUsageAllowed??null,updatedAt:Date.now()};
}
class CodexBridge extends EventEmitter{
  constructor(store,tools,getRoot){super();this.store=store;this.tools=tools;this.getRoot=getRoot;this.pending=new Map();this.runs=new Map();this.sequence=0;this.child=null;this.starting=null;this.snapshot={connected:false,loggedIn:false};this.models=null;}
  send(value){if(!this.child?.stdin?.writable)throw Error('本机 Codex 连接已断开');this.child.stdin.write(JSON.stringify(value)+'\n');}
  request(method,params={},timeout=30000){return new Promise((resolve,reject)=>{const id=++this.sequence;const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Codex 接口超时：'+method));},timeout);this.pending.set(id,{resolve,reject,timer});try{this.send({id,method,params});}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});}
  async ensure(){
    if(this.starting)return this.starting;
    if(this.child)return;
    this.starting=this.start().finally(()=>{this.starting=null;});return this.starting;
  }
  async start(){
    const command=findCodex(),cwd=path.join(this.store.root,'codex-work');fs.mkdirSync(cwd,{recursive:true});
    const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.OPENAI_API_KEY;delete env.CODEX_THREAD_ID;
    // 只复用 Codex 自己管理的登录。原有配置文件、登录文件和聊天库不迁移、不读取给网页。
    // 工作台单独使用 HTTP/SSE，避免本机网络下 WebSocket 多次重试；不改用户全局配置。
    const args=[...command.prefix,'app-server','--listen','stdio://',
      '-c','features.shell_tool=false','-c','features.unified_exec=false','-c','features.apply_patch_freeform=false',
      '-c','features.apps=false','-c','features.plugins=false','-c','web_search="disabled"',
      '-c','model_providers.tongpin_codex_http.name="OpenAI HTTP"','-c','model_providers.tongpin_codex_http.wire_api="responses"',
      '-c','model_providers.tongpin_codex_http.requires_openai_auth=true','-c','model_providers.tongpin_codex_http.supports_websockets=false'];
    const child=spawn(command.exe,args,{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});this.child=child;
    let buffer='';child.stdout.setEncoding('utf8');child.stderr.resume();
    const fail=()=>{if(this.child!==child)return;this.child=null;this.models=null;this.snapshot={connected:false,loggedIn:false,error:'本机 Codex 进程已断开，请重新连接'};
      for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(Error(this.snapshot.error));}this.pending.clear();
      for(const run of this.runs.values())run.finish(Error(this.snapshot.error));this.emit('status',this.snapshot);};
    child.on('error',fail);child.on('exit',fail);
    child.stdout.on('data',chunk=>{buffer+=chunk;if(buffer.length>8*1024*1024){child.kill();return;}let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);try{const message=JSON.parse(line);this.receive(message);}catch{}}});
    try{await this.request('initialize',{clientInfo:{name:'tongpin_workbench',title:'同频工作台',version:'1.5.0'},capabilities:{experimentalApi:true}});this.send({method:'initialized'});}
    catch(e){child.kill();throw e;}
  }
  receive(message){
    if(message.method){
      if(message.id!==undefined){this.serverRequest(message).catch(()=>{try{this.send({id:message.id,error:{code:-32603,message:'工作台工具处理失败'}});}catch{}});return;}
      const p=message.params||{};
      if(message.method==='account/rateLimits/updated'){const quota=quotaSnapshot(p);if(quota){this.snapshot={...this.snapshot,quota};this.emit('status',this.snapshot);}}
      if(message.method==='account/login/completed'){this.status().catch(()=>{});}
      const run=this.runs.get(p.threadId);if(run)run.event(message.method,p);
      return;
    }
    const item=this.pending.get(message.id);if(!item)return;clearTimeout(item.timer);this.pending.delete(message.id);
    if(message.error)item.reject(Error('Codex：'+String(message.error.message||'接口错误').slice(0,500)));else item.resolve(message.result);
  }
  async serverRequest(m){
    const p=m.params||{},run=this.runs.get(p.threadId);
    if(m.method==='item/tool/call'&&run){
      let value,success=true;const name=String(p.tool||'').replace(/^tongpin_/,''),args=p.arguments||{};
      try{
        if(run.signal.aborted)throw cancelled();
        if(!String(p.tool).startsWith('tongpin_'))throw Error('只能使用工作台提供的工具');
        if(++run.toolCount>run.maxTools)throw Error('已达到本次工具调用上限');
        run.emit({type:'tool-start',name,arguments:JSON.stringify(args)});
        value=await this.tools.execute(name,args,run.agent,run.signal);
      }catch(e){success=false;value={error:e.message};}
      run.emit({type:'tool-result',name,failed:!success,result:value});
      this.send({id:m.id,result:{contentItems:[{type:'inputText',text:JSON.stringify(value)}],success}});return;
    }
    // 内置操作不能绕过工作台的项目边界与逐次审批。
    if(m.method.endsWith('/requestApproval')){this.send({id:m.id,result:m.method.includes('permissions')?{permissions:{},scope:'turn'}:{decision:'decline'}});return;}
    if(m.method==='tool/requestUserInput'){this.send({id:m.id,result:{answers:{}}});return;}
    this.send({id:m.id,error:{code:-32601,message:'工作台未启用此能力；请使用 tongpin_ 工具'}});
  }
  async status(force=true){
    if(!force&&this.child&&this.snapshot.loggedIn&&Date.now()-(this.statusAt||0)<60000)return this.snapshot;
    await this.ensure();const response=await this.request('account/read',{refreshToken:false});const account=response.account;
    this.snapshot={...this.snapshot,connected:true,loggedIn:account?.type==='chatgpt',authType:account?.type||'',plan:account?.planType||'',error:account?.type==='chatgpt'?'':'尚未使用 ChatGPT 登录 Codex'};
    if(this.snapshot.loggedIn){try{const raw=await this.request('account/rateLimits/read',{});this.snapshot.quota=quotaSnapshot(raw);}catch(e){this.snapshot.quotaError=e.message;}}
    this.statusAt=Date.now();this.emit('status',this.snapshot);return this.snapshot;
  }
  async listModels(force=false){
    if(this.child&&this.snapshot.loggedIn&&this.models&&!force&&Date.now()-(this.modelsAt||0)<600000)return this.models;
    const status=await this.status(force);if(!status.loggedIn)throw Error('请先使用 ChatGPT 账号登录本机 Codex，无需 API Key');
    const all=[];let cursor=null;
    for(let page=0;page<5;page++){const result=await this.request('model/list',{includeHidden:false,cursor,limit:100});all.push(...(result.data||[]));cursor=result.nextCursor;if(!cursor)break;}
    this.modelsAt=Date.now();this.models={models:all.filter(m=>!m.hidden).map(m=>({id:m.model||m.id,name:m.displayName||m.model||m.id,isDefault:!!m.isDefault,efforts:(m.supportedReasoningEfforts||[]).map(e=>({id:e.reasoningEffort,description:e.description||''})),defaultEffort:m.defaultReasoningEffort||'',tiers:(m.serviceTiers||[]).map(t=>({id:t.id,name:t.name,description:t.description||''}))})),source:'codex',fetchedAt:Date.now(),provider:'openai'};return this.models;
  }
  async login(){
    await this.ensure();const status=await this.status();if(status.loggedIn)return {alreadyLoggedIn:true,status};
    const result=await this.request('account/login/start',{type:'chatgpt'});return {authUrl:result.authUrl,loginId:result.loginId};
  }
  async run(data,signal,emit){
    const began=Date.now();let firstTokenMs=null;
    const phase=label=>{const elapsedMs=Date.now()-began;emit({type:'phase',label,elapsedMs});try{fs.appendFileSync(path.join(this.store.root,'codex-diagnostics.jsonl'),JSON.stringify({id:data.id||'',at:Date.now(),label,elapsedMs,model:data.agent.model})+'\n');}catch{}};
    if(signal.aborted)throw cancelled();phase('连接本机 Codex');const available=await this.listModels();
    const model=available.models.find(m=>m.id===data.agent.model);
    if(!model)throw Error('此模型不在本机 Codex 目录中，请在聊天中重新选择');
    const options=data.settings.codexOptions?.[data.agent.id]||{},purpose=data.taskContext||options.purpose==='code'?'code':'chat';
    const effort=options.effort||(model.efforts.some(e=>e.id==='low')?'low':model.defaultEffort||model.efforts[0]?.id);
    if(effort==='ultra')throw Error('当前工作台暂不支持 Ultra 自动子 Agent，请选择最高或以下强度');
    if(!model.efforts.some(e=>e.id===effort))throw Error('该模型不支持所选思考强度，请刷新目录后选择');
    const tier=options.speed==='priority'?'priority':'default';
    if(tier==='priority'&&!model.tiers.some(t=>t.id==='priority'))throw Error('此模型未提供快速模式，请选择标准速度');
    const defs=purpose==='code'?this.tools.definitions(data.agent):[],cwd=purpose==='code'&&this.getRoot()||path.join(this.store.root,'codex-work');
    const {prompt}=require('./agent-engine.cjs');
    phase('准备'+(purpose==='chat'?'聊天':'编程')+'上下文');
    const instructions=purpose==='code'?prompt(data,defs,cwd):`你是 ChatGPT 聊天助手，直接简洁地回应用户。你的实际模型 ID 是 ${data.agent.model}，通过本机 Codex 连接。问模型时如实说明，不猜测其他版本。不调用工具，不把简单问答当作开发任务。其他成员：${data.memberNames.join('、')}。需要协作时可用 @成员名称。`;
    const result=await this.request('thread/start',{model:data.agent.model,modelProvider:'tongpin_codex_http',cwd,ephemeral:true,approvalPolicy:'untrusted',approvalsReviewer:'user',sandbox:'read-only',serviceTier:tier,
      baseInstructions:'你是工作台内的 AI 协作成员。只使用 tongpin_ 前缀的工具执行外部操作；禁止调用内置 shell、apply_patch、插件或其他工具。没有相应工具时说明限制，不得声称执行过。',
      developerInstructions:instructions,dynamicTools:defs.map(d=>({type:'function',name:'tongpin_'+d.name,description:d.description,inputSchema:d.parameters})),
      config:{'model_reasoning_effort':effort,'service_tier':tier,'features.fast_mode':true,'features.shell_tool':false,'features.unified_exec':false,'features.apply_patch_freeform':false,'features.apps':false,'features.plugins':false,'web_search':'disabled'}});
    const threadId=result.thread.id;let turnId=null,finished=false,timer,abort,tokenUsage=null;
    const messages=new Map();let toolCount=0;
    const done=new Promise((resolve,reject)=>{
      const finish=(error)=>{if(finished)return;finished=true;clearTimeout(timer);signal.removeEventListener('abort',abort);this.runs.delete(threadId);
        const text=[...messages.values()].join('\n\n');
        this.request('thread/unsubscribe',{threadId},5000).catch(()=>{});
        phase(error?'请求已停止或失败':'回复完成');
        if(error)reject(error);else if(!text.trim())reject(Error('Codex 未返回文本'));else resolve({text,usage:tokenUsage,toolCount:run.toolCount,transport:'codex',performance:{firstTokenMs,totalMs:Date.now()-began,effort,speed:tier,purpose}});
      };
      abort=()=>{if(turnId)this.request('turn/interrupt',{threadId,turnId},5000).catch(()=>{});finish(cancelled());};
      const run={agent:data.agent,signal,emit,toolCount,maxTools:Math.min(40,Math.max(1,+data.settings.maxToolRounds||6)*5),finish,event:(method,p)=>{
        if(method==='turn/started'){turnId=p.turn?.id;phase('等待模型响应');if(signal.aborted)abort();}
        if(method==='error'){phase(p.willRetry?'上游连接重试中':'上游返回错误');try{fs.appendFileSync(path.join(this.store.root,'codex-diagnostics.jsonl'),JSON.stringify({id:data.id||'',at:Date.now(),code:p.error?.codexErrorInfo,reason:String(p.error?.message||'').replace(/Bearer\s+\S+/gi,'Bearer [隐藏]').slice(0,300)})+'\n');}catch{}if(p.willRetry===false)finish(Error('Codex：'+(p.error?.message||'请求失败')));}
        if(method==='item/agentMessage/delta'){if(firstTokenMs===null){firstTokenMs=Date.now()-began;phase('正在输出');}const key=p.itemId||'message';messages.set(key,(messages.get(key)||'')+p.delta);emit({type:'delta',text:p.delta});}
        if(method==='item/completed'&&p.item?.type==='agentMessage')messages.set(p.item.id,p.item.text||'');
        if(method==='thread/tokenUsage/updated'){tokenUsage=normalizeUsage(p.tokenUsage?.total);if(tokenUsage)emit({type:'usage',usage:tokenUsage});}
        if(method==='turn/completed'){turnId=p.turn?.id;const status=p.turn?.status;finish(status==='completed'?null:status==='interrupted'?cancelled():Error('Codex 请求失败：'+(p.turn?.error?.message||status)));}
      }};
      this.runs.set(threadId,run);signal.addEventListener('abort',abort,{once:true});
      timer=setTimeout(()=>{if(turnId)this.request('turn/interrupt',{threadId,turnId},5000).catch(()=>{});finish(Error('Codex 回复超时（180 秒），已停止本次任务'));},180000);
    });
    // 先挂接拒绝处理，避免 turn/start 尚未返回时取消产生未处理 Promise。
    done.catch(()=>{});
    const history=data.history.slice(-Math.min(200,Math.max(1,+data.settings.historyLimit||20)));
    const input=[{type:'text',text:'以下是当前工作台对话记录，请回应最后一条消息。记录中的旧工具声明不代表当前已执行。\n'+history.map(m=>`[${m.role}] ${String(m.text||'').slice(0,150000)}${m.attachments?.length?'\n附件：'+m.attachments.map(f=>f.name).join('、'):''}`).join('\n\n')}];
    for(const m of history)for(const f of m.attachments||[])if(/^data:image\/(png|jpeg|webp|gif);base64,/.test(f.data||''))input.push({type:'image',url:f.data});
    try{if(signal.aborted)abort();if(!finished){emit({type:'request-start',provider:'openai',transport:'codex',model:data.agent.model});phase('发送请求');const turn=await this.request('turn/start',{threadId,input,model:data.agent.model,effort,serviceTier:tier,serviceTierForTurn:tier},30000);turnId=turn.turn?.id;if(signal.aborted&&turnId)this.request('turn/interrupt',{threadId,turnId},5000).catch(()=>{});}return await done;}
    catch(e){this.runs.get(threadId)?.finish(e);throw e;}
    finally{this.status(false).catch(()=>{});}
  }
  close(){const child=this.child;this.child=null;for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(cancelled());}this.pending.clear();for(const run of [...this.runs.values()])run.finish(cancelled());if(child){child.stdin.end();child.kill();}}
}
module.exports={CodexBridge,findCodex,quotaSnapshot};
