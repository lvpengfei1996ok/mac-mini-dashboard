const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseMemory,parseTraffic,rates}=require('../metrics');
test('vm_stat uses actual page size and physical compressor pages',()=>{
 const vm='Mach Virtual Memory Statistics: (page size of 16384 bytes)\nAnonymous pages: 100.\nPages purgeable: 20.\nPages wired down: 10.\nPages occupied by compressor: 15.\nPages stored in compressor: 50.';
 assert.equal(parseMemory(vm,1e9),105*16384);
 assert.equal(parseMemory('',1e9),null);
});
test('only physical network links contribute once',()=>{
 const net=parseTraffic('en0 1500 <Link#7> aa 12 0 10000 10 0 20000 0\nen0 1500 inet addr 12 0 10000 10 0 20000\nen1 1500 <Link#8> bb 0 0 200 0 0 100\nen8 1500 <Link#9> cc 0 0 50000 0 0 70000');
 assert.deepEqual(net,{en0:{down:10000,up:20000},en1:{down:200,up:100}});
});
test('counter deltas handle startup, resets and sleep',()=>{
 const a={ms:0,cpu:{idle:40,total:100},net:{en0:{down:20,up:15},en1:{down:700,up:200}}};
 const b={ms:5000,cpu:{idle:120,total:200},net:{en0:{down:120,up:65},en1:{down:0,up:0}}};
 assert.deepEqual(rates(a,b),{cpu:20,down:20,up:10});
 assert.equal(rates(null,a).down,null);
 assert.equal(rates(a,{...b,ms:30000}).cpu,null);
});
const {parseSensors}=require('../metrics');
test('preserves real readings including idle GPU and stopped fan',()=>{
 const s={temp:34.2,hottest:41.8,fan:0,gpu:0,sensorCount:30};
 assert.deepEqual(parseSensors(JSON.stringify(s)),s);
});
test('missing, invalid or partial readings never become zero',()=>{
 const missing={temp:null,hottest:null,fan:null,gpu:null,sensorCount:0};
 assert.deepEqual(parseSensors(''),missing);
 assert.deepEqual(parseSensors('{"temp":30,"gpu":101,"fan":-1}'),missing);
 assert.deepEqual(parseSensors('{"fan":1000,"gpu":15}'),{...missing,fan:1000,gpu:15});
 assert.equal(parseSensors('{"sensorCount":1,"temp":45,"hottest":34}').hottest,null);
});
test('native sampler validates readings and rounds only the displayed values',()=>{
 const raw={temp:39.557,hottest:42.825,fan:1000,gpu:0,sensorCount:30,net:{},used:1024};
 assert.deepEqual(parseSensors(raw),{temp:39.6,hottest:42.8,fan:1000,gpu:0,sensorCount:30});
});
test('read-only detail uses per-core ticks, physical link deltas and no reset spikes',()=>{
 const {breakdown,trend}=require('../metrics');
 const prev={ms:1000,cpu:{perCore:[[200,150],[200,160]]},net:{en0:{down:10,up:35},en1:{down:1000,up:300}}};
 const now={ms:6000,cpu:{perCore:[[300,175],[300,250]]},net:{en0:{down:5010,up:535},en1:{down:12,up:25}}};
 const d=breakdown(prev,now,{renderer:0,tiler:8,wired:3*1073741824,compressed:2147483648,coolest:42.55});
 assert.deepEqual(d.cores,[75,10]);assert.deepEqual(d.links,[[1000,100],null]);
 assert.equal(d.renderer,0);assert.equal(d.compressed,2);assert.equal(d.wired,3);
 assert.deepEqual(breakdown(null,now,{}).cores,[null,null]);
 assert.equal(trend('constructor'),null);assert.equal(trend('sensitive'),null);
});
test('process leaders rank CPU and RSS independently, excluding the sampling command',()=>{
 const {parseProcesses}=require('../metrics');
 const rows=parseProcesses('  1  145.6 128 /Applications/Example App\n2 1.5 1024 Helper\n3 70.0 512 Helper\n4 0.0 4096 访达\n5 250.0 8192 ps\nbad data',5);
 assert.deepEqual(rows.cpu,[{pid:1,name:'Example App',value:145.6},{pid:3,name:'Helper',value:70},{pid:2,name:'Helper',value:1.5}]);
 assert.deepEqual(rows.ram.map(r=>r.pid),[4,2,3]);
 assert.equal(parseProcesses('unavailable'),null);
 assert.deepEqual(parseProcesses('2 0.0 12 Idle').cpu,[]);
});
