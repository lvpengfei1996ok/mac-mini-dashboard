// Keep recurrence expansion off the display thread on older iPads.
if(!Object.fromEntries)Object.fromEntries=function(a){var o={};a.forEach(function(p){Object.defineProperty(o,p[0],{value:p[1],enumerable:true})});return o};
importScripts('/ical.js','/agenda.js');
self.onmessage=function(msg){
 try{
  var root=new ICAL.Component(ICAL.parse(msg.data)),result=[],seen={},steps=0,limit=new Date();
  if(root.name!=='vcalendar')throw Error();
  limit.setFullYear(limit.getFullYear()+1);
  var now=Date.now();
  root.getAllSubcomponents('vevent').forEach(function(component){
   var event=new ICAL.Event(component);
   if(event.isRecurrenceException()||component.getFirstPropertyValue('status')==='CANCELLED')return;
   var it=event.iterator(),t;
   while((t=it.next())){
    if(++steps>30000||result.length>=1500)throw Error('too many');
    if(t.toJSDate()>limit)break;
    var occurrence=event.getOccurrenceDetails(t),item=occurrence.item;
    if(item.component.getFirstPropertyValue('status')==='CANCELLED')continue;
    var start=occurrence.startDate.toJSDate(),end=occurrence.endDate.toJSDate().getTime();
    if(end<=start.getTime())end=start.getTime()+(t.isDate?86400000:60000);
    if(end<=now)continue;
    var id=event.uid+'-'+start.getTime();
    if(Object.prototype.hasOwnProperty.call(seen,id))continue;
    seen[id]=true;
    result.push({date:ymd(start),time:t.isDate?'':hm(start),end:end,title:String(item.summary||'日程').slice(0,100),type:'imported'});
   }
  });
  postMessage({events:result});
 }catch(e){postMessage({error:e.message==='too many'?'日程过多，请缩小日历范围后导入':'无法解析，请使用有效的 .ics 日历文件'})}
};
