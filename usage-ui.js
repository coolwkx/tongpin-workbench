'use strict';
// 接口计量与客户端/历史文本估算严格分开展示；账户余额由同平台 Agent 共享。
const platformDefinitions=desktopInfo.providers;
const platformIds=Object.keys(platformDefinitions);
let usageSnapshot={agents:{},accounts:{}},activeAPIProvider='qwen';
const countText=n=>Number(n||0).toLocaleString('zh-CN');
const platformName=id=>platformDefinitions[id]?.name||id||'未配置';
const estimatedText=text=>{
  const value=String(text||''),cjk=[...value].filter(c=>/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/u.test(c)).length;
  return Math.ceil(cjk+(value.length-cjk)/4);
};
function historicalEstimate(id){return state.chats.reduce((sum,c)=>sum+c.messages.filter(m=>m.sender===id).reduce((n,m)=>n+estimatedText(m.text),0),0);}
function accountText(provider){
  const account=usageSnapshot.accounts[provider];
  if(!account)return '余额未查询';
  return (account.source==='manual'?'手工记录：':'')+(account.balance||'余额未提供');
}
async function loadUsage(){usageSnapshot=await desktop.usageSummary();updateUsageCards();return usageSnapshot;}
function updateUsageCards(){
  $$('.agent-card').forEach(card=>{
    const edit=card.querySelector('[data-action="edit-agent"]');if(!edit)return;
    const a=agent(edit.dataset.id);if(!a)return;
    const usage=usageSnapshot.agents[a.id];
    let line=card.querySelector('.agent-usage-line');
    if(!line){line=document.createElement('button');line.className='agent-usage-line';line.dataset.action='usage-agent';line.dataset.id=a.id;card.querySelector('.info').append(line);}
    line.textContent=(usage?.measuredRequests?'已计量 '+countText(usage.actualTotal)+' Token':'暂无真实 Token 计量')+' · '+accountText(a.provider);
  });
}
desktop.onUsage(snapshot=>{usageSnapshot=structuredClone(snapshot);updateUsageCards();if($('#usage-panel'))renderUsagePanel($('#usage-panel').dataset.agent||'');});
const priorManageAgents=manageAgents;
manageAgents=function(){priorManageAgents();loadUsage().catch(e=>toast(e.message,true));$('.modal-footer').insertAdjacentHTML('afterbegin','<button class="btn" data-action="usage">用量与额度</button>');};
actions.agents=()=>manageAgents();
const priorSettings=settings;
settings=function(tab='general'){
  if(tab==='usage')return showUsage();
  priorSettings(tab);
  $('.native-tabs')?.insertAdjacentHTML('beforeend','<button data-action="settings-tab" data-tab="usage">用量与额度</button>');
};

