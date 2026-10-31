'use strict';
// 桌面适配层：保留现有聊天交互，网络、项目工具、密钥和数据由主进程处理。
const desktop = window.tongpin;
let desktopInfo = structuredClone(desktop.bootstrap.info);
let activeApproval = null;
const approvalQueue = [];

function updateDesktopInfo(value) {
  desktopInfo=structuredClone(value);
  const button=$('.nav-col [data-action="files"]');
  button.classList.toggle('project-ready',!!value.workspaceRoot);
  button.title=value.workspaceRoot?'当前项目：'+value.workspaceRoot:'选择项目文件夹 / 文件';
}
desktop.onInfo(updateDesktopInfo);
desktop.onError(message=>toast('桌面保存或运行失败：'+message,true));
updateDesktopInfo(desktopInfo);
if(desktopInfo.warning)setTimeout(()=>toast(desktopInfo.warning,true),500);
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-native]');
  if(button)desktop.windowAction(button.dataset.native);
});

function nativeTabs(tab) {
  const tabs=document.createElement('div');tabs.className='tabs native-tabs';
  tabs.innerHTML=[['general','通用设置'],['api','API 配置'],['collab','协作设置'],['data','数据管理'],['desktop','桌面与项目']]
    .map(([id,text])=>`<button class="${id===tab?'active':''}" data-action="settings-tab" data-tab="${id}">${text}</button>`).join('');
  $('.modal-header').after(tabs);
}
const originalSettings=settings;
settings=function(tab='general') {
  if(tab==='api')return nativeAPISettings();
  if(tab==='desktop')return nativeDesktopSettings();
  originalSettings(tab);
  $('.tabs').remove();nativeTabs(tab);
  if(tab==='data') {
    const toggle=$('#export-keys');if(toggle)toggle.closest('label').remove();
    $('.status-note').innerHTML=`${state.agents.length} 位 Agent · ${state.chats.length} 个会话 · ${state.chats.reduce((n,c)=>n+c.messages.length,0)} 条消息<br>数据保存在 ${esc(desktopInfo.dataDir)}。API Key 单独加密保存，不写入聊天备份。`;
    $('.modal-body').insertAdjacentHTML('beforeend','<div class="subhead">本地存储</div><button class="btn" data-action="native-show-data">打开数据文件夹</button><div class="help">workspace.json 为会话数据，.bak 为最近一个完整快照；secrets.json 为当前 Windows 用户加密后的密钥。</div>');
  }
  if(tab==='collab') {
    $('.modal-body').insertAdjacentHTML('beforeend',field('单个 Agent 的工具迭代上限',`<input id="native-tool-rounds" type="number" min="1" max="8" value="${state.settings.maxToolRounds||6}">`,'一次 Agent 回复可能需要多次读取文件、修改和检查。此上限独立于群聊接力轮次。'));
    const original=$('#save-settings').onclick;
    $('#save-settings').onclick=()=>{const el=$('#native-tool-rounds');if(!el.checkValidity())return el.reportValidity();state.settings.maxToolRounds=+el.value;original();};
  }
};

