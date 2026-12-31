// Original landscape, drawn only when the viewport or light changes.
function landscape(phase){
 if(document.querySelector('main').hidden)return;
 var canvas=document.getElementById('view'),c=canvas.getContext('2d'),r=Math.min(2,window.devicePixelRatio||1);
 var w=canvas.clientWidth,h=canvas.clientHeight;
 canvas.width=w*r;canvas.height=h*r;
 c.scale(r*w/1024,r*h/410);
 var aspect=w/h*410/1024;
 var night=phase==='night',dawn=phase==='dawn',s=721;
 function rnd(){s=(s*16807)%2147483647;return s/2147483647}
 function fill(color){c.fillStyle=color}
 function grad(y1,y2,colors){var g=c.createLinearGradient(0,y1,0,y2);colors.forEach(function(k,i){g.addColorStop(i/(colors.length-1),k)});return g}
 function dot(x,y,a,color){fill(color);c.beginPath();c.arc(x,y,a,0,Math.PI*2);c.fill()}
 function glow(x,y,a,color,end){var g=c.createRadialGradient(x,y,0,x,y,a);g.addColorStop(0,color);g.addColorStop(1,end);fill(g);c.fillRect(x-a,y-a,2*a,2*a)}
 function shape(points,color){fill(color);c.beginPath();points.forEach(function(p,i){if(i)c.lineTo(p[0],p[1]);else c.moveTo(p[0],p[1])});c.closePath();c.fill()}
 fill(grad(0,353,night?['#081528','#132b50','#365584','#a8869d']:dawn?['#182743','#704e72','#ea8970','#ffcc8a']:['#103b63','#235d86','#6ea2c1','#f1cfab']));c.fillRect(0,0,1024,410);
 var x,y,i;
 if(night){
  for(i=0;i<440;i++){
   x=rnd()*1024;y=rnd()*285;
   c.globalAlpha=(.18+rnd()*.8)*(1-y/390);
   var size=.14+Math.pow(rnd(),5)*1.2;
   dot(x,y,size,'#edf7ff');
   if(size>1.18)glow(x,y,6,'#bfdeff99','#bfdeff00');
  }
  c.globalAlpha=1;
  var line=c.createLinearGradient(466,119,543,79);line.addColorStop(0,'#c5e7ffa0');line.addColorStop(1,'#c5e7ff00');
  shape([[466,119],[543,79],[467,120]],line);
 }
 c.save();c.translate(593,night?151:193);c.scale(1,aspect);
 glow(0,0,night?132:214,night?'#95c3ff52':'#ffdca8aa','#ffeac100');
 glow(0,0,65,'#ffedb974','#ffeda500');
 if(night){
  c.rotate(.42);c.beginPath();c.arc(0,0,29,-.32,4.05);
  c.bezierCurveTo(-23,5,4,21,27.53,-9.13);fill('#fff3ce');c.fill();
 }else dot(0,0,32,'#fff2c3');
 c.restore();
 for(i=0;i<36;i++){
  var xx=280+rnd()*510,yy=210+rnd()*90;
  c.globalAlpha=rnd()*.13;
  shape([[xx-150,yy+3],[xx-35,yy],[xx+50,yy-2],[xx+120,yy+2],[xx,yy+2+rnd()*4]],'#ffddba');
 }
 c.globalAlpha=1;
 if(!night){
  var edge=c.createLinearGradient(0,0,1024,0);
  edge.addColorStop(0,'#10274768');edge.addColorStop(.29,'#10274755');edge.addColorStop(.5,'#10274700');edge.addColorStop(.68,'#10274700');edge.addColorStop(1,'#10274770');
  fill(edge);c.fillRect(0,0,1024,410);
 }
 function ridge(points,color,rough,trees){
  var out=[];
  function cut(a,b){
   if(b[0]-a[0]<2){out.push(a);return}
   var m=[(a[0]+b[0])/2,(a[1]+b[1])/2+(rnd()-.5)*rough*Math.pow(b[0]-a[0],.64)];
   cut(a,m);cut(m,b);
  }
  for(var j=1;j<points.length;j++)cut(points[j-1],points[j]);
  shape(out.concat([[1026,420],[-2,420]]),color);
  if(trees)out.forEach(function(p){if(rnd()>.35)pine(p[0],p[1]+3,(.2+rnd())*trees,color)});
 }
 function pine(x,y,n,color){
  var a=[[x,y-n]],j,d;
  for(j=1;j<=10;j++){
   d=n*.021*j*(.6+rnd()*.45);
   a.push([x+d,y-n+n*j/11],[x+d*.46,y-n+n*(j-.19)/11]);
  }
  a.push([x+n*.026,y-n*.12],[x+n*.026,y],[x-n*.026,y],[x-n*.026,y-n*.12]);
  for(j=10;j>0;j--){
   d=n*.021*j*(.6+rnd()*.45);
   a.push([x-d*.46,y-n+n*(j-.19)/11],[x-d,y-n+n*j/11]);
  }
  shape(a,color);
 }
 ridge([[-2,289],[270,313],[395,270],[435,278],[503,215],[537,244],[556,238],[605,272],[726,209],[829,289],[1026,272]],night?'#46577c':dawn?'#936578':'#507a96',1.2);
 ridge([[-2,290],[119,279],[234,326],[384,300],[466,267],[528,305],[633,265],[668,270],[705,245],[836,318],[1026,255]],night?'#2a4165':dawn?'#634b66':'#2d5979',1.1);
 ridge([[-2,269],[162,327],[251,344],[368,322],[471,306],[595,340],[804,285],[893,304],[1026,278]],night?'#1b304c':'#233d55',.65,10);
 ridge([[-2,315],[134,351],[283,358],[427,345],[551,369],[688,342],[834,334],[1026,303]],'#12243a',.45,23);
 var ink='#0b1625';
 ridge([[-2,327],[178,374],[369,391],[580,378],[676,359],[735,361],[857,351],[1026,324]],ink,.4,9);
 for(i=0;i<45;i++){
  x=rnd()*150;if(i%2)x=1024-x;
  pine(x,372+rnd()*23,18+rnd()*Math.max(18,113-Math.min(x,1024-x)*.67),ink);
 }
 pine(635,378,65,ink);pine(619,381,47,ink);pine(756,365,59,ink);pine(775,363,88,ink);
 c.save();c.translate(694,360);c.scale(1,aspect);
 fill(ink);c.fillRect(-23,-22,46,25);c.fillRect(9,-38,5,18);
 shape([[-30,-19],[-13,-37],[15,-37],[30,-19]],ink);
 shape([[-26,-19],[-13,-35],[1,-19]],'#2a3543');
 shape([[-31,-18],[-13,-39],[15,-39],[30,-19],[15,-36],[-13,-36]],'#67768a');
 glow(-12,-11,21,'#ff9d3975','#ff9d3900');fill('#ffd28b');[-17,-12,5,10].forEach(function(u){c.fillRect(u,-15,4,8)});c.restore();
 fill(grad(374,409,['#0b162500',ink]));c.fillRect(0,374,1024,36);
}
function svg(content,size){
 return '<svg viewBox="0 0 48 48" width="'+(size||'100%')+'" height="'+(size||'100%')+'" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'+content+'</svg>';
}
function weatherIcon(code,night){
 var sun='<g stroke="#ffd079"><circle cx="24" cy="24" r="10" fill="#ffcc74"/><path d="M24 3v5m0 32v5M3 24h5m32 0h5M9 9l4 4m22 22 4 4M9 39l4-4m22-22 4-4"/></g>';
 var moon='<path fill="#ffe8ae" stroke="#ffe8ae" d="M40 30A18 18 0 0 1 18 7a17 17 0 1 0 22 23Z"/><path stroke="#fff1cf" d="M32 7v10m-5-5h10"/>';
 var cloud='<path stroke="#dae9ff" fill="#dae9ff" d="M12 35a8 8 0 1 1 .5-16 11.7 11.7 0 0 1 22.5 2 7 7 0 1 1 1 14Z"/>';
 if(code<1)return svg(night?moon:sun);
 if(code<3)return svg('<g transform="translate(11 -2) scale(.77)">'+(night?moon:sun)+'</g><g transform="translate(0 8) scale(.9)">'+cloud+'</g>');
 if(code===3)return svg(cloud);
 if(code<50)return svg('<path stroke="#bdd6ee" d="M9 12h30M4 20h31M12 28h32M6 36h30"/>');
 var mark=code>=95?'<path stroke="#ffcf77" d="M26 30l-6 8h9l-6 8"/>':
 (code>=71&&code<80||code===85||code===86)?'<path stroke="#deefff" d="M14 36v1m9 4v1m9-6v1"/>':'<path stroke="#7dc5ff" d="M16 35l-3 6m12-5-3 7m12-8-3 6"/>';
 return svg('<g transform="translate(0 -6)">'+cloud+'</g>'+mark);
}