// 覆盖旧版三服务商配置页，新增千问与 DeepSeek，所有密钥只交给桌面主进程。
nativeAPISettings=function(){
  const sections=platformIds.map(id=>{
    const def=platformDefinitions[id],configured=desktopInfo.secrets[id];
    const model=state.settings[id+'Model']??def.model;
    const extra=id==='qwen'?'<div class="help">百炼地域必须与 Key 匹配；可填写你的业务空间专属域名，或千问 AI 平台 / Token Plan 提供的兼容地址。</div>':'';
    return `<section class="platform-config" data-platform="${id}" ${id!==activeAPIProvider?'hidden':''}><div class="native-status">${esc(def.note)}</div>`+
      field(def.name+' API Key'+`<span class="key-state">${configured?'已加密保存':'未配置'}</span>`,`<div class="key-row"><input type="password" id="native-${id}-key" autocomplete="off" placeholder="${configured?'留空保持已有密钥':'填写 API Key'}"><button class="btn small" data-action="native-clear-key" data-provider="${id}">移除密钥</button></div>`)+
      field('Base URL',`<input id="native-${id}-base" value="${esc(state.settings[id+'Base']||def.base)}">`)+extra+
      field('模型 ID / 接入点 ID',`<input id="native-${id}-model" value="${esc(model)}" placeholder="填写你账号可调用的准确模型 ID" list="models-${id}"><datalist id="models-${id}">${def.models.map(m=>`<option value="${esc(m)}">`).join('')}</datalist>`)+
      `<div class="native-project-actions"><button class="btn small" data-action="provider-agent" data-provider="${id}">创建${esc(def.name.split('（')[0])} Agent</button><button class="btn small" data-action="provider-test" data-provider="${id}">测试连接</button><button class="btn small" data-action="provider-console" data-provider="${id}">官方控制台</button><button class="btn small" data-action="provider-docs" data-provider="${id}">接入文档</button></div><div class="help">测试连接会发送一条短消息，可能消耗少量 Token；用量会单独记录。</div>`+'</section>';
  }).join('');
  openModal('设置',field('模型服务商',`<select id="native-provider-select">${platformIds.map(id=>`<option value="${id}" ${id===activeAPIProvider?'selected':''}>${esc(platformName(id))}${desktopInfo.secrets[id]?' · 已配密钥':''}</option>`).join('')}</select>`)+sections+
    field('新 Agent 默认模型 ID',`<input id="native-default-model" value="${esc(state.settings.defaultModel)}">`),
    '<button class="btn" data-action="close-modal">关闭</button><button class="btn primary" id="save-native-api">保存 API 配置</button>',true);
  nativeTabs('api');$('.native-tabs').insertAdjacentHTML('beforeend','<button data-action="settings-tab" data-tab="usage">用量与额度</button>');
  $('#native-provider-select').onchange=e=>{activeAPIProvider=e.target.value;$$('.platform-config').forEach(el=>el.hidden=el.dataset.platform!==activeAPIProvider);};
  $('#save-native-api').onclick=async()=>{
    const button=$('#save-native-api');button.disabled=true;
    try{await savePlatformFields();closeModal();toast('API 配置已保存，密钥已加密');}
    catch(e){toast(e.message,true);if(button.isConnected)button.disabled=false;}
  };
};
async function savePlatformFields(){
  const values={},settingsUpdate={};
  for(const id of platformIds){
    const base=$(`#native-${id}-base`).value.trim();apiURL(base,id==='anthropic'?'messages':'chat/completions');
    settingsUpdate[id+'Base']=base;settingsUpdate[id+'Model']=$(`#native-${id}-model`).value.trim();
    settingsUpdate[id+'Key']='';const key=$(`#native-${id}-key`).value.trim();if(key)values[id]=key;
  }
  const model=$('#native-default-model').value.trim();if(!model)throw Error('新 Agent 默认模型 ID 不能为空');
  if(Object.keys(values).length)desktopInfo.secrets=await desktop.saveSecrets(values);
  Object.assign(state.settings,settingsUpdate,{defaultModel:model});persist();
  return settingsUpdate;
}
async function createPlatformAgent(provider){
  if($('#save-native-api'))await savePlatformFields();
  const def=platformDefinitions[provider],model=state.settings[provider+'Model']||def.model;
  if(!model)throw Error('请先填写该平台的实际模型 ID 或接入点 ID');
  const existing=state.agents.find(a=>a.platformPreset===provider);
  if(existing){existing.provider=provider;existing.model=model;persist();closeModal();editAgent(existing.id);return;}
  const name=provider==='qwen'?'千问':def.name;
  const unique=state.agents.some(a=>a.name===name)?name+' '+(state.agents.filter(a=>a.name.startsWith(name)).length+1):name;
  const roles={qwen:'你是需求分析与内容整理专家，负责澄清目标、整理资料并提出可执行的方案。需要其他成员接力时请精确 @成员名称。',deepseek:'你是资深工程师，负责推理分析、代码实现、检查与修复。仅在核验结果后声明任务完成。'};
  const a={id:uid(),name:unique,avatar:'brand:'+(provider==='anthropic'?'claude':provider),avatarStyle:'',role:roles[provider]||'你是协作助手，请根据目标完成任务。',model,provider,platformPreset:provider,temperature:.7,tools:{files:true,code:provider==='deepseek',web:false}};
  state.agents.push(a);persist();closeModal();render();manageAgents();toast(unique+' Agent 已创建，可通过 + 创建单聊或加入群聊');
}
async function testPlatform(provider){
  await savePlatformFields();
  const model=state.settings[provider+'Model'];if(!model)throw Error('请先填写实际模型 ID');
  toast('正在测试连接，请稍候…');
  const id=uid(),def=platformDefinitions[provider];
  await desktop.startAgent({id,chatId:'connection-test',agent:{id:'connection-test:'+provider,name:def.name+'连接测试',provider,model,role:'仅回复“连接成功”，不要调用工具。',temperature:.1,tools:{}},humanName:state.settings.name,memberNames:[state.settings.name,def.name],goal:'测试连接',history:[{role:'user',text:'请只回复：连接成功。',attachments:[]}],settings:{...state.settings,maxToolRounds:1}});
  await loadUsage();toast(def.name+'连接成功，用量已记录');
}