function nativeAPISettings() {
  const config=[['deepseek','DeepSeek','https://api.deepseek.com'],['openai','OpenAI / 兼容接口','https://api.openai.com/v1'],['anthropic','Anthropic','https://api.anthropic.com/v1']];
  const rows=config.map(([id,title,base])=>{
    const configured=desktopInfo.secrets[id];
    return field(title+`<span class="key-state">${configured?'已保存密钥':'未配置'}</span>`,
      `<div class="key-row"><input type="password" id="native-${id}-key" autocomplete="off" placeholder="${configured?'已加密保存；留空保持不变':'填写 API Key'}"><button class="btn small" data-action="native-clear-key" data-provider="${id}">移除密钥</button></div>`)+
      field(title+' Base URL',`<input id="native-${id}-base" value="${esc(state.settings[id+'Base']||base)}" placeholder="${base}">`);
  }).join('');
  openModal('设置',`<div class="native-status">密钥由 Windows 加密保存在 D 盘。模型请求从本地后端发出。每个 Agent 可以选择独立服务商和实际模型 ID。</div>${rows}${field('新 Agent 默认模型 ID',`<input id="native-default-model" value="${esc(state.settings.defaultModel)}" list="native-models"><datalist id="native-models"><option value="deepseek-flash"><option value="deepseek-v4-pro"><option value="gpt-4o"></datalist>`)}<button class="btn small" data-action="native-deepseek-team">将现有 AI 伙伴统一切换到 DeepSeek Flash</button><div class="help">保留各自角色与名称，只更换服务商和模型。此操作会在确认后生效。</div>`,
    '<button class="btn" data-action="close-modal">关闭</button><button class="btn primary" id="save-native-api">保存 API 配置</button>',true);
  nativeTabs('api');
  $('#save-native-api').onclick=async()=>{
    const button=$('#save-native-api');button.disabled=true;
    try {
      const values={},bases={};
      for(const [id] of config){
        const key=$(`#native-${id}-key`).value.trim();if(key)values[id]=key;
        const base=$(`#native-${id}-base`).value.trim();apiURL(base,id==='anthropic'?'messages':'chat/completions');bases[id+'Base']=base;
      }
      const model=$('#native-default-model').value.trim();if(!model)throw Error('默认模型 ID 不能为空');
      if(Object.keys(values).length)desktopInfo.secrets=await desktop.saveSecrets(values);
      Object.assign(state.settings,bases,{defaultModel:model,openaiKey:'',anthropicKey:'',deepseekKey:''});
      for(const id of [...jobs.keys()])stopJob(id,false);
      persist();closeModal();toast('API 配置已保存，密钥已加密');
    } catch(e){toast(e.message,true);if(button.isConnected)button.disabled=false;}
  };
}

function nativeDesktopSettings() {
  openModal('设置',`<div class="native-about"><img src="assets/app.png" alt=""><span><b>同频工作台</b><small>独立桌面版 ${esc(desktopInfo.version)}</small></span></div>${field('关闭窗口时',`<select id="native-close-behavior"><option value="tray" ${desktopInfo.closeBehavior==='tray'?'selected':''}>收起到系统托盘，继续运行</option><option value="exit" ${desktopInfo.closeBehavior==='exit'?'selected':''}>退出应用</option></select>`)}<div class="native-status"><strong>当前项目</strong><br>${esc(desktopInfo.workspaceRoot||'尚未选择项目文件夹')}<br><strong>数据位置</strong><br>${esc(desktopInfo.dataDir)}</div><div class="native-project-actions"><button class="btn" data-action="native-choose-project">选择项目文件夹</button><button class="btn" data-action="native-show-data">打开数据目录</button></div><div class="help">红点关闭窗口，黄点最小化，绿点最大化/还原；双击托盘图标可重新打开。项目内读取文件可直接进行，Agent 写文件和运行命令按项目审批策略处理，可在自动审批设置中调整。</div>`,
    '<button class="btn" data-action="native-quit">退出应用</button><button class="btn primary" id="save-native-desktop">保存设置</button>',true);
  nativeTabs('desktop');
  $('#save-native-desktop').onclick=async()=>{try{updateDesktopInfo(await desktop.setPreferences({closeBehavior:$('#native-close-behavior').value}));closeModal();toast('桌面设置已保存');}catch(e){toast(e.message,true);}};
}

