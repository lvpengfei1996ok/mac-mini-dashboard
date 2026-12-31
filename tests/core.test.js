const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {local,entryType}=require('../server.js');
test('Web Clip launch URLs resolve to the dashboard, not the JSON API',()=>{
 const example='0123456789abcdef'.repeat(2)+'abcd';
 for(const path of ['/','/index.html','/#'+example]){
  assert.equal(entryType(new URL(path,'http://localhost').pathname),'root');
 }
 for(const marker of ['%23','%2523','']){
  assert.equal(entryType('/'+marker+example),'clip');
 }
 for(const path of ['/weather','/search','/.runtime/panel-key','/app.js','/%23invalid']){
  assert.equal(entryType(path),'');
 }
});
const agenda=vm.createContext({...require('lunar-javascript'),Date});
vm.runInContext(fs.readFileSync('static/agenda.js','utf8'),agenda);
test('limits the listener to private LAN clients',()=>{
 assert.equal(local('169.254.1.2','169.254.1.3'),true);
 assert.equal(local('169.254.1.2','192.168.1.10'),false);
 assert.equal(local('203.0.113.3','169.254.1.3'),false);
 for(const ip of ['192.168.1.10','127.0.0.1','172.16.1.1','10.10.0.1'])assert.ok(local(ip));
 for(const ip of ['1.2.3.4','172.15.2.1','172.32.0.1','203.0.113.3'])assert.ok(!local(ip));
});
test('December and January solar terms survive year rollover',()=>{
 const days=agenda.specialDays(new Date(2026,11,15));
 for(const [date,name] of [['2026-12-22','冬至'],['2027-01-01','元旦'],['2027-01-05','小寒'],['2027-02-06','春节']]){
  assert.ok(days.find(e=>e.date===date&&e.title===name),name);
 }
});
test('does not count leap month as a second festival',()=>{
 const days=agenda.specialDays(new Date(2025,5,1));
 assert.equal(days.filter(e=>e.title==='七夕').length,1);
});
test('filters elapsed events and keeps ongoing multi-day events',()=>{
 const now=new Date(2026,11,31,23,45);
 const events=agenda.upcoming(now,[{date:'2026-12-31',time:'23:55'},{date:'2026-12-31',time:'22:00'},{date:'2027-01-01'}],[{date:'2026-12-30',end:now.getTime()+60000}],[]);
 assert.equal(events.length,3);
 assert.equal(agenda.remaining(events[0],now),'进行中');assert.equal(agenda.remaining(events[1],now),'10 分钟后');assert.equal(agenda.remaining(events[2],now),'明天');
});
