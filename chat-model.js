'use strict';
// 连接只保存 URL/Key；模型在输入区按当前会话、当前成员分别选择。
const chatCatalogs=new Map();
let claudeLocal={available:false,models:[]};
const isClaudeTransport=provider=>provider==='anthropic'&&state.settings.anthropicTransport==='claude-code';
const isCodexTransport=provider=>provider==='openai'&&state.settings.openaiTransport==='codex';
if(!state.settings.codexSetupVersion){state.settings.openaiTransport='codex';state.settings.codexSetupVersion=1;persist();}
let renderingModels=false;
let savingConnections=false,catalogGeneration=0;
const catalogKey=(provider,base)=>provider+'\n'+base+(isCodexTransport(provider)?'\ncodex':isClaudeTransport(provider)?'\nclaude-code':'');
const providerBase=id=>state.settings[id+'Base']||platformDefinitions[id]?.base||'';
// 一个 Agent 对应一个厂商；聚合接口返回的其他品牌模型不混入选择列表。
function modelFamily(id){
  const value=String(id).toLowerCase();
  if(/(?:^|[/.:_-])claude/.test(value))return 'anthropic';
  if(/(?:^|[/.:_-])(?:qwen|qwq)/.test(value))return 'qwen';
  if(/(?:^|[/.:_-])deepseek/.test(value))return 'deepseek';
  if(/(?:^|[/.:_-])(?:gpt|chatgpt|codex|o\d)(?:[-_.:/\d]|$)/.test(value))return 'openai';
  return '';
}
function modelBelongs(id,provider,allowAlias=false){if(isClaudeTransport(provider))return claudeLocal.models?.some(m=>m.id===id)||false;const family=modelFamily(id);return family?family===provider:allowAlias;}
function normalizeWorkbench(){
  if(state.settings.chatLayoutVersion===2)return;
  const presets=[['anthropic','Claude'],['openai','ChatGPT'],['qwen','千问'],['deepseek','DeepSeek']];
  const members=[];
  for(const [provider,name] of presets){
    let a=state.agents.find(a=>a.provider===provider);
    if(!a){a={id:uid(),name,provider,model:'',avatar:'brand:'+(provider==='anthropic'?'claude':provider),role:'你是'+name+'协作助手，负责分析目标、完成任务，并通过 @成员名称与伙伴协作。',temperature:.7,tools:{files:false,code:false,web:false},platformPreset:provider};state.agents.push(a);}
    a.name=name;a.workbenchProvider=provider;members.push(a.id);
    let c=state.chats.find(c=>c.type==='direct'&&c.members[0]===a.id);
    if(!c){c={id:uid(),name,type:'direct',members:[a.id],messages:[],createdAt:Date.now(),updatedAt:Date.now()};state.chats.push(c);}
    c.name=name;c.archived=false;c.sidebarOrder=members.length;
  }
  let group=state.chats.find(c=>c.type==='group'&&c.name==='今天争取不加班')||state.chats.find(c=>c.type==='group');
  if(!group){group={id:uid(),name:'今天争取不加班',type:'group',members:[],messages:[],createdAt:Date.now(),updatedAt:Date.now()};state.chats.push(group);}
  group.members=[...new Set([...group.members,...members])];group.archived=false;group.sidebarOrder=0;
  // 旧示例群只收起，不删除消息；搜索原群名仍能打开。
  for(const c of state.chats)if(c.id!==group.id&&c.type==='group'&&['产品备忘录','周末去哪儿'].includes(c.name))c.archived=true;
  for(const c of state.chats)for(const [id,route] of Object.entries(c.modelOverrides||{})){
    const a=agent(id);if(a&&!isClaudeTransport(a.provider)&&(route.provider!==a.provider||!modelBelongs(route.model,a.provider,true)))c.modelOverrides[id]={provider:a.provider,model:modelBelongs(a.model,a.provider,true)?a.model:''};
  }
  if(chat()?.archived)state.active=group.id;
  state.settings.chatLayoutVersion=2;persist();
}
normalizeWorkbench();
function currentModelTarget(){
  const c=chat();if(!c)return null;
  const id=c.members.includes(c.modelTarget)?c.modelTarget:c.members[0];
  const a=effectiveAgent(c,id);return a?{c,id,a}:null;
}
function modelChoiceGroups(target){
  const {a}=target,entry=chatCatalogs.get(catalogKey(a.provider,providerBase(a.provider)));
  const seen=new Set(),groups=[];
  const add=(label,models)=>{
    const items=[];
    for(const m of models||[]){const item=typeof m==='string'?{id:m,name:m}:m;if(!item?.id||seen.has(item.id)||!modelBelongs(item.id,a.provider,label!=='接口返回的模型'))continue;seen.add(item.id);items.push(item);}
    if(items.length)groups.push({label,items});
  };
  if(isClaudeTransport(a.provider)){return [{label:'本机 Claude Code · DeepSeek（实际模型）',items:claudeLocal.models||[]}];}
  if(isCodexTransport(a.provider)){add('本机 Codex 模型目录',entry?.models);return groups;}
  add('接口返回的模型',entry?.models);
  add('手动添加的模型',state.settings.manualModels?.[a.provider]);
  if(a.model)add(target.c.modelOverrides?.[target.id]?'本会话当前模型':'Agent 默认模型（可切换）',[a.model]);
  add('常用模型 ID（待验证）',platformDefinitions[a.provider]?.models);
  return groups;
}
function modelOptionHTML(groups){return groups.map(group=>`<optgroup label="${esc(group.label)}">${group.items.map(m=>`<option value="${esc('model:'+m.id)}">${esc(m.name&&m.name!==m.id?m.name+' · '+m.id:m.id)}</option>`).join('')}</optgroup>`).join('');}
function applyChatModel(provider,model){
  const t=currentModelTarget();if(!t)return;
  if(provider!==agent(t.id).provider)return toast('此会话只使用对应厂商的模型',true);
  if(model&&!modelBelongs(model,provider,true))return toast('请选择此 Agent 对应厂商的模型',true);
  const field=isClaudeTransport(provider)?'claudeModelOverrides':isCodexTransport(provider)?'codexModelOverrides':'modelOverrides';
  t.c[field]={...(t.c[field]||{}),[t.id]:{provider,model}};
  persist();renderList();renderChatModelBar();
}
function renderChatModelBar(){
  if(renderingModels)return;renderingModels=true;
  try{
    let bar=$('#chat-model-bar');
    if(!bar){bar=document.createElement('div');bar.id='chat-model-bar';bar.className='chat-model-bar';$('.composer').prepend(bar);}
    const target=currentModelTarget();
    if(!target){bar.hidden=true;return;}bar.hidden=false;
    const {c,id,a}=target,key=catalogKey(a.provider,providerBase(a.provider)),entry=chatCatalogs.get(key),configured=isClaudeTransport(a.provider)||isCodexTransport(a.provider)||!!desktopInfo.secrets[a.provider];
    const status=entry?.status==='loading'?'读取模型中…':entry?.error?'列表未读取，可手动添加':!configured?'未配置 API Key':entry?.models?'已读取 '+entry.models.length+' 个模型':'Key 已保存';
    bar.innerHTML=`${c.type==='group'?`<label class="model-target-label">成员 <select id="chat-model-agent" aria-label="选择群成员模型">${c.members.map(agent).filter(Boolean).map(member=>`<option value="${esc(member.id)}" ${member.id===id?'selected':''}>${esc(member.name)}</option>`).join('')}</select></label>`:'<span class="model-target-label">本会话模型</span>'}<select id="chat-model-provider" aria-label="选择模型连接" title="先在设置中保存此连接的 URL 和 API Key">${platformIds.map(provider=>`<option value="${provider}" ${a.provider===provider?'selected':''}>${esc(platformName(provider))}</option>`).join('')}</select><select id="chat-model-select" aria-label="选择聊天模型" title="只影响当前会话，下一条消息生效"><option value="">请选择模型</option>${modelOptionHTML(modelChoiceGroups(target))}<option value="__manual__">＋ 手动填写模型 ID…</option></select><button class="model-mini-btn" data-action="chat-model-refresh" title="从当前接口读取模型列表" aria-label="刷新模型列表" ${entry?.status==='loading'?'disabled':''}>↻</button><button class="model-mini-btn" data-action="chat-model-manual" title="手动添加模型 ID" aria-label="手动添加模型">＋</button><button class="model-mini-btn" data-action="chat-model-config" title="配置 URL 和 API Key" aria-label="配置模型连接">${icon('settings')}</button><select id="chat-model-mode" aria-label="运行模式" title="API 模式才会调用真实模型"><option value="demo" ${state.settings.mode==='demo'?'selected':''}>模拟</option><option value="api" ${state.settings.mode==='api'?'selected':''}>API</option></select><span class="model-connection-status ${configured?'configured':''}" title="${esc(entry?.error||'模型列表只用于发现，实际可调用性以平台权限为准；修改只影响本会话。')}">${esc(status)}</span>`;
    $('#chat-model-select').value=a.model?'model:'+a.model:'';
    $('#chat-model-agent')?.addEventListener('change',e=>{c.modelTarget=e.target.value;persist();renderChatModelBar();});
    const providerSelect=$('#chat-model-provider');
    providerSelect.innerHTML=`<option value="${esc(a.provider)}">${esc(platformName(a.provider))}</option>`;
    providerSelect.disabled=true;providerSelect.title='厂商与当前 Agent 对应，仅切换该厂商的模型';
    $('#chat-model-select').onchange=e=>{
      if(e.target.value==='__manual__'){renderChatModelBar();return manualChatModel();}
      const value=e.target.value.startsWith('model:')?e.target.value.slice(6):'';
      applyChatModel(a.provider,value);
      if(value){toast('本会话已选择 '+value+'，下一条消息生效');$('#input').focus();}
    };
    $('#chat-model-mode').onchange=e=>{state.settings.mode=e.target.value;persist();applySettings();toast(state.settings.mode==='api'?'已切换到 API 模式，发送时使用所选模型':'已切换到离线模拟模式');};
    if(configured&&!entry&&!savingConnections)queueMicrotask(()=>loadChatModels(a.provider,false).catch(()=>{}));
  }finally{renderingModels=false;}
}
async function loadChatModels(provider,force=true){
  if(savingConnections)return;
  const generation=catalogGeneration;
  const base=providerBase(provider),key=catalogKey(provider,base),prior=chatCatalogs.get(key);
  if(prior?.status==='loading')return;
  if(!isClaudeTransport(provider)&&!isCodexTransport(provider)&&!desktopInfo.secrets[provider]){
    if(force)toast('请先保存 '+platformName(provider)+' 的 URL 和 API Key',true);
    return;
  }
  chatCatalogs.set(key,{...prior,status:'loading'});renderChatModelBar();
  try{
    const result=isClaudeTransport(provider)?await desktop.claudeCodeStatus():isCodexTransport(provider)?await desktop.codexModels({force}):await desktop.listModels({provider,base,force});
    if(generation!==catalogGeneration)return result;
    chatCatalogs.set(key,{...result,status:'ready'});
    if(isCodexTransport(provider)){
      const preferred=result.models.find(m=>m.isDefault)||result.models[0];
      if(preferred)for(const c of state.chats)for(const id of c.members){if(agent(id)?.provider==='openai'&&!c.codexModelOverrides?.[id]?.model){c.codexModelOverrides={...(c.codexModelOverrides||{}),[id]:{provider:'openai',model:preferred.id}};}}
      persist();
    }
    renderChatModelBar();
    if(force)toast(result.models.length?'已读取 '+result.models.length+' 个模型，请在聊天中选择':'接口返回空列表，可手动填写模型 ID');
    return result;
  }catch(e){
    if(generation!==catalogGeneration)throw e;
    chatCatalogs.set(key,{...prior,status:'error',error:e.message});renderChatModelBar();
    if(force)toast(e.message,true);
    throw e;
  }
}
function manualChatModel(){
  const t=currentModelTarget();if(!t)return;
  if(isCodexTransport(t.a.provider))return toast('本机 Codex 请从读取到的模型目录选择，点击 ↻ 可刷新',true);
  const chatId=t.c.id,agentId=t.id,provider=t.a.provider;
  openModal('添加聊天模型',`<div class="native-status">${esc(platformName(provider))} · ${esc(t.c.name)} · ${esc(t.a.name)}<br>只影响此会话，不修改其他会话或 Agent 角色。</div>${field('模型 ID','<input id="manual-chat-model-id" maxlength="200" placeholder="填写当前接口支持的准确模型 ID">')}${field('显示名称（可选）','<input id="manual-chat-model-name" maxlength="100" placeholder="留空使用模型 ID">')}`,
    '<button class="btn" data-action="close-modal">取消</button><button class="btn primary" id="save-manual-chat-model">添加并选择</button>');
  $('#save-manual-chat-model').onclick=()=>{
    const id=$('#manual-chat-model-id').value.trim(),name=$('#manual-chat-model-name').value.trim()||id;
    if(!id||/[\r\n\0]/.test(id))return toast('请填写有效的模型 ID',true);
    if(!modelBelongs(id,provider,true))return toast('该模型属于其他厂商，请在对应 Agent 的会话里选择',true);
    const c=chatBy(chatId);if(!c?.members.includes(agentId))return toast('原会话或成员已变更，请重新选择',true);
    const map=state.settings.manualModels||{};
    state.settings.manualModels={...map,[provider]:[...(map[provider]||[]).filter(m=>m.id!==id),{id,name}]};
    c.modelOverrides={...(c.modelOverrides||{}),[agentId]:{provider,model:id}};
    persist();closeModal();renderList();renderChatModelBar();toast('已选择 '+id);$('#input').focus();
  };
}
const renderBeforeModels=renderMessages;
renderMessages=function(scroll=true){renderBeforeModels(scroll);renderChatModelBar();};
const sendBeforeModels=send;
send=function(){
  const c=chat(),text=$('#input').value;
  if(c&&state.settings.mode==='api'&&state.settings.autoReply){
    let targets=c.type==='direct'?c.members.map(agent).filter(Boolean):mentionAgents(c,text);
    if(c.type==='group'&&!targets.length)targets=mentionAgents(c,text,false);
    if(c.type==='group'&&!targets.length&&state.settings.unmentioned)targets=c.members.map(agent).filter(Boolean);
    for(const target of targets){
      const a=effectiveAgent(c,target.id);
      if(!a.model?.trim()){c.modelTarget=a.id;renderChatModelBar();return toast('请先为 '+a.name+' 选择聊天模型，输入已保留',true);}
      if(!isClaudeTransport(a.provider)&&!isCodexTransport(a.provider)&&!desktopInfo.secrets[a.provider]){c.modelTarget=a.id;renderChatModelBar();return toast('请先配置 '+platformName(a.provider)+' 的 URL 和 API Key，输入已保留',true);}
    }
  }
  sendBeforeModels();
};
actions.send=()=>send();
actions['chat-model-refresh']=()=>{const t=currentModelTarget();if(t)return loadChatModels(t.a.provider,true);};
actions['chat-model-manual']=manualChatModel;
actions['chat-model-config']=()=>{const t=currentModelTarget();if(t)activeAPIProvider=t.a.provider;settings('api');};
desktop.onInfo(()=>renderChatModelBar());

