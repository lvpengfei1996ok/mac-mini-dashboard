'use strict';
const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const {PowerBook,validPower}=require('./energy');
const {promisify}=require('node:util');
const execFile=promisify(require('node:child_process').execFile);
const chip=/^Apple (M\d+(?: Pro| Max| Ultra)?)$/i.exec(os.cpus()[0]?.model)?.[1]||'';
let native;
try{native=require('./.runtime/sampler.node')}catch{
 if(require.main?.filename===path.join(__dirname,'server.js'))console.warn('Using standalone telemetry commands');
}
const command=async (bin,args=bin.endsWith('netstat')?['-ibn']:[])=>{
 try{
  const {stdout}=await execFile(bin,args,{timeout:1750,env:{LC_ALL:'C'}});
  return stdout;
 }catch{return '';}
};

// BSD ps -c gives the executable name without its arguments. Keep only
// three rows per metric, even for multi-process apps with identical names.
function parseProcesses(text,readerPid){
 const rows=[];
 for(const line of text.split('\n')){
  const match=/^\s*(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(.+)$/.exec(line);
  if(!match)continue;
  const pid=Number(match[1]),cpu=Number(match[2]),rss=Number(match[3]);
  const name=path.basename(match[4].trim()).replace(/[\x00-\x1f\x7f]/g,'').slice(0,64);
  if(!pid||pid===readerPid||!name||!Number.isFinite(cpu)||!Number.isSafeInteger(rss))continue;
  rows.push({pid,name,cpu,rss});
 }
 if(!rows.length)return null;
 const top=key=>rows.filter(r=>r[key]>0).sort((a,b)=>b[key]-a[key]||a.pid-b.pid)
  .slice(0,3).map(r=>({pid:r.pid,name:r.name,value:r[key]}));
 return {cpu:top('cpu'),ram:top('rss')};
}
let nextProcessCheck=0,processValue=null;
async function processLeaders(ms){
 if(ms<nextProcessCheck)return processValue;
 // Schedule on every other 5 s frame, allowing a little timer jitter.
 nextProcessCheck=ms+9500;
 try{
  const read=execFile('/bin/ps',['-A','-c','-o','pid=,pcpu=,rss=,comm='],{timeout:1200,env:{LC_ALL:'C'}});
  const {stdout}=await read;
  processValue=parseProcesses(stdout,read.child.pid);
 }catch{processValue=null}
 return processValue;
}

function parseMemory(text,total){
 const pages={};
 const size=Number(/page size of (\d+) bytes/.exec(text)?.[1]);
 for(const [,label,n] of text.matchAll(/^([^:\n]+):\s*(\d+)/gm))pages[label]=Number(n);
 // Estimate non-file-backed physical memory. Do not count compressed pages twice.
 const used=(pages['Anonymous pages']-pages['Pages purgeable']+pages['Pages wired down']+
   pages['Pages occupied by compressor'])*size;
 return Number.isFinite(used)&&used>=0&&used<=total?used:null;
}

function parseTraffic(text){
 // This Mac mini has built-in Ethernet on en0 and Wi-Fi on en1.
 // Match only link rows, excluding USB, tunnels and duplicate IP address rows.
 const counters={};
 for(const line of text.split('\n')){
  const row=line.trim().split(/\s+/);
  if(!/^en[01]$/.test(row[0])||!/^<Link#/.test(row[2]))continue;
  const down=Number(row[6]),up=Number(row[9]);
  if(Number.isSafeInteger(down)&&Number.isSafeInteger(up))counters[row[0]]={down,up};
 }
 return counters;
}

function cpuTicks(){
 const cpus=os.cpus();
 const perCore=[];
 let idle=0,total=0;
 for(const {times} of cpus){
  const ticks=times.user+times.nice+times.sys+times.irq+times.idle;
  perCore.push([ticks,times.idle]);
  idle+=times.idle;
  total+=ticks;
 }
 return {idle,total,cores:cpus.length,perCore};
}
function breakdown(prev,next,raw){
 const dt=prev?(next.ms-prev.ms)/1000:0;
 const valid=dt>=0.25&&dt<=15;
 const bounded=(x,max)=>Number.isFinite(x)&&x>=0&&x<=max?Math.round(x*10)/10:null;
 const cores=next.cpu.perCore.map(([total,idle],i)=>{
  const old=prev?.cpu.perCore[i];
  if(!valid||!old||old[0]>=total||old[1]>idle)return null;
  return bounded(100*(1-(idle-old[1])/(total-old[0])),100);
 });
 const links=['en0','en1'].map(name=>{
  const cur=next.net[name],old=prev?.net[name];
  if(!valid||!cur||!old||cur.down<old.down||cur.up<old.up)return null;
  return [Math.round((cur.down-old.down)/dt),Math.round((cur.up-old.up)/dt)];
 });
 return {cores,links,renderer:bounded(raw.renderer,100),tiler:bounded(raw.tiler,100),
  wired:bounded(raw.wired/1073741824,1024),compressed:bounded(raw.compressed/1073741824,1024),
  coolest:bounded(raw.coolest,125)};
}
function rates(prev,next){
 const empty={cpu:null,down:null,up:null};
 if(!prev)return empty;
 const seconds=(next.ms-prev.ms)/1000;
 if(seconds<0.25||seconds>15)return empty;
 const elapsed=next.cpu.total-prev.cpu.total,idle=next.cpu.idle-prev.cpu.idle;
 const cpu=elapsed>0&&idle>=0&&idle<=elapsed?Math.round(1000*(1-idle/elapsed))/10:null;
 let down=0,up=0,matched=false;
 for(const [name,current] of Object.entries(next.net)){
  const old=prev.net[name];
  if(!old||current.down<old.down||current.up<old.up)continue;
  matched=true;down+=current.down-old.down;up+=current.up-old.up;
 }
 return {cpu,down:matched?Math.round(down/seconds):null,up:matched?Math.round(up/seconds):null};
}

let nextDiskCheck=0,diskValue=null;
function disk(now){
 if(now<nextDiskCheck)return diskValue;
 nextDiskCheck=now+60000;
 try{
  const {blocks,bavail,bsize}=fs.statfsSync('/System/Volumes/Data');
  diskValue={total:blocks*bsize,available:bavail*bsize};
 }catch{diskValue=null}
 return diskValue;
}

function parseSensors(values){
 if(typeof values==='string')try{values=JSON.parse(values)}catch{values=null}
 function read(key,min,max){
  const n=values?.[key];
  return Number.isFinite(n)&&n>=min&&n<=max?Math.round(n*10)/10:null;
 }
 const count=read('sensorCount',1,30);
 const sensorCount=Number.isInteger(count)?count:0;
 const temp=sensorCount?read('temp',1,125):null;
 const hottest=temp===null?null:read('hottest',temp,125);
 return {gpu:read('gpu',0,100),fan:read('fan',0,15000),temp,hottest,sensorCount};
}

async function collect(total){
 if(native){
  try{
   const raw=await native.sample();
   if(raw.net && Object.keys(raw.net).length && Number.isSafeInteger(raw.used) && raw.used>0 && raw.used<=total)
    return {net:raw.net,used:raw.used,sensors:parseSensors(raw),watts:raw.power,raw};
  }catch{/* Use the original CLI path if native collection is unavailable. */}
 }
 const [vm,traffic,sensors]=await Promise.all([
  command('/usr/bin/vm_stat'),command('/usr/sbin/netstat'),
  command(path.join(__dirname,'.runtime','sensors'))
 ]);
 let raw={};
 try{raw=JSON.parse(sensors)||{}}catch{}
 return {net:parseTraffic(traffic),used:parseMemory(vm,total),sensors:parseSensors(raw),watts:raw.power,raw};
}

let energy=new PowerBook();
function startEnergy(){
 const file=path.join(__dirname,'.runtime','energy.json');
 try{energy=new PowerBook(file)}catch{
  console.error('Daily history unreadable, preserving original file');
  energy.error=true;
 }
 async function idlePower(){
  if(pending||(energy.last&&Date.now()-energy.last.at<11000&&Date.now()>=energy.last.at))return;
  let watts;
  try{
   const r=native?.power?await native.power():JSON.parse(await command(path.join(__dirname,'.runtime','sensors'),['--power']));
   watts=r.power;
  }catch{}
  energy.record(Date.now(),watts,performance.now());
 }
 idlePower();
 setInterval(idlePower,15000).unref();
 const shutdown=()=>{energy.flush();process.exit(0)};
 process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
}
function energyHistory(){return energy.history()}
let previous,latest,pending;
const recent=[];
function recentSamples(){return recent.slice(-13).filter(s=>Date.now()-s.at<65000)}
function trend(key){
 const fields={cpu:['cpu'],gpu:['gpu'],ram:['ram'],fan:['fan'],temp:['temp'],net:['down','up']};
 if(!Object.hasOwn(fields,key))return null;
 const start=Date.now()-3600000;
 return recent.filter(r=>r.at>=start).map(r=>[r.at,...fields[key].map(k=>r[k])]);
}
async function sample(){
 const ms=performance.now(),cpu=cpuTicks(),total=os.totalmem();
 const [{net,used,sensors,watts,raw},processes]=await Promise.all([collect(total),processLeaders(ms)]);
 const snapshot={ms,cpu,net};
 const delta=rates(previous,snapshot);
 const detail=breakdown(previous,snapshot,raw);
 previous=snapshot;
 const at=Date.now();
 energy.record(at,watts,performance.now());
 latest={at,chip,...delta,...sensors,cores:cpu.cores,total,used,detail,processes,
  watts:validPower(watts)?+watts.toFixed(1):null,energy:energy.today(at),
  uptime:Math.floor(os.uptime()),disk:disk(ms)};
 recent.push({at,watts:latest.watts,cpu:latest.cpu,gpu:latest.gpu,ram:used===null?null:Math.round(used/total*1000)/10,
  temp:latest.temp,fan:latest.fan,down:latest.down,up:latest.up});
 while(recent.length>801||recent[0].at<at-3600000)recent.shift();
 return latest;
}
// Coalesce requests and do no work while the panel is sleeping.
async function metrics(){
 if(pending)return pending;
 if(latest&&performance.now()-previous.ms<4500)return latest;
 pending=sample().finally(()=>{pending=null});
 return pending;
}
module.exports={metrics,parseProcesses,parseMemory,parseTraffic,rates,parseSensors,startEnergy,energyHistory,recentSamples,trend,breakdown};
