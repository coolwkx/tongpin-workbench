 'use strict';
// 群聊可选择执行模式。角色归属独立于服务商和会话模型，模型切换仍由原有控件处理。
const taskBaseRun=runTask,taskBaseRender=renderRun;
let taskPanelOpen=false;
function taskRoles(c){
 const ids=c.members.filter(id=>agent(id));
 const byProvider=p=>ids.find(id=>agent(id).provider===p);
 const plan=byProvider('qwen')||ids[0],dev=byProvider('openai')||ids.find(id=>id!==plan)||ids[0];
 return {plan,develop:dev,test:byProvider('deepseek')||ids.find(id=>id!==dev)||ids[0],review:byProvider('anthropic')||ids.find(id=>id!==dev)||ids[0],...(c.taskRoles||{})};
}
function taskRefresh(){persist();renderTaskPanel();if(chatBy(state.active))renderRun();}
function renderTaskPanel(){
 document.querySelector('.task-panel')?.remove();
 const c=chatBy(state.active);if(!c||c.type!=='group'||!taskPanelOpen)return;
 const panel=document.createElement('aside');panel.className='task-panel';
 const task=c.agentTask,roles=taskRoles(c),busy=jobs.has(c.id);
 const statuses={running:'执行中',blocked:'已阻塞',done:'待人工验收',accepted:'已验收',stopped:'已停止',interrupted:'上次执行已中断'};
 panel.innerHTML=`<button class="btn small" id="task-close">收起</button><h3>协作任务</h3><label><input id="task-enabled" type="checkbox" ${c.taskEnabled?'checked':''} ${busy?'disabled':''}> 启用项目任务流程</label><p>开启后，群消息按规划 → 开发 → 测试 → 审核执行。普通讨论可关闭。文件修改和命令仍需批准。</p>`+
 TaskFlow.stages.map(s=>`<label>${TaskFlow.labels[s]}<select data-task-role="${s}" ${busy?'disabled':''}>${c.members.map(agent).filter(Boolean).map(a=>`<option value="${esc(a.id)}" ${roles[s]===a.id?'selected':''}>${esc(a.name)} · ${esc(a.provider)}</option>`).join('')}</select></label>`).join('')+
 `<button class="btn small" id="task-tools" ${busy?'disabled':''}>按职责启用工具</button><p>此按钮为开发启用文件、测试启用代码、审核启用文件能力；实际写入与命令仍逐次审批。</p>`+(task?`<div class="task-state">${esc(statuses[task.status]||task.status)} · ${esc(TaskFlow.labels[task.stage])}</div><p class="task-goal">${esc(task.goal)}</p><p>${esc(task.reason||'验收：有实际文件写入、有成功命令验证、审核者读取文件并给出结论。')}</p><button class="btn small" id="task-history">历史任务</button>${!busy&&task.status!=='accepted'?'<button class="btn small" id="task-retry">继续 / 返工</button>':''}${task.status==='done'?'<button class="btn primary small" id="task-accept">人工验收通过</button>':''}`+
 task.steps.map((s,i)=>`<details><summary>${i+1}. ${esc(TaskFlow.labels[s.stage])} · ${esc(agent(s.agentId)?.name||s.agentId)} · ${s.ok?'已通过':'需处理'}</summary><p>${esc(s.reason||'本步骤已记录')}</p><pre>${esc(s.text||'')}</pre>${(s.evidence||[]).map(e=>`<details><summary>${esc(e.name)} · ${e.failed||e.result?.approved===false?'失败 / 拒绝':'已执行'}</summary><pre>${esc(JSON.stringify(e.result,null,2))}</pre></details>`).join('')}</details>`).join(''):'<p>尚无任务。选择项目、分配角色、开启流程，然后在群里发送目标。</p>');
 document.querySelector('main').append(panel);
 $('#task-close').onclick=()=>{taskPanelOpen=false;renderTaskPanel();};
 $('#task-tools').onclick=()=>{for(const stage of TaskFlow.stages){const a=agent(roles[stage]);if(!a)continue;a.tools={...a.tools,files:true,...(stage==='test'?{code:true}:{})};}persist();toast('已为任务角色启用所需工具，操作仍需审批');};
 $('#task-enabled').onchange=e=>{c.taskEnabled=e.target.checked;taskRefresh();};
 panel.querySelectorAll('[data-task-role]').forEach(el=>el.onchange=()=>{c.taskRoles={...taskRoles(c),[el.dataset.taskRole]:el.value};persist();});
 if($('#task-retry'))$('#task-retry').onclick=()=>{c.taskResume=true;c.taskEnabled=true;startTask(c,task.goal,true);};
 if($('#task-accept'))$('#task-accept').onclick=()=>{task.status='accepted';task.acceptedAt=Date.now();taskRefresh();};
 if($('#task-history'))$('#task-history').onclick=()=>openModal('历史任务',(c.taskHistory||[]).map(t=>`<details><summary>${esc(t.goal.slice(0,80))} · ${esc(t.status)}</summary><pre class="approval-code">${esc(JSON.stringify(t,null,2))}</pre></details>`).join('')||'<p>暂无历史任务</p>','<button class="btn" data-action="close-modal">关闭</button>',true);
}
renderRun=function(){taskBaseRender();let b=$('#task-panel-button');if(!b){b=document.createElement('button');b.id='task-panel-button';b.className='task-mini';b.onclick=()=>{taskPanelOpen=!taskPanelOpen;renderTaskPanel();};$('.composer-footer').prepend(b);}const c=chatBy(state.active);b.hidden=c?.type!=='group';b.textContent=c?.agentTask?'协作任务 · '+(c.agentTask.status==='done'?'待验收':TaskFlow.labels[c.agentTask.stage]):'协作任务';renderTaskPanel();};
runTask=async function(c,queue,job){
 if(c.type!=='group'||!c.taskEnabled)return taskBaseRun(c,queue,job);
 let task;
 try{
  if(job.demo)throw Error('项目任务需要真实 API / 本机 Codex 模式；演示不会生成执行证据');
  if(!desktopInfo.workspaceRoot)throw Error('请先通过文件图标选择实际项目目录');
  const roles=taskRoles(c);
  if(TaskFlow.stages.some(s=>!c.members.includes(roles[s])))throw Error('请为四个步骤选择仍在群内的负责人');
  if(roles.develop===roles.review)throw Error('开发和审核必须由不同 Agent 负责');
  task=c.taskResume&&c.agentTask&&c.agentTask.status!=='accepted'?c.agentTask:null;c.taskResume=false;
  if(!task){if(c.agentTask)c.taskHistory=[...(c.taskHistory||[]),c.agentTask].slice(-15);task=c.agentTask=TaskFlow.create(c.goal||c.messages.filter(m=>m.sender==='me').at(-1)?.text||'完成当前目标',roles);}
  else {task.roles=roles;task.status='running';task.reason='';}
  if(task.projectRoot&&task.projectRoot!==desktopInfo.workspaceRoot)throw Error('当前项目目录与原任务不同，请切回原目录或发送新目标创建任务');task.projectRoot=desktopInfo.workspaceRoot;taskPanelOpen=true;taskRefresh();
  while(alive(c,job)&&job.calls<job.max&&task.status==='running'){
   const stage=task.stage,id=task.roles[stage];
   const a=effectiveAgent(c,id,job.modelOverrides);if(!a)throw Error('任务负责人已移除');
   if((stage==='develop'&& !a.tools?.files)||(stage==='test'&&!a.tools?.code)||(stage==='review'&&!a.tools?.files))throw Error('请在 Agent 管理中为 '+a.name+' 开启本步骤需要的文件 / 代码工具');
   job.calls++;job.typing=id;job.label=TaskFlow.labels[stage]+' · '+a.name;job.taskContext={id:task.id,stage,goal:task.goal,steps:task.steps.slice(-6).map(s=>({stage:s.stage,agentId:s.agentId,ok:s.ok,text:s.text.slice(-12000),evidence:s.evidence})),roles:task.roles};
   job.lastEvidence=[];renderRun();
   if(job.calls>1)await sleep(1000,job.controller.signal);
   const text=await apiReply(c,a,job);if(!alive(c,job))return;
   const evidence=job.lastEvidence||[],result=TaskFlow.assess(stage,evidence,text);
   TaskFlow.finish(task,{stage,agentId:id,text,evidence,...result,time:Date.now()});
   // 测试或审核失败只返给开发一次；审批拒绝时停止，不自动换方式重试。
   if(!result.ok&&['test','review'].includes(stage)&&task.attempt<1&&!evidence.some(e=>e.result?.approved===false)){
    task.attempt++;task.status='running';task.stage='develop';task.reason='测试 / 审核未通过，返工一次：'+result.reason;
   }
   job.typing=null;taskRefresh();
  }
  if(task.status==='running'){task.status='blocked';task.reason='已达到协作轮次上限，保留当前步骤和证据，可手动继续';}
 }catch(e){if(task){if(job.taskContext)task.steps.push({stage:task.stage,agentId:task.roles[task.stage],ok:false,reason:e.message,text:'本步骤未正常结束，保留已执行工具记录',evidence:job.lastEvidence||[],time:Date.now()});task.status=e.name==='AbortError'?'stopped':'blocked';task.reason=e.message;}if(e.name!=='AbortError')addMessage(c,'system',e.message,[],{error:true});}
 finally{if(task&&task.status==='running'){task.status='stopped';task.reason='执行已停止，步骤和证据已保留';}delete job.taskContext;taskRefresh();}
};
// 重启不擅自重放命令，保留断点等待继续。
for(const c of state.chats){if(c.agentTask&&(!Array.isArray(c.agentTask.steps)||typeof c.agentTask.goal!=='string'||!TaskFlow.stages.includes(c.agentTask.stage))){delete c.agentTask;}if(c.agentTask?.status==='running'){c.agentTask.status='interrupted';c.agentTask.reason='应用已重启，等待手动继续；不会自动重放写入或命令';}}
renderRun();
