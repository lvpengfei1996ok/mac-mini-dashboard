const {PowerBook}=require('../energy');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const noon=+new Date(2026,11,27,12);
test('100 W for ten hours is one kWh, even with duplicate samples',()=>{
 const book=new PowerBook();
 for(let t=noon;t<=noon+36000000;t+=15000){book.record(t,100);book.record(t,100)}
 assert.equal(book.today(noon).wh,1000);
 assert.equal(book.today(noon).avg,100);
 assert.equal(book.today(noon).seconds,36000);
});
test('midnight and year rollover split a linearly changing load',()=>{
 const b=new PowerBook(),t=+new Date(2027,0,1);
 b.record(t-10000,10);b.record(t+10000,30);
 assert.equal(b.today(t-1).avg,15);assert.equal(b.today(t).avg,25);
 assert.equal(b.today(t).seconds,10);assert.equal(b.today(t-1).seconds,10);
 assert.equal(b.history(t)[1].date,'2026-12-31');
 assert.equal(b.history(t)[2].wh,null);
});
test('sleep, failed readings, and clock jumps break the integration',()=>{
 const b=new PowerBook();
 b.record(noon,20);b.record(noon+60000,80);b.record(noon+65000,null);b.record(noon+70000,100);
 b.record(noon+80000,10,noon+72000);
 assert.equal(b.today(noon).wh,null);
 b.record(noon+85000,30,noon+77000);assert.equal(b.today(noon).avg,20);
});
test('reload keeps daily energy and does not backfill service downtime',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'panel-energy-')),file=path.join(dir,'days.json');
 const b=new PowerBook(file);b.record(noon,15);b.record(noon+5000,15);b.flush();
 const c=new PowerBook(file);c.record(noon+15000,50);
 assert.equal(c.today(noon).seconds,5);
 fs.unlinkSync(file);fs.rmdirSync(dir);
});
