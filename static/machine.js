// The Mac and landscape views share one authenticated telemetry stream.
(function(){
 'use strict';
 var root=$('machine'),main=document.querySelector('main'),sample=null,history=[],connected=false,historyDate='';
 var tiles=[
  ['cpu','CPU','#86bdff','M5 5h14v14H5z M9 9h6v6H9z M8 2v3m8-3v3M8 19v3m8-3v3M2 8h3m-3 8h3m14-8h3m-3 8h3'],
  ['gpu','GPU','#6fdecf','M2 5h20v13H2z M5 21h12M6 14v-3m4 3V8m4 6v-4m4 4V7'],
  ['ram','内存','#c5a6ff','M2 5h20v13H2zM6 18v3m4-3v3m4-3v3m4-3v3M6 9v5m4-5v5m4-5v5m4-5v5'],
  ['temp','CPU 温度','#ffb078','M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0zm3-4v8m7-11h3m-3 4h2'],
  ['fan','风扇转速','#99ccec','M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 10C2 3 15-2 14 5l-1 3m1 2c8-8 13 5 6 4l-3-1m-3 1c8 8-5 13-4 6l1-3m-1-3c-8 8-13-5-6-4l3 1'],
  ['net','网络','#91dfc1','M7 3v18m-5-5 5 5 5-5m5 5V3m-5 5 5-5 5 5']
 ];
 tiles.forEach(function(t){
  var tile=add($('metricsGrid'),el('button','tile'));
  tile.style.setProperty('--tone',t[2]);
  var title=add(tile,el('span','cardTitle'));
  title.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+t[3]+'"/></svg>'+t[1];
  add(title,el('small')).id='sub'+t[0];
  if(t[0]==='net'){
   var values=add(tile,el('span','netValues'));
   add(values,el('strong','', '—')).id='bigDown';add(values,el('strong','','—')).id='bigUp';
  }else add(tile,el('strong','','—')).id='big'+t[0];
  add(add(tile,el('span','trace')),el('canvas')).id='large'+t[0];
  var foot=add(tile,el('span','cardStats'));
  add(foot,el('span')).id='left'+t[0];add(foot,el('span')).id='right'+t[0];
  tile.onclick=function(){openMetric(t)};
 });
 function clock(){
  var now=new Date();
  put('machineTime',hm(now));
  put('machineDate',(now.getMonth()+1)+'月'+now.getDate()+'日 周'+week[now.getDay()]);
 }
 function fmtEnergy(wh){
  if(!number(wh))return '—';
  if(wh>0&&wh<.1)return '<0.1 Wh';
  return wh<100?wh.toFixed(1)+' Wh':(wh/1000).toFixed(3)+' 度';
 }
 function number(n){return typeof n==='number'&&isFinite(n)}
 function display(id,v){
  var node=$(id);
  if(node.dataset.reading===v)return;
  node.dataset.reading=v;node.textContent='';
  var parts=v.split(' ');node.appendChild(document.createTextNode(parts[0]));
  if(parts[1])add(node,el('small','',parts[1]));
 }
 function speed(n){
  if(!number(n))return '—';
  var i=0;
  while(n>=999.5&&i<3){n/=1000;i++}
  return (n<100&&i?n.toFixed(1):Math.round(n))+' '+['B/s','KB/s','MB/s','GB/s'][i];
 }
 function graph(id,series,colours,floor,rows,windowMs){
  rows=rows||history;windowMs=windowMs||60000;
  var canvas=$(id),w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  var ctx=canvas.getContext('2d');
  if(canvas.width!==w*2||canvas.height!==h*2){canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2)}
  ctx.clearRect(0,0,w,h);
  if(!connected||!rows.length)return;
  var top=floor;
  series.forEach(function(k){rows.forEach(function(row){if(number(row[k]))top=Math.max(top,row[k]*1.1)})});
  var end=rows[rows.length-1].at;
  series.forEach(function(k,index){
   var colour=colours[index],pts=[];
   function draw(){
    if(!pts.length)return;
    var last=pts[pts.length-1];
    ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);
    for(var i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);
    ctx.strokeStyle=colour;ctx.lineWidth=2;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
    ctx.lineTo(last[0],h);ctx.lineTo(pts[0][0],h);ctx.closePath();
    var g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,colour+'55');g.addColorStop(1,colour+'02');
    ctx.fillStyle=g;ctx.fill();
    ctx.beginPath();ctx.arc(last[0],last[1],2.6,0,Math.PI*2);ctx.fillStyle=colour;ctx.fill();pts=[];
   }
   rows.forEach(function(row,i){
    if(i&&row.at-rows[i-1].at>15000)draw();
    if(!number(row[k])){draw();return}
    var x=w-3-Math.min(1,(end-row.at)/windowMs)*(w-6);
    pts.push([x,h-4-(h-8)*row[k]/top]);
   });
   draw();
  });
  return top;
 }
 function span(seconds){
  if(seconds<60)return '不足 1 分钟';
  var h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60;
  return (h?h+' 小时 ':'')+m+' 分钟';
 }
 function processRows(box,rows,key,full){
  var signature=connected?JSON.stringify(rows||null):'offline';
  if(box.dataset.reading===signature)return;
  box.dataset.reading=signature;
  box.textContent='';
  if(!rows||!rows.length){
   add(box,el('span','leaderEmpty',!connected?'等待连接':!rows?'暂时无法读取':'暂无占用'));
   return;
  }
  rows.forEach(function(r,i){
   var line=add(box,el('span','leaderRow'));
   add(line,el('span','rank',String(i+1)));
   var name=full?r.name:r.name.replace(/^com\.apple\.(?:\w+\.)+/,'');
   add(line,el('span','processName',name));
   add(line,el('span','processPid','PID '+r.pid));
   var value=key==='cpu'?r.value.toFixed(1)+'%':r.value>=1048576?(r.value/1048576).toFixed(2)+' GB':Math.round(r.value/1024)+' MB';
   add(line,el('strong','',value));
  });
 }
 function renderLeaders(processes){
  var detail=$('processDetail');
  ['cpu','ram'].forEach(function(k){
   var rows=processes&&processes[k];
   processRows($(k+'Rows'),rows,k,false);
   if(detail&&detail.dataset.metric===k)processRows(detail,rows,k,true);
  });
 }
 function openLeaders(key){
  var cpu=key==='cpu';
  var body=modal(cpu?'CPU 占用前三':'内存占用前三');
  var detail=add(body,el('div','leaderList'));
  detail.id='processDetail';detail.dataset.metric=key;
  renderLeaders(connected&&sample.processes);
  note(cpu?'单个核心满载为 100%，多核进程可超过 100%。首页 CPU 卡片显示所有核心的总体使用率。':'按进程驻留在物理内存中的大小排序。不同进程可能共享内存，数值无法直接相加。');
  note('约每 10 秒更新。PID 用于区分同名进程。');
 }
 $('cpuLeaders').onclick=function(){openLeaders('cpu')};
 $('ramLeaders').onclick=function(){openLeaders('ram')};
 function render(){
  if(root.hidden)return;
  var s=connected?sample:{},e=s.energy||{};
  root.classList.toggle('live',connected);
  $('chipModel').hidden=!s.chip;put('chipModel',s.chip||'');
  var days=Math.floor(s.uptime/86400),hours=Math.floor(s.uptime/3600)%24;
  put('machineStatus',connected?'已运行 '+(days?days+' 天 ':'' )+hours+' 小时':sample?'重新连接中':'连接中');
  display('bigPower',number(s.watts)?s.watts.toFixed(1)+' W':'—');
  display('bigEnergy',fmtEnergy(e.wh));
  put('wattMeta',number(e.avg)?'今日均值 '+e.avg.toFixed(1)+' W　峰值 '+e.peak.toFixed(1)+' W':'等待采样');
  if(connected&&comparedDay!==ymd(new Date()))loadDays();
  put('energyCompare',connected?comparison:'');
  put('energyCaption',e.unsaved?'记录暂未保存':!connected?'等待 Mac 连接':!number(s.watts)?'功率暂不可用':e.seconds?'已统计 '+span(e.seconds):'正在采样');
  graph('powerPlot',['watts'],['#7feeca'],20);
  ['cpu','gpu','ram'].forEach(function(k){display('big'+k,number(s[k])?Math.round(s[k])+' %':'—')});
  display('bigtemp',number(s.temp)?s.temp.toFixed(1)+' °C':'—');
  display('bigfan',number(s.fan)?Math.round(s.fan)+' RPM':'—');
  display('bigDown',speed(s.down));display('bigUp',speed(s.up));
  put('subcpu',s.cores?s.cores+' 核':'');put('subgpu',number((s.detail||{}).renderer)?'渲染 '+s.detail.renderer+'%':'使用率');
  put('subram',number(s.used)?(s.used/1073741824).toFixed(1)+' / '+Math.round(s.total/1073741824)+' GB':'');
  put('subtemp',number(s.hottest)?'最高 '+s.hottest.toFixed(1)+'°':'');
  put('subfan',number(s.temp)?'CPU '+s.temp.toFixed(1)+'°':'');put('subnet','下行 / 上行');
  tiles.forEach(function(t){
   var k=t[0];
   if(k==='net')graph('largenet',['down','up'],['#7edabe','#ffd38d'],1000);
   else graph('large'+k,[k],[t[2]],k==='fan'?1500:k==='temp'?60:k==='ram'?100:30);
   var stats=summary(history,k);
   put('left'+k,!connected?'—':k==='net'?'近1分 ↓ '+unit('down',summary(history,'down').avg):'近1分均值 '+unit(k,stats.avg));
   put('right'+k,!connected?'—':k==='net'?'↑ '+unit('up',summary(history,'up').avg):'峰值 '+unit(k,stats.max));
  });
  renderLeaders(s.processes);
  var d=s.disk;
  put('diskText',d?'已用 '+Math.round((1-d.available/d.total)*100)+'%　可用 '+Math.round(d.available/1e9)+' / '+Math.round(d.total/1e9)+' GB':'—');
  $('diskFill').style.width=(d?100-100*d.available/d.total:0)+'%';
  updateMetric();
  if($('energyLive')){
   put('energyLive','今日 '+fmtEnergy(e.wh)+'　均值 '+(number(e.avg)?e.avg.toFixed(1)+' W':'—')+'　峰值 '+(number(e.peak)?e.peak.toFixed(1)+' W':'—'));
   if($('todayTotal'))put('todayTotal',fmtEnergy(e.wh));
   if($('todayTime'))put('todayTime',span(e.seconds||0));
   if(historyDate!==ymd(new Date()))openHistory();
  }
 }
 var comparison='',comparedDay='',focused=null;
 function loadDays(){
  comparedDay=ymd(new Date());comparison='';
  var r=new XMLHttpRequest();r.open('GET','/metrics?history=1');r.setRequestHeader('X-Panel',token);r.timeout=5000;
  r.onloadend=function(){
   var days;try{days=JSON.parse(r.responseText)}catch(ignore){}
   if(!Array.isArray(days))return;
   var prev=days[1];
   if(prev&&number(prev.wh))comparison=(prev.seconds>=86390?'昨日 ':'昨日已计 ')+fmtEnergy(prev.wh);
   if(connected)put('energyCompare',comparison);
  };r.send();
 }
 function summary(rows,k){
  var vals=rows.map(function(r){return r[k]}).filter(number);
  if(!vals.length)return {};
  return {avg:vals.reduce(function(a,b){return a+b},0)/vals.length,min:Math.min.apply(null,vals),max:Math.max.apply(null,vals)};
 }
 function unit(k,n){
  if(!number(n))return '—';
  if(k==='down'||k==='up')return speed(n);
  if(k==='fan')return Math.round(n)+' RPM';
  if(k==='temp')return n.toFixed(1)+'°C';
  return n.toFixed(1)+'%';
 }
 function openMetric(t){
  var k=t[0],state=focused={key:k,mins:1,rows:[],tone:t[2],loading:true};
  modal(t[1]+'详情');
  var container=add($('body'),el('div','metricDetail'));container.id='metricDetail';
  container.style.setProperty('--tone',t[2]);
  var tabs=add(container,el('div','chartTabs'));
  [1,15,60].forEach(function(m){
   var b=add(tabs,el('button','',m===60?'1 小时':m+' 分钟',function(){state.mins=m;updateMetric()}));b.dataset.minutes=m;
  });
  add(container,el('div','chartLegend')).id='chartLegend';
  add(container,el('canvas','detailGraph')).id='focusChart';
  add(container,el('div','chartAxes')).id='chartAxes';
  add(container,el('div','focusStats')).id='focusStats';
  add(container,el('div','focusData')).id='focusData';
  action('查看全部运行数据',function(){window.showMachineInfo()},'secondary');
  updateMetric();
  var req=new XMLHttpRequest();req.open('GET','/metrics?trend='+k);req.setRequestHeader('X-Panel',token);req.timeout=5000;
  req.onloadend=function(){
   if(focused!==state)return;
   state.loading=false;
   var rows;try{rows=JSON.parse(req.responseText)}catch(ignore){}
   if(Array.isArray(rows)){
    state.rows=rows.map(function(row){
     var v={at:row[0]};
     if(k==='net'){v.down=row[1];v.up=row[2]}else v[k]=row[1];
     return v;
    });
   }else state.failed=true;
   updateMetric();
  };req.send();
 }
 function updateMetric(){
  if(!focused||!$('metricDetail')){focused=null;return}
  var f=focused,k=f.key,s=sample||{},d=s.detail||{},spanMs=f.mins*60000;
  Array.prototype.forEach.call($('metricDetail').querySelectorAll('.chartTabs button'),function(b){
   b.setAttribute('aria-pressed',String(+b.dataset.minutes===f.mins));
  });
  var last=f.rows.length?f.rows[f.rows.length-1].at:0;
  history.forEach(function(r){if(r.at>last)f.rows.push(r)});
  if(f.rows.length>801)f.rows.splice(0,f.rows.length-801);
  var rows=f.mins===1?history:f.rows.filter(function(r){return r.at>=s.at-spanMs});
  var net=k==='net',lo=net?'down':k,stats=summary(rows,lo),up=summary(rows,'up');
  var limit=graph('focusChart',net?['down','up']:[k],net?['#7edabe','#ffd38d']:[f.tone],1,rows,spanMs);
  put('chartLegend',!connected?'已断开，正在重连':net?'↓ '+speed(s.down)+'　↑ '+speed(s.up):'当前 '+unit(k,s[k]));
  add($('chartLegend'),el('span','',net?'绿线下载 · 黄线上传':limit?'纵轴 0 – '+unit(k,limit):'等待采样'));
  var width=rows.length?Math.min(spanMs,s.at-rows[0].at):0;
  put('chartAxes',hm(new Date(s.at-spanMs)));
  add($('chartAxes'),el('span','',f.loading?'加载中':f.failed?'仅显示本次连接数据':width<spanMs*.92?'仅显示已采样时段':''));
  add($('chartAxes'),el('span','',hm(new Date(s.at))));
  var strip=$('focusStats');strip.textContent='';
  ['min','avg','max'].forEach(function(n,i){
   var col=add(strip,el('div','', ['最低','平均','峰值'][i]));
   add(col,el('strong','',(net?'↓ ':'')+unit(lo,stats[n])));
   if(net)add(col,el('strong','','↑ '+unit('up',up[n])));
  });
  var box=$('focusData');box.textContent='';
  function fact(name,value){
   var row=add(box,el('div','pair',name));add(row,el('span','',value));
  }
  function gb(v){return number(v)?v.toFixed(1)+' GB':'—'}
  if(!connected){box.textContent='连接中断，显示最后一次采样';return}
  if(k==='cpu'){
   fact('各核心使用率',(s.cores||0)+' 核');
   var cores=add(box,el('div','coreGrid'));
   (d.cores||[]).forEach(function(n,i){
    var cell=add(cores,el('div','',''+(i+1)));
    add(cell,el('strong','',number(n)?Math.round(n)+'%':'—'));
    add(add(cell,el('div','meter')),el('i')).style.width=(n||0)+'%';
   });
  }else if(k==='gpu'){
   fact('渲染器使用率',unit(k,d.renderer));fact('分块处理使用率',unit(k,d.tiler));
  }else if(k==='temp'){
   fact('本次最低测点',unit(k,d.coolest));fact('本次最高测点',unit(k,s.hottest));fact('有效测点',String(s.sensorCount));
  }else if(k==='ram'){
   fact('已用 / 总容量',gb(number(s.used)?s.used/1073741824:null)+' / '+gb(s.total/1073741824));
   fact('固定内存',gb(d.wired));fact('压缩内存占用',gb(d.compressed));
  }else if(k==='fan'){
   fact('当前 CPU 温度',unit('temp',s.temp));fact('当前最高测点',unit('temp',s.hottest));fact('实时系统功耗',number(s.watts)?s.watts.toFixed(1)+' W':'—');
  }else{
   ['以太网','Wi-Fi'].forEach(function(name,i){
    var link=(d.links||[])[i];fact(name,link?'↓ '+speed(link[0])+'　↑ '+speed(link[1]):'暂无数据');
   });
  }
 }
 function openHistory(){
  historyDate=ymd(new Date());modal('近 7 天用电');
  note('').id='energyLive';var list=add($('body'),el('div','','正在读取…'));list.id='historyList';
  note('1 度 = 1,000 Wh。按 Mac 本地日期统计，右侧为实际覆盖时长。仅累计有连续采样的时段，未记录时显示「—」。系统功率估算值可能与插座电表有差异。');
  render();
  var req=new XMLHttpRequest();req.open('GET','/metrics?history=1');req.setRequestHeader('X-Panel',token);req.timeout=5000;
  req.onloadend=function(){
   var rows;
   try{rows=JSON.parse(req.responseText)}catch(ignore){}
   if(req.status!==200||!Array.isArray(rows)){list.textContent='暂时无法读取记录';return}
   var max=Math.max.apply(null,rows.map(function(r){return r.wh||0}).concat([.01]));
   list.textContent='';
   rows.forEach(function(r,i){
    var line=add(list,el('div','historyLine'));
    add(line,el('span','',i===0?'今天':i===1?'昨天':r.date.slice(5).replace('-','/')));
    add(add(line,el('span','bar')),el('i')).style.width=(100*(r.wh||0)/max)+'%';
    var sum=add(line,el('span','sum',fmtEnergy(r.wh))),duration=add(line,el('small','',r.seconds?span(r.seconds):'—'));
    if(!i){sum.id='todayTotal';duration.id='todayTime'}
   });
   if(!document.body.contains(list))return;
   var complete=rows.slice(1).filter(function(r){return r.seconds>=86390&&number(r.wh)});
   if(complete.length){
    var avg=complete.reduce(function(sum,r){return sum+r.wh},0)/complete.length;
    note('近 7 天有 '+complete.length+' 个完整记录日，日均用电 '+fmtEnergy(avg)+'。');
   }
   if(rows[0].start)note('今日首次采样 '+hm(new Date(rows[0].start))+'。');
  };
  req.send();
 }
 function select(on,remember){
  root.hidden=!on;main.hidden=on;
  if(remember){prefs.screen=on?'machine':'home';save('prefs',prefs)}
  if(on){clock();render()}else if(window.redrawHome)window.redrawHome();
 }
 $('storage').onclick=function(){window.showMachineInfo()};
 $('powerBox').onclick=openHistory;
 $('backHome').onclick=function(){select(false,true)};
 window.machinePanel={clock:clock,select:select,history:openHistory,render:function(s,list,live){
  sample=s;connected=live;history=list;render();
 }};
 window.addEventListener('resize',function(){if(!root.hidden)render()});
})();
