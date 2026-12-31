'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const {execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const {randomBytes}=require('node:crypto');
const {metrics,startEnergy,energyHistory,recentSamples,trend}=require('./metrics');
process.chdir(__dirname);
fs.mkdirSync('.runtime',{recursive:true,mode:0o700});
const port=Number(process.env.PORT||8787);
const secretFile='.runtime/panel-key';
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, randomBytes(18).toString('hex'),{mode:0o600});
const key=fs.readFileSync(secretFile,'utf8').trim();
if(!/^[0-9a-f]{36}$/.test(key))throw Error('Invalid local panel-key');
const routes={
 '/machine.css':'static/machine.css','/machine.js':'static/machine.js','/mini.svg':'static/mini.svg',
 '/monitor.js':'static/monitor.js',
 '/':'static/index.html','/style.css':'static/style.css','/app.js':'static/app.js',
 '/import.js':'static/import.js','/art.js':'static/art.js','/agenda.js':'static/agenda.js','/icon.png':'static/icon.png',
 '/lunar.js':'node_modules/lunar-javascript/lunar.js','/ical.js':'node_modules/ical.js/dist/ical.es5.min.cjs'
};
const types={html:'text/html',js:'application/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml'};
const shanghai={lat:31.23,lon:121.47,name:'上海'};
const cache=new Map();
const pending=new Map();
const readLocation=()=>{try{return JSON.parse(fs.readFileSync('.runtime/location.json','utf8'))}catch{return null}};
function nearby(){
 const p=readLocation();
 return p && p.at*1000>Date.now()-24*3600000 ? p : null;
}
function refreshLocation(){
 const p=readLocation();
 if(p && p.at*1000<Date.now()-6*3600000 && fs.existsSync('面板定位.app') && !fs.existsSync('.runtime/no-location')){
  execFile('/usr/bin/open',['-g',path.resolve('面板定位.app')],()=>{});
 }
}
async function getJSON(host,params){
 const url='https://'+host+'?'+new URLSearchParams(params);
 const {stdout}=await exec('/usr/bin/curl',['-q','-fsS','--max-time','13','--retry','1','--',url],{timeout:28500,maxBuffer:512000});
 return JSON.parse(stdout);
}
async function weather(lat,lon){
 const id=lat+','+lon;
 const saved=cache.get(id);
 if(saved && Date.now()-saved.updated<15*60*1000) return saved;
 if(pending.has(id)) return pending.get(id);
 if(pending.size>=5) throw Error('Busy');
 const result=getJSON('api.open-meteo.com/v1/forecast',{
   latitude:lat,longitude:lon,timezone:'auto',forecast_days:5,
   current:'temperature_2m,weather_code,is_day,relative_humidity_2m,apparent_temperature,wind_speed_10m',
   daily:'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max'
 }).then(({current,daily})=>{
    if(!current || !daily || !daily.time.length || current.temperature_2m==null) throw Error('Invalid forecast');
    const item={current,daily,updated:Date.now()};
    if(cache.size>=64) cache.delete(cache.keys().next().value);
    cache.set(id,item);
    return item;
 }).catch(err=>{if(saved && Date.now()-saved.updated<24*3600000)return saved;throw err}).finally(()=>pending.delete(id));
 pending.set(id,result);
 return result;
}
function local(ip,destination){
 // A connected iPad can resolve the Mac's .local host over the USB link.
 // Require both ends to be link-local for this route.
 if(ip.startsWith('169.254.'))return !!destination && destination.startsWith('169.254.');
 return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}
const budgets=new Map();
let lastPanelLog=0;
setInterval(()=>budgets.clear(),60000).unref();