async function showUsage(agentId=''){
  await loadUsage();
  openModal(agentId?'Agent 用量与额度':'用量与额度',`<div id="usage-panel" data-agent="${esc(agentId)}"></div>`,
    '<button class="btn" data-action="usage-refresh">刷新统计</button><button class="btn" data-action="usage-export">导出用量</button><button class="btn primary" data-action="close-modal">关闭</button>',true);
  renderUsagePanel(agentId);
}
function renderUsagePanel(agentId=''){
  const panel=$('#usage-panel');if(!panel)return;
  const testRows=Object.entries(usageSnapshot.agents).filter(([id])=>!agent(id)).map(([id,u])=>({id,name:id.startsWith('connection-test:')?platformName(id.split(':')[1])+'连接测试':id,provider:id.split(':')[1]||'openai',avatar:'🔌'}));
  const list=[...state.agents,...testRows].filter(a=>!agentId||a.id===agentId);
  const rows=list.map(a=>{
    const u=usageSnapshot.agents[a.id],account=usageSnapshot.accounts[a.provider],history=historicalEstimate(a.id);
    const actual=u?.measuredRequests?countText(u.actualTotal)+' Token'+(u.partial?'（部分已上报）':''):'暂无已上报计量';
    const estimate=u?.unreportedRequests?countText(u.estimatedInput+u.estimatedOutput)+' Token（未上报请求估算）':'无待估算调用';
    const actualDetail=u?.measuredRequests?'输入 '+countText(u.actualInput)+' / 输出 '+countText(u.actualOutput):'等待平台上报输入与输出 Token';
    return `<article class="usage-card"> <div class="usage-card-head">${avatarHTML(a)}<span><b>${esc(a.name)}</b><small>${esc(platformName(a.provider))} · ${esc(a.model||'连接测试')}</small></span><button class="btn small" data-action="usage-details" data-id="${esc(a.id)}">明细</button></div><div class="usage-grid"><div><small>已用 Token · 接口计量</small><strong>${esc(actual)}</strong><span>${esc(actualDetail)}</span></div><div><small>未上报的文本估算</small><strong>${esc(estimate)}</strong><span>历史回复文本约 ${countText(history)} Token（估算，非账单）</span></div><div><small>余额 · 同平台账户共享</small><strong>${esc(accountText(a.provider))}</strong><span>${account?(account.source==='provider'?'平台返回':'手工登记')+' · '+new Date(account.updatedAt).toLocaleString('zh-CN'):'不根据 Token 推算真实余额'}</span></div><div><small>剩余额度 / 调用状态</small><strong>${esc(account?.quota||'平台未提供 / 尚未登记')}</strong><span>成功 ${u?.success||0} · 失败/停止 ${u?.failed||0} · 演示 ${u?.demo||0}</span></div></div><div class="native-project-actions">${a.provider==='deepseek'?'<button class="btn small" data-action="balance-refresh" data-provider="deepseek">查询官方余额</button>':''}<button class="btn small" data-action="quota-edit" data-provider="${esc(a.provider)}">登记额度快照</button><button class="btn small" data-action="provider-console" data-provider="${esc(a.provider)}">查看平台账户</button></div></article>`;
  }).join('');
  panel.innerHTML='<div class="native-status">真实 Token 来自模型接口的 usage；未上报时仅显示单独的文本估算。模拟演示不计入真实调用。余额是平台账户快照，同平台的多个 Agent 共享，不是各自独立余额。统计从此版本启用后开始。</div>'+rows+'<div class="help">'+esc(usageSnapshot.estimateMethod)+'</div>';
}
async function showUsageDetails(id){
  const records=await desktop.usageRecords(id);
  openModal('调用明细',records.map(r=>`<div class="usage-detail"><b>${esc(r.agentName||r.agentId)} · ${r.mode==='demo'?'模拟演示':esc(r.status)}</b><small>${new Date(r.finishedAt||r.startedAt).toLocaleString('zh-CN')} · ${esc(r.model)}</small><p>${r.usage?'接口上报 '+countText(r.usage.total??((r.usage.input||0)+(r.usage.output||0)))+' Token':r.mode==='demo'?'演示文本估算 '+countText(r.inputEstimate+r.outputEstimate)+' Token':!r.networkStarted?'未发出模型请求':'文本估算 '+countText(r.inputEstimate+r.outputEstimate)+' Token；无真实计量'}${r.mode==='demo'?' · 不计真实消耗':''}</p></div>`).join('')||'<div class="empty"><b>暂无调用记录</b><p>后续真实调用、连接测试和模拟演示会分开记录。</p></div>',
    '<button class="btn" data-action="usage">返回用量</button>',true);
}
function editQuota(provider){
  const current=usageSnapshot.accounts[provider];
  openModal('登记账户额度快照',`<div class="native-status">${esc(platformName(provider))} · 手工登记只保存你从平台看到的数值，不表示工作台已核验，也不会自动扣减。</div>${field('剩余额度（可留空）',`<input id="manual-quota" maxlength="200" value="${esc(current?.quota||'')}" placeholder="例如：今日剩余 20 次，或套餐剩余 100 万 Token">`)}${field('余额（可留空，注明币种）',`<input id="manual-balance" maxlength="100" value="${esc(current?.balance||'')}" placeholder="例如：CNY 50.00">`)}`,
    '<button class="btn" data-action="usage">取消</button><button class="btn primary" id="save-quota">保存手工快照</button>');
  $('#save-quota').onclick=async()=>{usageSnapshot=await desktop.saveQuota(provider,{quota:$('#manual-quota').value,balance:$('#manual-balance').value});await showUsage();};
}

