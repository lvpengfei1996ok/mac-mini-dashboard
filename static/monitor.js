/* Keep the live data in memory only. No polling while hidden. */
(function(){
 'use strict';
 var bar=$('monitor'),snapshot=null,active=false,timer=null,request=null,denied=false,stream=true,paused=false;
 var keys=['cpu','temp','gpu','ram','fan','down','up'];
 var colors=['#8ac9ff','#ffab87','#81dfea','#bda9ff','#a8c6eb','#7edabe','#ffd38d'];
 var historyRows=[];
 function number(n){return typeof n==='number'&&isFinite(n)}
 function value(k,v){
  if(!number(v))return '—';
  if(k==='cpu'||k==='ram'||k==='gpu')return Math.round(v)+'%';
  if(k==='temp')return Math.round(v)+'°C';
  if(k==='fan')return Math.round(v)+' <small>RPM</small>';
  var units=['B/s','KB/s','MB/s','GB/s'],i=0;
  while(v>=999.5&&i<3){v/=1000;i++}
  return (i&&v<100?v.toFixed(1):Math.round(v))+' <small>'+units[i]+'</small>';
 }
 function spark(k,i){
  var canvas=$(k+'Plot'),w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  var ctx=canvas.getContext('2d');
  if(canvas.width!==w*2||canvas.height!==h*2){
   canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2);
  }else ctx.clearRect(0,0,w,h);
  var list=historyRows.map(function(row){return row[k]}).filter(number);
  if(!list.length||!active||!number(snapshot[k]))return;
  var top=k==='fan'?Math.max.apply(null,list.concat([5000])):
   k==='down'||k==='up'?Math.max.apply(null,list.concat([1000])):Math.max.apply(null,list.concat([100]));
  var step=(w-5)/12,x=w-2-(list.length-1)*step,y;
  ctx.beginPath();
  list.forEach(function(n,j){
   y=h-3-(h-6)*Math.min(1,n/top);
   if(!j)ctx.moveTo(x,y);else ctx.lineTo(x+j*step,y);
  });
  ctx.strokeStyle=colors[i];ctx.lineWidth=1.6;ctx.lineJoin='round';ctx.stroke();
  ctx.lineTo(w-2,h);ctx.lineTo(x,h);ctx.closePath();
  var fill=ctx.createLinearGradient(0,0,0,h);fill.addColorStop(0,colors[i]+'60');fill.addColorStop(1,colors[i]+'05');
  ctx.fillStyle=fill;ctx.fill();ctx.fillStyle=colors[i];ctx.beginPath();ctx.arc(w-2,y,2,0,Math.PI*2);ctx.fill();
 }
 function duration(s){
  var d=Math.floor(s/86400),h=Math.floor(s/3600)%24,m=Math.floor(s/60)%60;
  return (d?d+' 天 ':'')+(h?h+' 小时 ':'')+m+' 分钟';
 }
 function info(){
  var box=$('monitorInfo');
  if(!box)return;
  box.textContent='';
  if(!active){box.textContent='暂时连不上 Mac，正在自动重试。';return}
  function pair(name,text){
   var r=add(box,el('div','pair',name));
   add(r,el('span','',text));
  }
  var s=snapshot,gib=1073741824;
  pair('实时系统功耗',number(s.watts)?s.watts.toFixed(1)+' W':'暂不可用');
  pair('今日用电',s.energy&&number(s.energy.wh)?s.energy.wh.toFixed(2)+' Wh':'采样中');
  pair('CPU · '+s.cores+' 核',number(s.cpu)?s.cpu.toFixed(1)+'%':'采样中');
  pair('CPU 平均温度',number(s.temp)?s.temp.toFixed(1)+' °C':'暂不可用');
  pair('当前最高测点',number(s.hottest)?s.hottest.toFixed(1)+' °C':'暂不可用');
  pair('GPU 使用率',number(s.gpu)?s.gpu.toFixed(1)+'%':'暂不可用');
  pair('风扇转速',number(s.fan)?Math.round(s.fan)+' RPM':'暂不可用');
  pair('内存占用',number(s.used)?(s.used/gib).toFixed(1)+' / '+Math.round(s.total/gib)+' GB':'暂不可用');
  pair('下载 / 上传',[s.down,s.up].map(function(n){return value('net',n).replace(/<[^>]*>/g,'')}).join(' / '));
  if(s.disk)pair('磁盘可用',Math.round(s.disk.available/1e9)+' / '+Math.round(s.disk.total/1e9)+' GB');
  pair('持续运行',duration(s.uptime));
  if(s.sensorCount)add(box,el('p','hint','CPU 温度取自 '+s.sensorCount+' 个有效测点。最高值为本次采样中最热的测点。'));
 }
 function render(){
  if(window.machinePanel)window.machinePanel.render(snapshot,historyRows,active);
  if(document.querySelector('main').hidden&&!$('monitorInfo'))return;
  bar.classList.toggle('live',active);
  put('health',!active?'连接中断':!number(snapshot.cpu)?'采样中':'运行 '+Math.floor(snapshot.uptime/86400)+' 天');
  if(active&&snapshot.uptime<86400&&number(snapshot.cpu))put('health',Math.floor(snapshot.uptime/3600)+' 小时在线');
  keys.forEach(function(k,i){
   var html=active?value(k,snapshot[k]):'—';
   if($(k).innerHTML!==html)$(k).innerHTML=html;
   spark(k,i);
  });
  info();
 }
 function accept(s){
  if(!s||!number(s.at)||!s.total)return false;
  if(!snapshot||s.at-snapshot.at>15000||s.at<snapshot.at)historyRows=[];
  if(Array.isArray(s.recent)&&s.recent.length>historyRows.length){
   historyRows=s.recent.slice(-13);
   for(var i=historyRows.length-1;i>0;i--){
    if(historyRows[i].at-historyRows[i-1].at>15000){historyRows=historyRows.slice(i);break}
   }
  }
  delete s.recent;
  s.ram=number(s.used)?100*s.used/s.total:null;
  if(!snapshot||s.at!==snapshot.at)historyRows.push(s);
  if(historyRows.length>13)historyRows.shift();
  snapshot=s;active=true;render();
  return true;
 }
 function stop(){
  clearTimeout(timer);
  var req=request;request=null;
  if(req)req.abort();
 }
 function poll(){
  if(paused||document.hidden||prefs.hideMonitor||denied||bar.hidden){stop();return}
  if(request)return;
  clearTimeout(timer);
  var req=new XMLHttpRequest(),offset=0,received=false,live=stream;
  request=req;
  req.open('GET',live?'/metrics?stream=1':'/metrics');
  req.setRequestHeader('X-Panel',token);
  // Some old web views buffer chunks. Fall back to ordinary requests when
  // the first frame never arrives, and reconnect on a stalled stream.
  function watchdog(){
   clearTimeout(timer);
   timer=setTimeout(function(){
    if(request!==req)return;
    stop();
    if(live&&!received){stream=false;poll();return}
    active=false;render();timer=setTimeout(poll,3000);
   },live?(received?14000:7500):5500);
  }
  function consume(){
   if(request!==req||req.status!==200)return;
   var text=req.responseText,end=live?text.lastIndexOf('\n')+1:text.length;
   if(end<=offset)return;
   var chunk=text.slice(offset,end).trim();offset=end;
   var s;
   try{s=JSON.parse(chunk.slice(chunk.lastIndexOf('\n')+1))}catch(ignore){return}
   if(accept(s)){received=true;watchdog()}
  }
  if(live)req.onprogress=consume;
  req.onloadend=function(){
   if(req!==request)return;
   consume();clearTimeout(timer);request=null;
   if(req.status===403){denied=true;sync();return}
   if(live&&req.status===200&&!received){stream=false;poll();return}
   if(!received||req.status!==200){active=false;render()}
   if(!document.hidden&&!bar.hidden)timer=setTimeout(poll,active?(live?500:5000):10000);
  };
  watchdog();req.send();
 }
 function sync(){
  var show=!!token&&!denied&&!prefs.hideMonitor;
  bar.hidden=!show;document.querySelector('main').classList.toggle('monitoring',show);
  if(window.machinePanel)window.machinePanel.select(show&&prefs.screen!=='home',false);
  if(!window.machinePanel&&typeof landscape==='function'&&light)landscape(light);
  poll();
 }
 window.showMachineInfo=function(){
  modal('Mac mini 运行状态');
  add($('body'),el('div','',null)).id='monitorInfo';info();
  note('约每 5 秒刷新，曲线显示最近 1 分钟。内存为估算值，网速合计以太网和 Wi-Fi。');
 };
 window.redrawHome=function(){lastTime='';tick();landscape(light);render()};
 function openMachine(){
  closeDialog();
  if(window.machinePanel){window.machinePanel.select(true,true);poll()}
  else window.showMachineInfo();
 }
 bar.onclick=openMachine;
 window.monitorSetting=function(){
  if(!bar.hidden&&window.machinePanel)row('Mac mini 独立面板','打开  ›',openMachine);
  row('Mac mini 运行状态',!token||denied?'专用入口':prefs.hideMonitor?'隐藏':'显示',function(){
   if(!token||denied){modal('Mac mini 运行状态');note('请使用已安装的「山时」图标，或扫描 Mac 上的面板二维码。普通网址不公开 Mac 运行数据。');return}
   prefs.hideMonitor=!prefs.hideMonitor;save('prefs',prefs);sync();settings();
  });
 };
 document.addEventListener('visibilitychange',poll);
 window.addEventListener('pagehide',function(){paused=true;stop()});
 window.addEventListener('pageshow',function(){paused=false;poll()});
 window.addEventListener('offline',function(){stop();active=false;if(!bar.hidden)render()});
 window.addEventListener('online',poll);
 window.addEventListener('resize',function(){if(!bar.hidden&&snapshot)render()});
 sync();
})();
