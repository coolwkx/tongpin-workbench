 'use strict';
const assert=require('node:assert/strict');
const {toolServer}=require('../claude-bridge.cjs');
const {ProjectTools}=require('../tools.cjs');
(async()=>{
 let count=0;const events=[],controller=new AbortController();
 const tools={definitions:()=>[{name:'read_file',description:'read',parameters:{type:'object',properties:{path:{type:'string'}},required:['path']}}],execute:async(name,args)=>{count++;if(name!=='read_file')throw Error('工具未启用');return {path:args.path,text:'fixture'};}};
 const s=await toolServer(tools,{tools:{files:true}},controller.signal,e=>events.push(e),2);
 const call=async(method,params={},token=s.token)=>{const r=await fetch(s.url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});return {status:r.status,data:await r.json()};};
 try{
  assert.equal((await call('initialize',{},'wrong-token')).status,403);console.log('PASS MCP rejects unauthenticated requests');
  assert.equal((await call('initialize')).data.result.serverInfo.name,'tongpin');console.log('PASS MCP initialization');
  assert.equal((await call('tools/list')).data.result.tools[0].name,'read_file');console.log('PASS only declared tools exposed');
  const result=await call('tools/call',{name:'read_file',arguments:{path:'a'}});assert.equal(JSON.parse(result.data.result.content[0].text).text,'fixture');assert(events.some(e=>e.type==='tool-result'&&!e.failed));console.log('PASS actual results emitted as evidence');
  assert((await call('tools/call',{name:'propose_file',arguments:{}})).data.result.isError);console.log('PASS disabled tools rejected');
  assert((await call('tools/call',{name:'read_file',arguments:{path:'a'}})).data.result.isError);assert.equal(count,2);console.log('PASS tool iteration limit enforced');
  controller.abort();assert((await call('tools/list')).data.error);console.log('PASS cancelled runs reject requests');
  const t=new ProjectTools(()=>'.');const defs=t.definitions({readOnlyTask:true,tools:{files:true,code:false}});assert(!defs.some(d=>['propose_file','run_command'].includes(d.name)));console.log('PASS readonly roles cannot expose writes or commands');
 }finally{s.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
