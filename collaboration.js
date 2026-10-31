/* 任务状态只由调度器推进；模型文字不能作为执行证据。 */
(function(scope){
 'use strict';
 const stages=['plan','develop','test','review'];
 const labels={plan:'需求与规划',develop:'开发与产物',test:'测试验证',review:'独立审核'};
 function create(goal,roles){return {id:'task-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),goal,roles:{...roles},status:'running',stage:'plan',createdAt:Date.now(),steps:[],reason:'',attempt:0};}
 function success(e){return !e.failed&&e.result?.approved!==false&&!e.result?.error;}
 function assess(stage,evidence,text){
   const ok=evidence.filter(success);
   if(stage==='plan')return text.trim()?{ok:true}:{ok:false,reason:'没有返回可执行计划'};
   if(stage==='develop')return ok.some(e=>e.name==='propose_file'&&e.result.approved===true)?{ok:true}:{ok:false,reason:'缺少已批准并实际写入的文件；不能仅交付代码片段'};
   if(stage==='test')return ok.some(e=>e.name==='run_command'&&e.result.approved===true&&e.result.exitCode===0&&!e.result.timedOut)&&!evidence.some(e=>e.name==='run_command'&&(!success(e)||e.result.exitCode!==0||e.result.timedOut))?{ok:true}:{ok:false,reason:'测试需要实际执行命令、退出码为 0，且本轮没有失败或超时命令'};
   const verdict=String(text).match(/\[验收:(通过|返工)\]/g)||[];
   return ok.some(e=>e.name==='read_file')&&verdict.length===1&&verdict[0]==='[验收:通过]'?{ok:true}:{ok:false,reason:'审核需实际读取文件，并明确输出唯一的 [验收:通过]；发现问题请输出 [验收:返工]'};
 }
 function finish(task,step){
   task.steps.push(step);task.updatedAt=Date.now();
   if(!step.ok){task.status='blocked';task.reason=step.reason;return;}
   const next=stages[stages.indexOf(task.stage)+1];
   if(next)task.stage=next;else {task.status='done';task.reason='开发产物、命令验证与独立审核均已记录；等待人工验收';}
 }
 const api={stages,labels,create,assess,finish};
 if(typeof module==='object'&&module.exports)module.exports=api;else scope.TaskFlow=api;
})(typeof window!=='undefined'?window:globalThis);
