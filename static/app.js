'use strict';
function $(id){return document.getElementById(id)}
function put(id,v){$(id).textContent=v}
function el(tag,cls,text,fn){
 var n=document.createElement(tag);if(cls)n.className=cls;
 if(text!=null)n.textContent=text;if(fn)n.onclick=fn;return n;
}
function add(parent,node){parent.appendChild(node);return node}
function load(k,d){try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}}
function save(k,d){try{localStorage.setItem(k,JSON.stringify(d));return true}catch(e){toast('本机存储不可用，请检查可用空间');return false}}
var toastTimer;
function toast(v){clearTimeout(toastTimer);put('toast',v);$('toast').hidden=false;toastTimer=setTimeout(function(){$('toast').hidden=true},3200)}
var manual=load('manual',[]),imported=load('imported',[]),prefs=load('prefs',{phase:'auto',festivals:true}),locationChoice=load('location',null);
var data=load('weather',null),special=[],events=[],today='',lastTime='',light='',week='日一二三四五六',failed=false;
var clipPath=location.pathname.match(/^\/(?:%23|%2523)?([a-f0-9]{36})\/?$/i);
var token=location.hash.slice(1)||(clipPath&&clipPath[1])||load('panelKey','');
if(/^[a-f0-9]{36}$/.test(token))save('panelKey',token);
if(clipPath){try{history.replaceState(null,'','/#'+token)}catch(ignore){}}
$('pin').innerHTML=svg('<path d="M40 20c0 10-16 24-16 24S8 30 8 20a16 16 0 1 1 32 0Z"/><circle cx="24" cy="20" r="5"/>','1em');
$('settings').innerHTML=svg('<circle cx="24" cy="24" r="19"/><path d="M15 24h.1m9 0h.1m9 0h.1" stroke-width="4.5"/>','1.36em');
function phase(now){
 if(prefs.phase!=='auto')return prefs.phase;
 var mins=now.getHours()*60+now.getMinutes(),rise=390,set=1080;
 function minute(t){return +t.slice(11,13)*60 + +t.slice(14,16)}
 if(data&&data.daily.time[0]===ymd(now)&&data.daily.sunrise[0]&&data.daily.sunset[0]){
  rise=minute(data.daily.sunrise[0]);set=minute(data.daily.sunset[0]);
 }
 return Math.min(Math.abs(mins-rise),Math.abs(mins-set))<=36?'dawn':mins>rise&&mins<set?'day':'night';
}
function drawEvents(parent,list,now){
 parent.textContent='';
 if(!list.length){add(parent,el('button','empty','暂无日程，轻点添加',function(){edit()}));return}
 list.forEach(function(e){
  var row=add(parent,el('button','event '+e.type,null,function(){
   if(e.type==='manual')edit(e);
   else {modal(e.title);note(e.date+'  '+(e.time||'全天')+'  ·  '+remaining(e,new Date()));note({term:'二十四节气',festival:'节日',imported:'来自导入的日历文件'}[e.type]);action('同日添加日程',function(){edit(null,e.date)})}
  }));
  add(row,el('span','when',e.date===today?(e.time||'今天'):(+e.date.slice(5,7))+'月'+(+e.date.slice(8))+'日'));
  add(row,el('span','text',e.title));
  add(row,el('span','count'+(e.date<=today?' soon':''),remaining(e,now)));
 });
}
function refreshEvents(){
 var now=new Date();
 events=upcoming(now,manual,imported,prefs.festivals?special:[]);
 drawEvents($('events'),events.slice(0,4),now);
}
function tick(){
 if(window.machinePanel)window.machinePanel.clock();
 if(document.querySelector('main').hidden)return;
 var now=new Date(),key=ymd(now),v=hm(now);
 if(key!==today){
  today=key;
  put('date',(now.getMonth()+1)+'月'+now.getDate()+'日');
  put('week','星期'+week[now.getDay()]);
  try{
   var l=Solar.fromDate(now).getLunar();
   put('lunar','农历'+l.getMonthInChinese()+'月'+l.getDayInChinese()+'  ·  '+l.getYearInGanZhi()+l.getYearShengXiao()+'年');
   special=specialDays(now);
  }catch(e){put('lunar',now.getFullYear()+'年')}
  lastTime='';
 }
 if(lastTime!==v){
  lastTime=v;put('time',v);refreshEvents();renderWeather();
  if(!data||Date.now()-data.updated>900000||data.daily.time[0]!==today)refreshWeather();
 }
 var p=phase(now);
 if(light!==p){light=p;landscape(p)}
}
var resizeTimer;
window.onresize=function(){clearTimeout(resizeTimer);resizeTimer=setTimeout(function(){landscape(light)},150)};
function get(url,fn){
 var req=new XMLHttpRequest();
 req.open('GET',url);req.timeout=32000;
 if(token&&url==='/weather')req.setRequestHeader('X-Panel',token);
 req.onload=function(){var obj=null;try{if(req.status===200)obj=JSON.parse(req.responseText)}catch(e){}fn(obj)};
 req.onerror=req.ontimeout=function(){fn(null)};req.send();
}
function condition(code){
 if(code===0)return '晴';
 if(code===1)return '晴间多云';
 if(code===2)return '多云';
 if(code===3)return '阴';
 if(code<50)return '雾';
 if(code<60)return '毛毛雨';
 if(code<70)return code===61?'小雨':code===63?'中雨':code===65?'大雨':'冻雨';
 if(code<80||code===85||code===86)return '雪';
 if(code<90)return '阵雨';
 return '雷雨';
}
function temp(n){return n==null?'--°':Math.round(n)+'°'}
function renderWeather(){
 var box=$('days');box.textContent='';
 if(!data||Date.now()-data.updated>24*3600000){
  put('city',locationChoice?locationChoice.name:'上海');put('degrees','--°');put('symbol','');
  put('desc',failed?'天气暂不可用':'正在获取天气');put('details','');put('stamp','刷新');
  add(box,el('button','empty',failed?'轻点重试，检查 Mac 与网络连接':'正在获取预报…',function(){refreshWeather(true)}));return;
 }
 var c=data.current,d=data.daily,when=new Date(data.updated),stale=failed||Date.now()-data.updated>1800000;
 put('city',data.name);$('symbol').innerHTML=weatherIcon(c.weather_code,!c.is_day);put('degrees',temp(c.temperature_2m));
 put('desc',condition(c.weather_code)+'　体感 '+temp(c.apparent_temperature));
 put('details','湿度 '+c.relative_humidity_2m+'%　风速 '+Math.round(c.wind_speed_10m)+' km/h');
 put('stamp',(stale?'缓存 · ':'')+(ymd(when)===today?'':'昨日 ')+hm(when)+(stale?'':' 更新'));
 var min=Math.min.apply(null,d.temperature_2m_min),max=Math.max.apply(null,d.temperature_2m_max),span=Math.max(1,max-min);
 d.time.forEach(function(date,i){
  var row=add(box,el('button','day',null,function(){weatherPanel(i)})),lo=d.temperature_2m_min[i],hi=d.temperature_2m_max[i];
  add(row,el('span','label',date===today?'今天':diffDays(date,today)===1?'明天':diffDays(date,today)===-1?'昨天':'周'+week[localDay(date).getDay()]));
  add(row,el('span','ico')).innerHTML=weatherIcon(d.weather_code[i],false);
  add(row,el('span','kind',condition(d.weather_code[i])));
  add(row,el('span','lo',temp(lo)));
  var bar=add(add(row,el('span','track')),el('i'));
  bar.style.left=(lo-min)/span*97+'%';bar.style.width=Math.max(3,(hi-lo)/span*97)+'%';
  add(row,el('span','hi',temp(hi)));
 });
}
var weatherRun=0,inflight=false,lastFetch=0;
function refreshWeather(force){
 if(document.hidden||document.querySelector('main').hidden)return;
 if(!force&&(inflight||Date.now()-lastFetch<55000))return;
 var run=++weatherRun,loc=locationChoice;
 lastFetch=Date.now();inflight=true;
 function fetchAt(p){
  get('/weather'+(p?'?lat='+p.lat+'&lon='+p.lon:''),function(v){
   if(run!==weatherRun)return;
   inflight=false;failed=!v;
   if(v){
    if(p){v.name=p.name;v.source=p.source||'manual'}
    data=v;save('weather',v);
   }
   renderWeather();tick();
   if(force)toast(v?'已更新 · '+v.name:'无法连接天气服务，稍后自动重试');
  });
 }
 if(loc){fetchAt(loc);return}
 if(navigator.geolocation&&window.isSecureContext){
  navigator.geolocation.getCurrentPosition(function(pos){
   fetchAt({lat:Math.round(pos.coords.latitude*20)/20,lon:Math.round(pos.coords.longitude*20)/20,name:'当前位置',source:'gps'});
  },function(){fetchAt(null)},{maximumAge:900000,timeout:6000});
 }else fetchAt(null);
}
function modal(title){
 $('shade').hidden=false;put('heading',title);put('body','');$('body').scrollTop=0;return $('body');
}
function closeDialog(){$('shade').hidden=true;put('body','')}
function note(v){return add($('body'),el('p','',v))}
function action(name,fn,cls){return add($('body'),el('button','action '+(cls||''),name,fn))}
function row(title,value,fn){var item=add($('body'),el('button','row',title,fn));add(item,el('span','',value));return item}
function field(title,type,value){
 var label=add($('body'),el('label','',title)),input=add(label,el('input'));
 input.type=type;input.value=value||'';return input;
}
function weatherPanel(i){
 modal(data?data.name+'天气':'天气与位置');
 if(data){
  var d=data.daily;
  note(d.time[i]+'　'+condition(d.weather_code[i])+'　'+temp(d.temperature_2m_min[i])+' 至 '+temp(d.temperature_2m_max[i]));
  if(d.sunrise[i]&&d.sunset[i])note('日出 '+d.sunrise[i].slice(11)+'　日落 '+d.sunset[i].slice(11)+'　降水概率 '+(d.precipitation_probability_max[i]==null?'—':d.precipitation_probability_max[i]+'%'));
 }
 row('天气位置',data?({gps:'iPad 定位',mac:'Mac 定位',manual:'手动选择',default:'上海 · 默认'}[data.source])+'  ›':'选择城市  ›',locations);
 note('天气数据来自 Open-Meteo，每 15 分钟更新。'+(data?'\n最近获取于 '+ymd(new Date(data.updated))+' '+hm(new Date(data.updated)):''));
 action('刷新天气',function(){closeDialog();refreshWeather(true)});
}
function choose(p){if(!save('location',p))return;locationChoice=p;data=null;save('weather',null);closeDialog();renderWeather();refreshWeather(true)}
function locations(){
 modal('天气位置');
 row('自动定位',locationChoice?'启用':'已启用',function(){choose(null)});
 note('优先使用可用的 iPad 定位。局域网网页通常无法直接定位，主屏幕版会尝试使用同处一地的 Mac。定位不可用时显示上海。');
 var input=field('城市或区县','search','');input.placeholder='例如 上海、浦东新区、杭州';
 var btn=action('搜索城市',search),out=add($('body'),el('div'));
 function search(){
  var name=input.value.trim();if(!name)return;
  out.textContent='查询中…';
  get('/search?name='+encodeURIComponent(name),function(v){
   out.textContent=!v?'暂时无法查询，请稍后再试':!v.length?'未找到，请尝试市名或拼音':'';
   (v||[]).forEach(function(item){
    var b=add(out,el('button','row',item.name,function(){choose(item)}));add(b,el('span','',item.region));
   });
  });
 }
 input.onkeydown=function(e){if(e.key==='Enter')btn.click()};
}
function edit(e,date){
 modal(e?'编辑日程':'添加日程');
 var title=field('名称','text',e?e.title:''),day=field('日期','date',e?e.date:date||today),time=field('时间（留空为全天）','time',e?e.time:'');
 title.maxLength=80;
 action('保存',function(){
  if(!title.value.trim()||!day.value)return toast('请填写名称和日期');
  if(day.value<today||day.value===today&&time.value&&time.value<hm(new Date()))return toast('请选择尚未过去的时间');
  var list=manual.filter(function(x){return x!==e});
  list.push({date:day.value,time:time.value.slice(0,5),title:title.value.trim(),type:'manual'});
  if(!save('manual',list))return;
  manual=list;closeDialog();refreshEvents();toast('已保存到此设备');
 });
 if(e)action('删除日程',function(){
  if(!confirm('删除这条日程？'))return;
  var list=manual.filter(function(x){return x!==e});
  if(save('manual',list)){manual=list;closeDialog();refreshEvents()}
 },'danger');
}
function agenda(){
 modal('近期日程');
 row('添加日程','＋',function(){edit()});row('导入日历文件','.ics  ›',importPanel);
 var box=add($('body'),el('div'));
 drawEvents(box,events,new Date());
}
function importPanel(){
 modal('导入日历');
 note('选取 .ics 文件，导入未来一年的日程。文件在设备上解析，重新导入会替换上次导入的内容，保留手动日程。');
 var input=field('选择文件（最大 2 MB）','file'),status=note('');
 input.onchange=function(){
  var file=input.files[0];if(!file)return;
  if(file.size>2097152){status.textContent='文件太大，请导出较短的时间范围';return}
  var reader=new FileReader();status.textContent='正在读取…';input.disabled=true;
  reader.onerror=function(){status.textContent='文件读取失败';input.disabled=false};
  reader.onload=function(){
   var worker=new Worker('/import.js'),timer=setTimeout(function(){stop('解析超时，请精简文件')},12000);
   function stop(msg){clearTimeout(timer);worker.terminate();status.textContent=msg;input.disabled=false}
   worker.onerror=function(){stop('解析失败，请检查日历文件')};
   worker.onmessage=function(v){
    var items=v.data.events;stop(v.data.error||'');
    if(!items||!document.body.contains(input))return;
    if(!items.length){status.textContent='未找到未来一年的日程';return}
    if(confirm('确认导入 '+items.length+' 条日程？'+(imported.length?'这将覆盖上次导入。':''))&&save('imported',items)){
     imported=items;refreshEvents();agenda();
    }
   };worker.postMessage(reader.result);
  };reader.readAsText(file);
 };
 if(imported.length)action('清空导入的日程',function(){if(confirm('清空导入的日程？')&&save('imported',[])){imported=[];refreshEvents();agenda()}},'danger');
}
function calendar(date){
 var year=date.getFullYear(),month=date.getMonth(),b=modal(year+'年 '+(month+1)+'月');
 var bar=add(b,el('div','pair'));
 [-1,0,1].forEach(function(i){add(bar,el('button','',i===0?'今天':i<0?'‹ 上月':'下月 ›',function(){calendar(i===0?new Date():new Date(year,month+i,1))}))});
 var grid=add(b,el('div','calendar'));
 '一二三四五六日'.split('').forEach(function(v){add(grid,el('span','hint',v))});
 for(var j=0;j<(new Date(year,month,1).getDay()+6)%7;j++)add(grid,el('span'));
 for(var n=1;n<=new Date(year,month+1,0).getDate();n++)makeDay(n);
 function makeDay(n){
  var d=new Date(year,month,n),key=ymd(d),list=events.filter(function(e){return e.date===key});
  var item=add(grid,el('button',(today===key?'today ':'')+(list.length?'marked':''),n,function(){
   modal(key);var l=Solar.fromDate(d).getLunar();note('农历'+l.getMonthInChinese()+'月'+l.getDayInChinese());
   if(list.length)drawEvents(add($('body'),el('div')),list,new Date());
   if(key>=today)action('在这天添加日程',function(){edit(null,key)});
   action('返回月历',function(){calendar(date)},'secondary');
  }));
 }
}
function settings(){
 modal('面板设置');row('天气位置',data?data.name+'  ›':'选择  ›',locations);
 if(window.monitorSetting)window.monitorSetting();
 row('月历',today+'  ›',function(){calendar(new Date())});row('导入日历文件','.ics  ›',importPanel);
 row('节日与节气',prefs.festivals?'显示':'隐藏',function(){prefs.festivals=!prefs.festivals;save('prefs',prefs);refreshEvents();settings()});
 var themes={auto:'跟随日出日落',day:'晴昼',dawn:'晨昏',night:'星夜'};
 row('山景',themes[prefs.phase]+'  ›',function(){
  modal('选择山景');Object.keys(themes).forEach(function(k){row(themes[k],k===prefs.phase?'✓':'',function(){prefs.phase=k;save('prefs',prefs);tick();closeDialog()})});
 });
 note('常亮请在 iPad「设置 → 显示与亮度 → 自动锁定」中选择「永不」。日程仅保存在当前设备的网页存储中。\n山时 · Open-Meteo / lunar-javascript / ical.js');
 action('重新载入面板',function(){location.reload()},'secondary');
}
$('settings').onclick=settings;$('add').onclick=function(){edit()};$('listBtn').onclick=agenda;
$('now').onclick=$('weatherBtn').onclick=function(){weatherPanel(0)};
$('stamp').onclick=function(){refreshWeather(true)};$('dateBtn').onclick=function(){calendar(new Date())};
$('close').onclick=closeDialog;$('shade').onclick=function(e){if(e.target===this)closeDialog()};
document.onkeydown=function(e){if(e.key==='Escape')closeDialog()};
window.addEventListener('online',function(){if(failed||!data||Date.now()-data.updated>900000)refreshWeather(true)});
var clockTimer;
function scheduleClock(){
 clearTimeout(clockTimer);
 if(document.hidden)return;
 tick();
 clockTimer=setTimeout(scheduleClock,60050-Date.now()%60000);
}
document.addEventListener('visibilitychange',function(){lastTime='';scheduleClock()});
window.addEventListener('pageshow',scheduleClock);
// Decide which screen is visible before starting home-only weather and artwork.
if($('machine')&&token&&!prefs.hideMonitor&&prefs.screen!=='home')document.querySelector('main').hidden=true;
scheduleClock();