actions.usage=()=>showUsage();actions['usage-agent']=b=>showUsage(b.dataset.id);
actions['usage-refresh']=()=>showUsage($('#usage-panel')?.dataset.agent||'');
actions['usage-export']=async()=>{if(await desktop.exportUsage())toast('用量记录已导出');};
actions['usage-details']=b=>showUsageDetails(b.dataset.id);
actions['quota-edit']=b=>editQuota(b.dataset.provider);
actions['provider-agent']=b=>createPlatformAgent(b.dataset.provider);
actions['provider-test']=b=>testPlatform(b.dataset.provider);
actions['provider-console']=b=>desktop.providerPage(b.dataset.provider,'console');
actions['provider-docs']=b=>desktop.providerPage(b.dataset.provider,'docs');
actions['balance-refresh']=async b=>{usageSnapshot=await desktop.refreshBalance(b.dataset.provider);if($('#usage-panel'))renderUsagePanel($('#usage-panel').dataset.agent||'');toast('官方余额快照已更新');};

// 避免把新增服务商的密钥写入备份或发回渲染进程上下文。
const priorImport=nativeImport;
nativeImport=async raw=>{
  const data=JSON.parse(raw),keys={};
  for(const id of platformIds){if(data.settings?.[id+'Key'])keys[id]=data.settings[id+'Key'];if(data.settings)data.settings[id+'Key']='';}
  if(Object.keys(keys).length){toast('备份中的密钥不自动导入；请在 API 配置中重新填写');}
  return priorImport(JSON.stringify(data));
};
const priorExport=actions.export;
actions.export=async()=>{for(const id of platformIds)state.settings[id+'Key']='';return priorExport();};
const metricsButton=document.createElement('button');metricsButton.className='icon-btn';metricsButton.dataset.action='usage';metricsButton.title='每个 Agent 的 Token、额度与余额';metricsButton.setAttribute('aria-label','用量与额度');metricsButton.innerHTML=icon('tasks');$('.header-actions').prepend(metricsButton);
loadUsage().catch(e=>toast(e.message,true));