// One clock for all live panels. Bound the legacy WebKit responseText buffer
// by finishing each response after five minutes, or on disconnect/backpressure.
const viewers=new Set();
let ticker;
function subscribe(res){
 if(viewers.size>=8){res.writeHead(503);res.end();return}
 res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8',
  'Cache-Control':'no-store, no-transform','X-Content-Type-Options':'nosniff'});
 const client={res,frames:0,last:0};
 viewers.add(client);
 res.on('close',()=>{
  viewers.delete(client);
  if(!viewers.size){clearInterval(ticker);ticker=null}
 });
 if(!ticker)ticker=setInterval(()=>broadcast(viewers),5000);
 broadcast([client]);
}
async function broadcast(group){
 try{
  const sample=await metrics();
  const body=JSON.stringify(sample)+'\n';
  for(const client of group){
   const {res}=client;
   if(res.destroyed||res.writableEnded||client.last===sample.at)continue;
   client.last=sample.at;
   const frame=client.frames===0?JSON.stringify({...sample,recent:recentSamples()})+'\n':body;
   if(!res.write(frame)||++client.frames>=60)res.end();
  }
 }catch{
  for(const {res} of group)res.destroy();
 }
}
function entryType(pathname){
 if(pathname==='/'||pathname==='/index.html')return 'root';
 // Some Web Clips escape the fragment separator before passing the URL to WebKit.
 if(/^\/(?:%23|%2523)?[a-f0-9]{36}\/?$/i.test(pathname))return 'clip';
 return '';
}
const server=http.createServer(async(req,res)=>{
 const ip=req.socket.remoteAddress;
 const ipad=/iPad/.test(req.headers['user-agent']||'');
 let label='unknown';
 const send=(status,data,type='application/json',etag=null)=>{
  if(ipad && (status>=400||type==='text/html'||label==='/app.js'||label==='/weather')){
   console.log(new Date().toISOString(),'iPad',label,status,type);
  }
  res.writeHead(status,{'Content-Type':type+(type==='image/png'?'':'; charset=utf-8'),
   'Cache-Control':etag?'private, no-cache':'no-cache, no-store',
   ...(etag?{'ETag':etag}:{}),
   'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
   'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"});
  res.end(type==='application/json'?JSON.stringify(data):data);
 };
 if(!local(ip,req.socket.localAddress))return send(403,'请将 iPad 和 Mac 连接到同一局域网。','text/plain');
 if(!['GET','HEAD'].includes(req.method))return send(405,'不支持的请求方式','text/plain');
 try{
  const {pathname:requested,searchParams:q}=new URL(req.url,'http://localhost');
  const entry=entryType(requested);
  const pathname=entry?'/':requested;
  label=entry||(Object.hasOwn(routes,pathname)||['/search','/weather','/metrics'].includes(pathname)?pathname:'unknown');
  if(Object.hasOwn(routes,pathname)) {
   const file=routes[pathname],type=types[pathname==='/'?'html':pathname.split('.').pop()];
   let etag=null;
   if(!entry){
    const stat=fs.statSync(file);
    etag='W/"'+stat.size+'-'+stat.mtimeMs+'"';
    if(req.headers['if-none-match']===etag)return send(304,'',type,etag);
   }
   return send(200,fs.readFileSync(file),type,etag);
  }
  if(pathname==='/metrics'){
   if(req.headers['x-panel']!==key)return send(403,{error:'需要专用入口'});
   if(q.has('trend')){
    const rows=trend(q.get('trend'));
    return rows?send(200,rows):send(400,{error:'未知指标'});
   }
   if(q.get('history')==='1')return send(200,energyHistory());
   const stream=req.method==='GET'&&q.get('stream')==='1';
   if(ipad && Date.now()-lastPanelLog>3600000){
    console.log(new Date().toISOString(),stream?'iPad stream connected':'iPad metrics connected');
    lastPanelLog=Date.now();
   }
   if(stream)return subscribe(res);
   return send(200,await metrics());
  }
  if(pathname!=='/search'&&pathname!=='/weather'){
   return send(404,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><a href="/">打开山时面板</a>','text/html');
  }
  budgets.set(ip,(budgets.get(ip)||0)+1);
  if(budgets.get(ip)>40)return send(429,{});
  if(pathname==='/search'){
   const name=(q.get('name')||'').trim();
   if(!name||name.length>48)return send(400,{});
   const data=await getJSON('geocoding-api.open-meteo.com/v1/search',{name,language:'zh',count:7});
   return send(200,(data.results||[]).map(x=>({name:x.name,lat:x.latitude,lon:x.longitude,region:[x.admin1,x.country].filter(Boolean).join(' · ')})));
  }
  if(pathname==='/weather'){
   let p=shanghai,source='default';
   if(q.has('lat')&&q.has('lon')){
    p={lat:Number(q.get('lat')),lon:Number(q.get('lon'))};source='manual';
    if(!(Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180))return send(400,{});
    p.lat=+p.lat.toFixed(2);p.lon=+p.lon.toFixed(2);
   }else if(req.headers['x-panel']===key && !fs.existsSync('.runtime/no-location')){
    const pos=nearby();
    if(pos){p=pos;source='mac'}
   }
   const data=await weather(p.lat,p.lon);
   return send(200,{...data,source,name:p.name});
  }
 }catch{send(503,{error:'暂时无法获取数据'})}
});
if(require.main===module){
 server.listen(port,'0.0.0.0',()=>{
  startEnergy();
  console.log('Panel listening on port',port);
 });
 refreshLocation();setInterval(refreshLocation,3600000).unref();
}
module.exports={local,server,entryType};