async function chooseNativeProject() {
  updateDesktopInfo(await desktop.chooseProject());
  if(desktopInfo.workspaceRoot)await showNativeProject();
}
async function showNativeProject(relative='.') {
  if(!desktopInfo.workspaceRoot){
    openModal('项目与文件','<div class="empty">'+icon('folder')+'<b>为 AI 团队选择一个项目</b><p>选择后，伙伴就可以读取项目、提出修改并检查结果。</p></div>',
      '<button class="btn" data-action="native-attachments">聊天附件</button><button class="btn primary" data-action="native-choose-project">选择项目文件夹</button>');return;
  }
  const entries=await desktop.listProject(relative);
  const parent=relative==='.'?null:relative.split('/').slice(0,-1).join('/')||'.';
  const rows=entries.map(f=>{const file=relative==='.'?f.name:relative+'/'+f.name;return `<button class="project-row" data-action="${f.directory?'native-open-directory':'native-open-file'}" data-path="${esc(file)}">${icon(f.directory?'folder':'file')}<span>${esc(f.name)}</span><span class="file-size">${f.link?'链接':f.directory?'文件夹':'文本 / 文件'}</span></button>`;}).join('');
  openModal('项目与文件',`<div class="native-status">${esc(desktopInfo.workspaceRoot)}</div><div class="native-project-actions"><button class="btn small" data-action="native-choose-project">切换项目</button><button class="btn small" data-action="native-show-project">资源管理器打开</button><button class="btn small" data-action="native-attachments">聊天附件</button></div><div class="project-path">${esc(relative)}</div>${parent?`<button class="project-row" data-action="native-open-directory" data-path="${esc(parent)}">↰ 返回上级</button>`:''}${rows||'<p class="help">该目录暂时没有文件。</p>'}`,
    '<button class="btn" data-action="native-terminal">运行命令</button><button class="btn" data-action="close-modal">关闭</button>',true);
}
async function openNativeFile(relative,draft=null) {
  const file=await desktop.readProject(relative);
  openModal(relative,`<div class="help" style="margin:0 0 12px">项目内文本文件 · 保存前会展示修改并等待确认</div><textarea class="native-editor" id="native-file-editor" spellcheck="false">${esc(draft??file.text)}</textarea>`,
    '<button class="btn" data-action="files">返回项目</button><button class="btn primary" id="save-native-file">提交修改</button>',true);
  $('#save-native-file').onclick=async()=>{
    const content=$('#native-file-editor').value;
    try{const result=await desktop.writeProject({path:relative,content,hash:file.hash});await openNativeFile(relative,result.approved?null:content);toast(result.approved?'文件已保存':'已保留编辑草稿，未修改项目文件');}catch(e){toast(e.message,true);}
  };
}
function nativeTerminal() {
  openModal('运行项目命令',`<div class="native-status">运行目录：${esc(desktopInfo.workspaceRoot||'尚未选择项目')}</div>${field('PowerShell 命令','<textarea id="native-command" placeholder="例如：python --version"></textarea>')}<div class="help">执行前会再显示完整命令供你确认。最长运行 60 秒，输出会显示在这里。</div>`,
    '<button class="btn" data-action="files">返回项目</button><button class="btn primary" id="run-native-command">提交执行</button>',true);
  $('#run-native-command').onclick=async()=>{
    const command=$('#native-command').value;
    if(!command.trim())return toast('请输入命令');
    try{const result=await desktop.command(command);openModal('命令运行结果',`<div class="help">退出码：${esc(result.exitCode??'未执行')}${result.timedOut?' · 已超时停止':''}</div><pre class="approval-code">${esc(result.stdout||result.output||'')}${esc(result.stderr?'\n'+result.stderr:'')}</pre>`, '<button class="btn" data-action="files">返回项目</button>',true);}catch(e){toast(e.message,true);}
  };
}