// 设置页只配置连接，不再要求填写模型，也不会用生成请求“测试” URL/Key。
nativeAPISettings=function(){
  const sections=platformIds.map(id=>{
    const def=platformDefinitions[id],configured=desktopInfo.secrets[id];
    return `<section class="platform-config" data-platform="${id}" ${id!==activeAPIProvider?'hidden':''}>`+
      '<div class="native-status">先保存 URL 和 API Key，再回到聊天输入区选择模型。模型列表读取不会发起聊天生成请求。</div>'+
      field(def.name+' API Key'+`<span class="key-state">${configured?'已加密保存':'未配置'}</span>`,`<div class="key-row"><input type="password" id="native-${id}-key" autocomplete="off" placeholder="${configured?'留空保持已有密钥':'填写 API Key'}"><button class="btn small" data-action="native-clear-key" data-provider="${id}">移除密钥</button></div>`)+
      field('Base URL',`<input id="native-${id}-base" value="${esc(providerBase(id))}" placeholder="${esc(def.base)}">`)+
      (id==='qwen'?'<div class="help">千问的 URL、Key、地域和业务空间须相互匹配，也可以使用你提供的兼容平台地址。</div>':'')+
      `<div class="native-project-actions"><button class="btn small" data-action="provider-models" data-provider="${id}">保存并读取模型列表</button><button class="btn small" data-action="provider-agent" data-provider="${id}">创建${esc(def.name.split('（')[0])} Agent 并聊天</button><button class="btn small" data-action="provider-console" data-provider="${id}">官方控制台</button><button class="btn small" data-action="provider-docs" data-provider="${id}">接入文档</button></div></section>`;
  }).join('');
  openModal('设置',field('API 连接',`<select id="native-provider-select">${platformIds.map(id=>`<option value="${id}" ${id===activeAPIProvider?'selected':''}>${esc(platformName(id))}${desktopInfo.secrets[id]?' · 已配密钥':''}</option>`).join('')}</select>`)+sections,
    '<button class="btn" data-action="close-modal">关闭</button><button class="btn primary" id="save-native-api">保存 URL 和 API Key</button>',true);
  nativeTabs('api');$('.native-tabs').insertAdjacentHTML('beforeend','<button data-action="settings-tab" data-tab="usage">用量与额度</button>');
  $('#native-provider-select').onchange=e=>{activeAPIProvider=e.target.value;$$('.platform-config').forEach(el=>el.hidden=el.dataset.platform!==activeAPIProvider);};
  $('#save-native-api').onclick=async()=>{
    const button=$('#save-native-api');button.disabled=true;
    try{await savePlatformFields();closeModal();renderChatModelBar();toast('连接已保存，请在聊天输入区选择模型');}
    catch(e){toast(e.message,true);if(button.isConnected)button.disabled=false;}
  };
};
savePlatformFields=async function(){
  const values={},update={};
  for(const id of platformIds){
    const base=$(`#native-${id}-base`).value.trim();apiURL(base,id==='anthropic'?'messages':'chat/completions');
    update[id+'Base']=base;update[id+'Key']='';
    const key=$(`#native-${id}-key`).value.trim();if(key)values[id]=key;
  }
  const changed=Object.keys(values).length||platformIds.some(id=>providerBase(id)!==update[id+'Base']);
  if(changed)for(const id of [...jobs.keys()])stopJob(id,false);
  savingConnections=true;catalogGeneration++;
  try{
    if(Object.keys(values).length)desktopInfo.secrets=await desktop.saveSecrets(values);
    Object.assign(state.settings,update);chatCatalogs.clear();persist();return update;
  }finally{savingConnections=false;renderChatModelBar();}
};
createPlatformAgent=async function(provider){
  if($('#save-native-api'))await savePlatformFields();
  const def=platformDefinitions[provider];
  let a=state.agents.find(a=>a.platformPreset===provider);
  if(!a){
    const name=provider==='qwen'?'千问':def.name;
    const unique=state.agents.some(a=>a.name===name)?name+' '+(state.agents.filter(a=>a.name.startsWith(name)).length+1):name;
    a={id:uid(),name:unique,avatar:'brand:'+(provider==='anthropic'?'claude':provider),avatarStyle:'',role:provider==='deepseek'?'你是资深工程师，负责分析、实现与验证，完成后提供可验收的结果。':'你是协作助手，负责分析目标、提出方案，并通过 @成员名称与伙伴协作。',model:'',provider,platformPreset:provider,temperature:.7,tools:{files:true,code:provider==='deepseek',web:false}};
    state.agents.push(a);
  }
  let c=state.chats.find(c=>c.type==='direct'&&c.members[0]===a.id);
  if(!c){c={id:uid(),name:a.name,type:'direct',members:[a.id],messages:[],createdAt:Date.now(),updatedAt:Date.now()};state.chats.push(c);}
  persist();closeModal();selectChat(c.id);toast('请在输入区选择 '+a.name+' 的模型');
};
actions['provider-models']=async b=>{
  const provider=b.dataset.provider;await savePlatformFields();
  const result=await loadChatModels(provider,true);
  if(result)toast('连接可读取模型列表；返回聊天即可选择模型');
};
// API 配置中的旧生成测试入口已移除，避免尚未选择模型就产生 Token 消耗。
delete actions['provider-test'];
// Agent 编辑只设角色、能力与默认连接；具体模型留给聊天输入区。
const editorBeforeChatModels=editAgent;
editAgent=function(id){
  editorBeforeChatModels(id);
  const original=agent(id),provider=original?.provider||currentModelTarget()?.a.provider||'openai';
  $('#agent-model').closest('.field').classList.add('legacy-model-field');
  $('#custom-model-fields').classList.add('legacy-model-field');
  $('#agent-model').value='custom';$('#custom-model').value=original?.model||'';$('#agent-provider').value=provider;
  const fieldNode=document.createElement('div');fieldNode.className='field';
  fieldNode.innerHTML='<label>默认 API 连接</label><select id="agent-default-connection">'+platformIds.map(key=>`<option value="${key}" ${key===provider?'selected':''}>${esc(platformName(key))}</option>`).join('')+'</select><small>具体模型在聊天输入区选择；不修改已配置的其他会话模型。</small>';
  $('#agent-model').closest('.field').before(fieldNode);
  if(original?.workbenchProvider){$('#agent-default-connection').disabled=true;$('#agent-default-connection').title='此品牌 Agent 固定使用对应厂商的连接';}
  $('#agent-default-connection').onchange=e=>{
    const next=e.target.value;
    $('#agent-provider').value=next;$('#custom-model').value=original?.provider===next?original.model:'';
    $('#agent-provider').dispatchEvent(new Event('change'));
  };
  $('#agent-provider').dispatchEvent(new Event('change'));
};
render();
