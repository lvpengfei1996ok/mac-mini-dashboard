'use strict';
const fs=require('node:fs');
const validPower=w=>Number.isFinite(w)&&w>=0&&w<=500;
const pad=n=>String(n).padStart(2,'0');
function day(t){
 const d=new Date(t);
 return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
}
function midnightAfter(t){
 const d=new Date(t);d.setHours(24,0,0,0);return +d;
}

// Integrate successive system watts in real elapsed time. Never fill a sleep,
// restart, clock correction or missing reading with the prior power level.
class PowerBook{
 constructor(file){
  this.file=file;this.days={};this.last=null;this.saved=0;this.error=false;
  if(file&&fs.existsSync(file)){
   const data=JSON.parse(fs.readFileSync(file,'utf8'));
   if(data.version!==1||!data.days)throw Error('Invalid energy history');
   this.days=data.days;
  }
 }
 record(at,watts,mono=at){
  const prev=this.last;
  if(!validPower(watts)){this.last=null;return}
  const key=day(at);
  const row=this.days[key]||(this.days[key]={wh:0,ms:0,peak:0,start:at,end:at});
  if(at<row.end){this.last=null;return}
  row.peak=Math.max(row.peak,watts);
  row.end=at;
  this.last={at,watts,mono};
  const dt=prev?at-prev.at:0;
  if(dt>0&&dt<=35000&&Math.abs(dt-(mono-prev.mono))<1500){
   let a=prev.at,wa=prev.watts;
   while(a<at){
    const b=Math.min(at,midnightAfter(a)),wb=prev.watts+(watts-prev.watts)*(b-prev.at)/dt;
    const r=this.days[day(a)];
    r.wh+=(wa+wb)*0.5*(b-a)/3600000;
    r.ms+=b-a;r.end=b;r.peak=Math.max(r.peak,wa,wb);
    if(day(a)!==key)row.start=b;
    a=b;wa=wb;
   }
  }
  if(!prev||day(prev.at)!==key||at-this.saved>=60000)this.flush(at);
 }
 flush(at=Date.now()){
  if(!this.file)return;
  for(const k of Object.keys(this.days).sort().slice(0,-90))delete this.days[k];
  const tmp=this.file+'.tmp';
  try{
   fs.writeFileSync(tmp,JSON.stringify({version:1,days:this.days}),{mode:0o600});
   fs.renameSync(tmp,this.file);this.saved=at;this.error=false;
  }catch(err){
   if(!this.error)console.error('Cannot save daily energy:',err.code);
   this.error=true;
  }
 }
 today(at){
  const r=this.days[day(at)];
  return {wh:r?.ms?+r.wh.toFixed(4):null,seconds:Math.floor((r?.ms||0)/1000),
   avg:r?.ms?+(r.wh*3600000/r.ms).toFixed(1):null,peak:r?+r.peak.toFixed(1):null,
   ...(this.error?{unsaved:true}:{})};
 }
 history(at=Date.now(),n=7){
  const d=new Date(at);d.setHours(12,0,0,0);
  return Array.from({length:n},()=>{
   const key=day(d),r=this.days[key];
   const item={date:key,...this.today(d),start:r?.start||null,end:r?.end||null};
   d.setDate(d.getDate()-1);return item;
  });
 }
}
module.exports={PowerBook,validPower};