// 并发任务的审批依次排队，避免后一个弹窗覆盖尚未确认的修改。
function processApprovalQueue() {
  if(activeApproval||!approvalQueue.length)return;
  const item=approvalQueue.shift();let settled=false;
  activeApproval=item;
  const content=item.kind==='write'
    ? `<div class="native-status"><strong>${esc(item.path)}</strong> · ${item.existed?'修改已有文件':'创建新文件'}</div><div class="approval-grid"><section><label>修改前</label><pre>${esc(item.before||'（新文件）')}</pre></section><section><label>修改后</label><pre>${esc(item.after)}</pre></section></div>`
    : `<div class="native-status">运行目录：${esc(item.cwd)}<br>命令将以当前 Windows 用户权限执行，最长 60 秒。</div><pre class="approval-code">${esc(item.command)}</pre>`;
  openModal(item.kind==='write'?'确认文件修改':'确认执行命令',content,
    `${item.rememberable?`<label class="help" style="margin-right:auto"><input type="checkbox" id="remember-native-operation"> ${item.kind==='write'?'以后自动批准此项目的普通文件修改':'以后自动批准此项目的相同完整命令'}</label>`:''}<button class="btn" id="reject-native-operation">拒绝</button><button class="btn primary" id="approve-native-operation">${item.kind==='write'?'批准写入':'批准执行'}</button>`,true);
  modalCleanup=()=>{
    if(!settled)desktop.answerApproval(item.id,false);
    activeApproval=null;setTimeout(processApprovalQueue,0);
  };
  const answer=value=>{settled=true;desktop.answerApproval(item.id,value,value&&!!$('#remember-native-operation')?.checked);closeModal();};
  $('#reject-native-operation').onclick=()=>answer(false);
  $('#approve-native-operation').onclick=()=>answer(true);
}
desktop.onApproval(item=>{approvalQueue.push(item);processApprovalQueue();});
desktop.onApprovalDismiss(({id})=>{
  const index=approvalQueue.findIndex(x=>x.id===id);if(index>=0)approvalQueue.splice(index,1);
  if(activeApproval?.id===id){activeApproval=null;closeModal();}
});

async function desktopApiReply(c,a,job) {
  const id=uid();let message=null;
  const abort=()=>desktop.cancelAgent(id);
  job.controller.signal.addEventListener('abort',abort,{once:true});
  const off=desktop.onAgentEvent(event=>{
    if(event.id!==id||!alive(c,job))return;
    if(event.type==='phase'){job.label=a.name+' · '+event.label;if(c.id===state.active)renderRun();}
    if(event.type==='delta'){
      if(!message){job.typing=null;message=addMessage(c,a.id,'',[],{model:a.model,modelProvider:a.provider});}
      message.text+=event.text;updateStream(c,message);
    }
    if(event.type==='tool-start'){
      const labels={list_files:'列出项目文件',read_file:'读取文件',propose_file:'提交文件审批',run_command:'提交命令审批',web_fetch:'读取网页'};
      job.label=a.name+' · '+(labels[event.name]||event.name);if(c.id===state.active)renderRun();
    }
    if(event.type==='tool-result'){
      const r=event.result;
      if(job.taskContext){const compact={...r};for(const key of ['text','stdout','stderr','output'])if(typeof compact[key]==='string')compact[key]=compact[key].slice(-12000);(job.lastEvidence||=[]).push({name:event.name,failed:!!event.failed,result:compact,time:Date.now()});}
      const labels={list_files:'已列出项目文件',read_file:'已读取 '+(r.path||'文件'),propose_file:r.approved?'已写入 '+r.path:'未写入文件',run_command:r.approved?'命令结束，退出码 '+r.exitCode:'未执行命令',web_fetch:'已读取网页'};
      let text=a.name+' · '+(event.failed?'工具失败：'+r.error:labels[event.name]||'工具已完成');
      if(event.name==='run_command'&&r.stdout)text+='\n'+r.stdout.slice(0,600);
      addMessage(c,'system',text,[],{error:event.failed});
    }
  });
  try {
    const result=await desktop.startAgent({id,chatId:c.id,agent:JSON.parse(JSON.stringify(a)),humanName:state.settings.name,
      memberNames:[state.settings.name,...c.members.map(id=>agent(id)?.name).filter(Boolean)],goal:c.goal||'',
      taskContext:job.taskContext||null,history:historyFor(c,a),settings:{...job.config,openaiKey:'',anthropicKey:'',deepseekKey:''}});
    if(!alive(c,job))throw new DOMException('已停止','AbortError');
    if(!message){job.typing=null;message=addMessage(c,a.id,result.text,[],{model:a.model,modelProvider:a.provider});}
    // IPC 的增量事件与 invoke 完成回调可能交错；最终以主进程完整文本收尾。
    message.text=result.text;
    job.lastEvidence=result.evidence||[];
    if(job.taskContext)message.taskId=job.taskContext.id;
    if(result.performance)message.performance=result.performance;
    if(result.actualProvider)message.actualProvider=result.actualProvider;
    if(result.transport)message.transport=result.transport;
    updateStream(c,message);
    persist();renderList();return result.text;
  } catch(e){if(job.controller.signal.aborted)throw new DOMException('已停止','AbortError');throw e;}
  finally{off();job.controller.signal.removeEventListener('abort',abort);}
}

