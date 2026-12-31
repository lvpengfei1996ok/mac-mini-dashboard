function pad(n){return n<10?'0'+n:''+n}
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function hm(d){return pad(d.getHours())+':'+pad(d.getMinutes())}
function localDay(str){return new Date(+str.slice(0,4),+str.slice(5,7)-1,+str.slice(8),12)}
function diffDays(a,b){return Math.round((localDay(a)-localDay(b))/86400000)}
function specialDays(now){
 var days=[],d=localDay(ymd(now)),solar={'01-01':'元旦','05-01':'劳动节','10-01':'国庆节','06-01':'儿童节','03-08':'妇女节','05-04':'青年节','09-10':'教师节','12-25':'圣诞节'};
 var lunar={'1-1':'春节','1-15':'元宵节','5-5':'端午节','7-7':'七夕','8-15':'中秋节','9-9':'重阳节','12-8':'腊八节'};
 var l=Solar.fromDate(d).getLunar(),m=l.getMonth(),n=l.getDay();
 var ly=LunarYear.fromYear(l.getYear()),length=ly.getMonth(m).getDayCount();
 var q={};
 function addTerms(year){
  var terms=Solar.fromYmd(year,6,1).getLunar().getJieQiTable();
  Object.keys(terms).forEach(function(k){if(!/[A-Z]/.test(k))q[terms[k].toYmd()]=k});
 }
 addTerms(d.getFullYear());addTerms(d.getFullYear()+1);
 for(var i=0;i<105;i++){
  var date=ymd(d),title=solar[date.slice(5)]||lunar[m+'-'+n];
  if(m===12&&n===length)title='除夕';
  if(title)days.push({date:date,title:title,type:'festival'});
  if(q[date]&&q[date]!==title)days.push({date:date,title:q[date],type:'term'});
  d.setDate(d.getDate()+1);
  if(++n>length){
   l=Solar.fromDate(d).getLunar();m=l.getMonth();n=1;length=LunarYear.fromYear(l.getYear()).getMonth(m).getDayCount();
  }
 }
 return days;
}
function upcoming(now,manual,imported,special){
 var today=ymd(now),all=manual.concat(imported,special).filter(function(e){
  if(e.end)return e.end>now.getTime();
  return e.date>today || e.date===today&&(!e.time||e.time>=hm(now));
 });
 all.sort(function(a,b){
  var v=a.date.localeCompare(b.date);
  if(v)return v;
  var k={term:2,festival:1};
  return (k[a.type]||0)-(k[b.type]||0)||(a.time||'').localeCompare(b.time||'');
 });
 return all;
}
function remaining(e,now){
 var d=diffDays(e.date,ymd(now));
 if(d<0)return '进行中';
 if(d>0)return d===1?'明天':d+' 天后';
 if(!e.time)return '今天';
 var left=Number(e.time.slice(0,2))*60+Number(e.time.slice(3))-now.getHours()*60-now.getMinutes();
 if(left<=0)return '进行中';
 if(left<60)return left+' 分钟后';
 return Math.floor(left/60)+' 小时后';
}
