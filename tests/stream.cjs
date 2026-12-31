const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768},isMobile:true,hasTouch:true,locale:'zh-CN'});
  const token=fs.readFileSync('.runtime/panel-key','utf8').trim();
  let streams=0,polls=0,historyReads=0;
  page.on('request',req=>{
   const u=new URL(req.url());
   if(u.pathname!=='/metrics')return;
   if(u.search==='?stream=1')streams++;
   else if(u.search==='?history=1')historyReads++;
   else polls++;
  });
  await page.addInitScript(()=>{
   const open=XMLHttpRequest.prototype.open;
   window.framesRead=0;window.aborts=0;
   XMLHttpRequest.prototype.open=function(method,path,...args){
    if(path==='/metrics?stream=1'){
     this.addEventListener('progress',()=>window.framesRead++);
     this.addEventListener('abort',()=>window.aborts++);
    }
    return open.call(this,method,path,...args);
   };
  });
  await page.goto('http://127.0.0.1:'+(process.env.PORT||8787)+'/#'+token);
  await page.waitForFunction(()=>window.framesRead>=2,null,{timeout:13000});
  assert.equal(streams,1);assert.equal(polls,0);assert.equal(historyReads,1);
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  assert.equal(await page.evaluate(()=>window.aborts),1);
  await page.waitForTimeout(5300);
  assert.equal(streams,1);
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  await page.waitForFunction(()=>window.framesRead>=3);
  assert.equal(streams,2);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  assert.equal(await page.evaluate(()=>window.aborts),2);
  assert.equal(await page.locator('#processGrid .leaderRow').count(),0);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.waitForSelector('#machine.live');assert.equal(streams,3);
  assert.equal(await page.locator('#processGrid .leaderRow').count(),6);
  assert.equal(historyReads,1);
  // Simulate a browser that buffers streamed chunks until the response ends.
  await page.route('**/metrics?stream=1',route=>route.fulfill({status:200,body:'',contentType:'application/x-ndjson'}));
  await page.reload();await page.waitForSelector('#machine.live');
  assert.equal(polls,1);
  console.log('Streaming, pause, reconnect and compatibility fallback passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