async function nativeImport(raw) {
  try {
    const imported=validate(JSON.parse(raw));
    confirmModal('导入工作台',`将以 ${imported.agents.length} 位 Agent、${imported.chats.length} 个会话替换当前聊天数据。若备份包含密钥，会加密保存到此设备。`,async()=>{
      try{
        const keys={};for(const provider of ['openai','anthropic','deepseek']){if(imported.settings[provider+'Key'])keys[provider]=imported.settings[provider+'Key'];imported.settings[provider+'Key']='';}
        if(Object.keys(keys).length)desktopInfo.secrets=await desktop.saveSecrets(keys);
        for(const id of [...jobs.keys()])stopJob(id,false);
        state=imported;persistenceBlocked=false;draftAttachments.clear();
        const result=desktop.flushState(state);if(!result.ok)throw Error(result.error);
        $('#input').value=state.drafts[state.active]||'';render();renderDrafts();toast('工作台已恢复');
      }catch(e){toast('恢复失败：'+e.message,true);}
    },false);
  } catch(e){toast('备份格式不正确：'+e.message,true);}
}
importData=async file=>{if(file)await nativeImport(await file.text());};
actions.import=async()=>{const raw=await desktop.importFile();if(raw)await nativeImport(raw);};
actions.export=async()=>{
  saveDraft();const copy=JSON.parse(JSON.stringify(state));
  for(const provider of ['openai','anthropic','deepseek'])copy.settings[provider+'Key']='';
  if(await desktop.exportFile(JSON.stringify(copy,null,2)))toast('备份已导出（不含 API 密钥）');
};
actions.files=()=>showNativeProject();
actions['native-attachments']=showFiles;
actions['native-choose-project']=chooseNativeProject;
actions['native-show-data']=()=>desktop.showData();
actions['native-show-project']=()=>desktop.showProject();
actions['native-open-directory']=b=>showNativeProject(b.dataset.path);
actions['native-open-file']=b=>openNativeFile(b.dataset.path);
actions['native-terminal']=nativeTerminal;
actions['native-quit']=()=>desktop.windowAction('quit');
actions['native-clear-key']=b=>{
  const provider=b.dataset.provider;
  confirmModal('移除密钥','确认移除此服务商保存在本设备的 API Key？',async()=>{
    desktopInfo.secrets=await desktop.saveSecrets({[provider]:null});nativeAPISettings();toast('密钥已移除');
  });
};
actions['native-deepseek-team']=()=>confirmModal('切换为 DeepSeek','保留 Claude 和 GPT 等伙伴的角色及名称，将全部现有 Agent 的接口切换到 DeepSeek Flash。',()=>{
  for(const id of [...jobs.keys()])stopJob(id,false);
  state.agents.forEach(a=>{a.provider='deepseek';a.model='deepseek-flash';a.modelLabel='';});
  state.settings.defaultModel='deepseek-flash';persist();render();toast('伙伴已切换到 DeepSeek Flash，请确认已保存 DeepSeek 密钥');
},false);
