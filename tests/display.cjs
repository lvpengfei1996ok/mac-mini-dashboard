const { chromium }=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});
 try{
 const page=await browser.newPage({viewport:{width:1024,height:768},isMobile:true,hasTouch:true,locale:'zh-CN'});
 page.setDefaultTimeout(8000);
 let errors=[];page.on('pageerror',e=>{errors.push(e);console.error(e)});page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
 const example=require('node:fs').readFileSync('.runtime/panel-key','utf8').trim();
 await page.goto('http://127.0.0.1:'+(process.env.PORT||8787)+'/%23'+example);
 await page.waitForSelector('#machine.live',{timeout:13000});
 assert.equal(await page.title(),'山时');
 assert.equal(await page.evaluate(()=>location.hash),'#'+example);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('panelKey'))),example);
 await page.goto('http://127.0.0.1:'+(process.env.PORT||8787)+'/');
 await page.waitForSelector('#machine.live',{timeout:13000});
 await page.waitForFunction(()=>document.querySelector('#bigcpu').textContent.includes('%'),null,{timeout:13000});
 assert.match(await page.textContent('#bigPower'),/W/);
 assert.match(await page.textContent('#bigEnergy'),/Wh|度/);
 for(const key of ['cpu','ram']){
  const rows=page.locator('#'+key+'Rows .leaderRow');
  assert.equal(await rows.count(),3);
  assert.match(await rows.first().textContent(),key==='cpu'?/PID \d+.*%$/:/PID \d+.*[GM]B$/);
  await page.click('#'+key+'Leaders');
  assert.equal(await page.locator('#processDetail .leaderRow').count(),3);
  await page.click('#close');
 }
 await page.click('#powerBox');await page.waitForSelector('#historyList .historyLine');
 assert.equal(await page.locator('#historyList .historyLine').count(),7);
 await page.screenshot({path:'.runtime/history.png'});await page.click('#close');
 await page.click('#storage');await page.waitForSelector('#monitorInfo .pair');
 await page.screenshot({path:'.runtime/monitor-details.png'});await page.click('#close');
 for(const [w,h] of [[1024,768],[768,1024],[1024,680]]){
  await page.setViewportSize({width:w,height:h});await page.waitForTimeout(350);
  await page.screenshot({path:'.runtime/machine-'+h+'.png'});
  assert.equal(await page.locator('#metricsGrid .tile').count(),6);
  assert.ok(await page.evaluate(()=>Array.from(document.querySelectorAll('#machine,.tile,#powerBox,.dailySide,.leaders,.leaderRow')).every(g=>g.scrollWidth<=g.clientWidth+1&&g.scrollHeight<=g.clientHeight+1)));
 }
 await page.click('#backHome');
 await page.waitForSelector('.day',{timeout:33000});
 await page.waitForFunction(()=>document.querySelector('#cpu').textContent.includes('%'),null,{timeout:13000});
 assert.match(await page.textContent('#down'),/B\/s/);
 assert.match(await page.textContent('#fan'),/\d+ RPM/);
 assert.match(await page.textContent('#temp'),/\d+°C/);
 assert.match(await page.textContent('#gpu'),/\d+%/);
 await page.click('#monitor');await page.waitForSelector('#machine.live');
 for(let i=0;i<6;i++){
  await page.locator('.tile').nth(i).click();
  await page.waitForSelector('#metricDetail .focusData .pair');
  await page.getByRole('button',{name:'15 分钟'}).click();
  await page.waitForFunction(()=>!document.querySelector('.chartAxes').textContent.includes('加载中'));
  if(i===0)assert.equal(await page.locator('.coreGrid>div').count(),require('node:os').cpus().length);
  await page.getByRole('button',{name:'1 小时'}).click();
  await page.getByRole('button',{name:'1 分钟',exact:true}).click();
  await page.screenshot({path:'.runtime/card-'+i+'.png'});
  if(i<5)await page.click('#close');
 }
 await page.getByText('查看全部运行数据').click();await page.waitForSelector('#monitorInfo .pair');
 assert.match(await page.textContent('#monitorInfo'),/当前最高测点.*GPU 使用率.*风扇转速/s);
 await page.click('#close');
 await page.click('#backHome');
 await page.click('#settings');await page.getByText('Mac mini 运行状态').click();
 assert.equal(await page.isVisible('#monitor'),false);
 await page.getByText('Mac mini 运行状态').click();await page.click('#close');
 assert.equal(await page.isVisible('#monitor'),true);
 for(const [w,h] of [[1024,768],[768,1024],[1024,680]]){
  await page.setViewportSize({width:w,height:h});await page.waitForTimeout(300);
  await page.screenshot({path:'.runtime/panel-'+h+'.png'});
  assert.equal(await page.locator('#events .event').count(),4);
  assert.equal(await page.locator('.day').count(),5);
  assert.ok(await page.evaluate(()=>document.getElementById('monitor').getBoundingClientRect().bottom<=innerHeight+1));
  assert.ok(await page.evaluate(()=>Array.from(document.querySelectorAll('#monitor .gauge')).every(g=>g.scrollWidth<=g.clientWidth+1)));
 }
 await page.click('#dateBtn');await page.waitForSelector('.today');await page.click('#close');
 await page.click('#add');await page.locator('#body input').first().fill('验证日程');await page.click('.action');
 await page.reload();await page.getByText('验证日程').click();page.on('dialog',d=>d.accept());await page.click('.danger');
 await page.click('#listBtn');await page.getByText('导入日历文件').click();
 const d=new Date(Date.now()+86400000);
 const date=d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
 await page.setInputFiles('input[type=file]',{name:'test.ics',mimeType:'text/calendar',buffer:Buffer.from('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test\r\nDTSTART;VALUE=DATE:'+date+'\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:重复事件\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')});
 await page.waitForSelector('#body .imported');assert.equal(await page.locator('#body .imported').count(),3);
 await page.click('#close');await page.click('#now');await page.getByText('天气位置').click();await page.fill('input[type=search]','上海');await page.click('.action');
 await page.waitForSelector('#body div .row',{timeout:35000});await page.click('#close');
 await page.click('#settings');await page.locator('#body').getByText('山景').click();await page.getByText('晴昼').click();
 await page.setViewportSize({width:1024,height:768});await page.waitForTimeout(400);
 await page.screenshot({path:'.runtime/day.png'});
 assert.deepEqual(errors,[]);console.log('All display tests passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
