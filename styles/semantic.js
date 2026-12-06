/* SemanticScene — content-driven animation for every style page.
   A scene supplies visual:{kind,layout,title,keyword,nodes,edges}; each
   style keeps its own visual language, but the objects, relations and
   reveal order come from the scene instead of the demo motif. */
(function(){
const W=1920,H=1080;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=p=>1-Math.pow(1-clamp(p),3);
function rgba(hex,a){const n=parseInt(String(hex).slice(1),16);return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${a})`;}
function lum(hex){const n=parseInt(String(hex).slice(1),16);return .2126*((n>>16)&255)/255+.7152*((n>>8)&255)/255+.0722*(n&255)/255;}
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function fitFont(ctx,text,max,size,weight,font){let s=size;ctx.font=`${weight} ${s}px ${font},sans-serif`;while(ctx.measureText(text).width>max&&s>18){s-=2;ctx.font=`${weight} ${s}px ${font},sans-serif`;}return s;}
function nodesOf(o){
  let nodes=o.visual&&Array.isArray(o.visual.nodes)?o.visual.nodes:[];
  if(!nodes.length){
    const labels=[...new Set((o.labels||[]).filter(Boolean))].slice(0,4);
    nodes=(labels.length?labels:['问题','方法','结果']).map((label,i)=>({icon:['chat','search','chip','answer'][i]||'generic',label,sub:''}));
  }
  return nodes.slice(0,5).map((n,i)=>({
    icon:n.icon||'generic',label:String(n.label||`节点 ${i+1}`).slice(0,12),
    sub:String(n.sub||'').slice(0,16),at:n.at==null?null:Number(n.at),
    value:n.value==null?null:Number(n.value)
  }));
}
function layoutOf(o,nodes){
  const v=o.visual||{};let layout=v.layout||'';
  if(!layout){
    if(v.kind==='compare'||/对比|区别|相比|而不是|VS|vs/.test(o.text||''))layout='compare';
    else if(v.kind==='data'||nodes.some(n=>Number.isFinite(n.value)))layout='bars';
    else if(v.kind==='hub'||v.kind==='architecture')layout='hub';
    else if(v.kind==='timeline')layout='timeline';
    else layout='flow';
  }
  return layout;
}
function positions(layout,n,style){
  const pts=[];
  if(style==='06-ink-wash.html'){
    for(let i=0;i<n;i++)pts.push({x:1510-i*285,y:520,w:220,h:560});
  }else if(style==='11-vertical-short.html'){
    for(let i=0;i<n;i++)pts.push({x:960,y:330+i*128,w:560,h:96});
  }else if(layout==='compare'){
    const left=Math.ceil(n/2);
    for(let i=0;i<n;i++){
      const side=i<left?0:1,row=side?i-left:i,rows=side?n-left:left;
      pts.push({x:side?1390:530,y:500+(row-(rows-1)/2)*190,w:650,h:150});
    }
  }else if(layout==='hub'){
    for(let i=0;i<n;i++){const a=-Math.PI/2+i*2*Math.PI/n;pts.push({x:960+Math.cos(a)*560,y:590+Math.sin(a)*265,w:300,h:150});}
  }else if(layout==='timeline'||layout==='stack'){
    for(let i=0;i<n;i++)pts.push({x:960,y:330+i*(560/Math.max(1,n-1||1)),w:760,h:104});
  }else if(layout==='bars'){
    for(let i=0;i<n;i++)pts.push({x:360+i*(1200/Math.max(1,n-1||1)),y:760,w:230,h:150});
  }else{
    const gap=n>1?Math.min(330,1420/(n-1)):0,start=960-gap*(n-1)/2;
    for(let i=0;i<n;i++)pts.push({x:start+i*gap,y:590+(style==='05-cyber-glitch.html'?(i%2?-90:90):0),w:n>4?270:320,h:300});
  }
  return pts;
}
function icon(ctx,name,x,y,s,color){
  ctx.save();ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(4,s*.09);ctx.lineCap='round';ctx.lineJoin='round';
  if(name==='database'){
    ctx.beginPath();ctx.ellipse(x,y-s*.28,s*.42,s*.18,0,0,6.283);ctx.stroke();
    ctx.beginPath();ctx.moveTo(x-s*.42,y-s*.28);ctx.lineTo(x-s*.42,y+s*.3);ctx.ellipse(x,y+s*.3,s*.42,s*.18,0,Math.PI,0,true);ctx.lineTo(x+s*.42,y-s*.28);ctx.stroke();
    ctx.beginPath();ctx.ellipse(x,y,s*.42,s*.18,0,0,Math.PI);ctx.stroke();
  }else if(name==='search'){
    ctx.beginPath();ctx.arc(x-s*.12,y-s*.12,s*.34,0,6.283);ctx.stroke();
    ctx.beginPath();ctx.moveTo(x+s*.14,y+s*.14);ctx.lineTo(x+s*.45,y+s*.45);ctx.stroke();
    ctx.beginPath();ctx.arc(x-s*.12,y-s*.12,s*.07,0,6.283);ctx.fill();
  }else if(name==='chip'){
    rr(ctx,x-s*.34,y-s*.34,s*.68,s*.68,s*.1);ctx.stroke();rr(ctx,x-s*.15,y-s*.15,s*.3,s*.3,s*.05);ctx.fill();
    for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(x+i*s*.22,y-s*.48);ctx.lineTo(x+i*s*.22,y-s*.34);ctx.moveTo(x+i*s*.22,y+s*.34);ctx.lineTo(x+i*s*.22,y+s*.48);ctx.moveTo(x-s*.48,y+i*s*.22);ctx.lineTo(x-s*.34,y+i*s*.22);ctx.moveTo(x+s*.34,y+i*s*.22);ctx.lineTo(x+s*.48,y+i*s*.22);ctx.stroke();}
  }else if(name==='answer'){
    ctx.beginPath();ctx.arc(x,y,s*.44,0,6.283);ctx.stroke();
    ctx.beginPath();ctx.moveTo(x-s*.24,y);ctx.lineTo(x-s*.05,y+s*.2);ctx.lineTo(x+s*.28,y-s*.24);ctx.stroke();
  }else if(name==='chat'){
    rr(ctx,x-s*.45,y-s*.32,s*.9,s*.62,s*.16);ctx.fill();
    ctx.beginPath();ctx.moveTo(x-s*.18,y+s*.3);ctx.lineTo(x-s*.24,y+s*.52);ctx.lineTo(x+s*.08,y+s*.3);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,.55)';[-.22,0,.22].forEach(dx=>{ctx.beginPath();ctx.arc(x+dx*s,y,3.5,0,6.283);ctx.fill();});
  }else{
    ctx.beginPath();ctx.arc(x,y,s*.38,0,6.283);ctx.stroke();ctx.beginPath();ctx.arc(x,y,s*.1,0,6.283);ctx.fill();
  }
  ctx.restore();
}
function arrow(ctx,x1,y1,x2,y2,color,p,label,font){
  if(p<=0)return;const x=x1+(x2-x1)*p,y=y1+(y2-y1)*p,a=Math.atan2(y2-y1,x2-x1);
  ctx.save();ctx.globalAlpha=clamp(p*1.4);ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=5;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x,y);ctx.stroke();
  if(p>.85){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-Math.cos(a-.45)*22,y-Math.sin(a-.45)*22);ctx.lineTo(x-Math.cos(a+.45)*22,y-Math.sin(a+.45)*22);ctx.closePath();ctx.fill();}
  if(label&&p>.6){ctx.font=`600 24px ${font},sans-serif`;ctx.textAlign='center';ctx.fillText(label,(x1+x2)/2+(Math.abs(y2-y1)>Math.abs(x2-x1)?54:0),(y1+y2)/2-18);}
  ctx.restore();
}
function titleBlock(ctx,o,T,FONT,align='left'){
  const v=o.visual||{},title=v.title||o.line||o.title||'本段内容',key=v.keyword||o.keyword||'';
  ctx.save();ctx.textAlign=align;ctx.textBaseline='alphabetic';
  const x=align==='center'?960:120;
  fitFont(ctx,title,1500,62,900,FONT);ctx.fillStyle=T.ink;ctx.fillText(title,x,150);
  if(key&&key!==title){ctx.fillStyle=T.accent;ctx.font=`700 34px ${FONT},sans-serif`;ctx.fillText(key,x,205);}
  ctx.fillStyle=T.accent;ctx.fillRect(align==='center'?900:120,225,120,8);ctx.restore();
}
function background(ctx,o,T,style,t){
  ctx.fillStyle=T.bg;ctx.fillRect(0,0,W,H);
  ctx.save();
  if(style==='02-math.html'){
    ctx.strokeStyle=rgba(T.ink,.08);ctx.lineWidth=1;
    for(let x=80;x<W;x+=80){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
    for(let y=80;y<H;y+=80){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
  }else if(style==='05-cyber-glitch.html'){
    for(let y=0;y<H;y+=6){ctx.fillStyle=`rgba(0,0,0,${y%24?0.05:0.13})`;ctx.fillRect(0,y,W,2);}
    ctx.fillStyle=rgba(T.accent,.12);ctx.fillRect(0,(t*260)%H,W,3);
  }else if(style==='06-ink-wash.html'){
    ctx.fillStyle=rgba(T.ink,.07);
    for(let i=0;i<4;i++){ctx.beginPath();ctx.moveTo(-100,900-i*70);ctx.bezierCurveTo(420,650-i*50,760,940-i*80,1180,720-i*45);ctx.bezierCurveTo(1500,560-i*35,1780,820-i*60,2020,680-i*50);ctx.lineTo(2020,H);ctx.lineTo(-100,H);ctx.fill();}
  }else if(style==='08-8bit.html'){
    ctx.fillStyle=rgba(T.ink,.08);
    for(let x=0;x<W;x+=48)for(let y=0;y<H;y+=48)if((x+y)%96===0)ctx.fillRect(x,y,24,24);
  }else{
    ctx.fillStyle=rgba(T.ink,.07);
    for(let x=90;x<W;x+=90)for(let y=90;y<H;y+=90){ctx.beginPath();ctx.arc(x,y,2,0,6.283);ctx.fill();}
  }
  ctx.restore();
}
function nodeCard(ctx,node,pos,p,o,T,FONT,style,color,index){
  if(p<=0)return;const e=ease(p),x=pos.x,y=pos.y+(1-e)*36,w=pos.w,h=pos.h;
  ctx.save();ctx.globalAlpha=e;
  const light=lum(T.bg)>.55,panel=rgba(T.ink,light?.06:.09),border=rgba(T.ink,.22);
  if(style==='04-whiteboard.html'){
    ctx.strokeStyle=T.ink;ctx.lineWidth=6;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(x-w/2,y-h/2+8);ctx.lineTo(x+w/2-10,y-h/2);ctx.lineTo(x+w/2,y+h/2-6);ctx.lineTo(x-w/2+8,y+h/2);ctx.closePath();ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(x-w/2+24,y+h/2-28);ctx.lineTo(x-w/2+24+(w-48)*e,y+h/2-34);ctx.stroke();
  }else if(style==='08-8bit.html'){
    ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(x-w/2+12,y-h/2+14,w,h);
    ctx.fillStyle=panel;ctx.fillRect(x-w/2,y-h/2,w,h);ctx.strokeStyle=color;ctx.lineWidth=8;ctx.strokeRect(x-w/2,y-h/2,w,h);
    ctx.fillStyle=color;for(let i=0;i<5;i++)ctx.fillRect(x-w/2+18+i*28,y-h/2+16,18,18);
  }else if(style==='10-clay-3d.html'){
    ctx.fillStyle='rgba(0,0,0,.25)';rr(ctx,x-w/2+14,y-h/2+24,w,h,34);ctx.fill();
    const g=ctx.createLinearGradient(x,y-h/2,x,y+h/2);g.addColorStop(0,rgba(T.ink,.18));g.addColorStop(1,panel);
    ctx.fillStyle=g;rr(ctx,x-w/2,y-h/2,w,h,34);ctx.fill();ctx.strokeStyle=rgba(T.ink,.18);ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle=color;rr(ctx,x-w/2,y-h/2,w,18,9);ctx.fill();
  }else if(style==='05-cyber-glitch.html'){
    ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.moveTo(x-w/2+24,y-h/2);ctx.lineTo(x+w/2,y-h/2);ctx.lineTo(x+w/2-24,y+h/2);ctx.lineTo(x-w/2,y+h/2);ctx.closePath();ctx.fill();
    ctx.strokeStyle=color;ctx.lineWidth=3;ctx.stroke();
  }else{
    ctx.fillStyle=panel;rr(ctx,x-w/2,y-h/2,w,h,style==='03-product-launch.html'?42:24);ctx.fill();
    ctx.strokeStyle=border;ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle=color;rr(ctx,x-w/2,y-h/2,w,12,6);ctx.fill();
  }
  const vertical=style==='06-ink-wash.html',compact=h<170;
  if(vertical){
    icon(ctx,node.icon,x,y-h/2+92,72,color);
    ctx.fillStyle=T.ink;ctx.textAlign='center';
    const chars=Array.from(node.label).slice(0,6);
    ctx.font=`800 46px ${FONT},serif`;chars.forEach((c,i)=>ctx.fillText(c,x,y-h/2+205+i*56));
    if(node.sub){ctx.fillStyle=rgba(T.ink,.65);ctx.font=`500 24px ${FONT},sans-serif`;ctx.fillText(node.sub,x,y+h/2-42);}
  }else if(compact){
    icon(ctx,node.icon,x-w/2+72,y,58,color);
    ctx.textAlign='left';ctx.fillStyle=T.ink;fitFont(ctx,node.label,w-170,40,800,FONT);ctx.fillText(node.label,x-w/2+128,y+(node.sub?-4:14));
    if(node.sub){ctx.fillStyle=rgba(T.ink,.65);ctx.font=`500 25px ${FONT},sans-serif`;ctx.fillText(node.sub,x-w/2+128,y+38);}
  }else{
    icon(ctx,node.icon,x,y-58,92,color);
    ctx.textAlign='center';ctx.fillStyle=T.ink;fitFont(ctx,node.label,w-36,42,800,FONT);ctx.fillText(node.label,x,y+62);
    if(node.sub){ctx.fillStyle=rgba(T.ink,.65);ctx.font=`500 26px ${FONT},sans-serif`;ctx.fillText(node.sub,x,y+104);}
  }
  ctx.restore();
}
function drawBars(ctx,nodes,pts,progress,o,T,FONT,colors){
  const vals=nodes.map((n,i)=>Number.isFinite(n.value)?n.value:(i+1)*20),max=Math.max(...vals,1);
  ctx.save();ctx.strokeStyle=rgba(T.ink,.35);ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(220,850);ctx.lineTo(1740,850);ctx.stroke();
  nodes.forEach((n,i)=>{const p=ease(progress[i]);if(p<=0)return;const h=430*(vals[i]/max)*p,x=pts[i].x;
    ctx.globalAlpha=clamp(progress[i]*1.5);ctx.fillStyle=colors[i%colors.length];rr(ctx,x-82,850-h,164,h,18);ctx.fill();
    ctx.fillStyle=T.ink;ctx.textAlign='center';fitFont(ctx,n.label,220,34,800,FONT);ctx.fillText(n.label,x,910);
    ctx.font=`700 30px ${FONT},sans-serif`;ctx.fillText(String(Math.round(vals[i]*p)),x,820-h);
    if(n.sub){ctx.fillStyle=rgba(T.ink,.62);ctx.font=`500 23px ${FONT},sans-serif`;ctx.fillText(n.sub,x,950);}
  });ctx.restore();
}
function drawCode(ctx,nodes,progress,o,T,FONT,colors){
  const v=o.visual||{};
  ctx.save();ctx.fillStyle=rgba(T.ink,.07);rr(ctx,190,285,1540,610,28);ctx.fill();ctx.strokeStyle=rgba(T.ink,.2);ctx.stroke();
  ctx.fillStyle=rgba(T.ink,.1);rr(ctx,190,285,1540,72,28);ctx.fill();
  colors.slice(0,3).forEach((c,i)=>{ctx.fillStyle=c;ctx.beginPath();ctx.arc(245+i*42,321,11,0,6.283);ctx.fill();});
  ctx.fillStyle=T.ink;ctx.font='600 27px monospace';ctx.textAlign='left';ctx.fillText(`${v.kind||'scene'}.flow`,390,331);
  const lines=[`const result = await run("${v.keyword||o.keyword||'scene'}")`];
  nodes.forEach((n,i)=>lines.push(`  .${['input','load','search','reason','output'][i]||'step'}("${n.label}"${n.sub?` /* ${n.sub} */`:''})`));
  lines.push('render(result)');
  lines.forEach((line,i)=>{
    const p=i===0?1:progress[i-1]||1;if(p<=0)return;
    ctx.globalAlpha=clamp(p*1.6);ctx.fillStyle=i===0||i===lines.length-1?T.accent:T.ink;
    ctx.font='500 34px "JetBrains Mono",monospace';
    const chars=Math.max(1,Math.floor(line.length*clamp(p*1.25)));
    ctx.fillText(line.slice(0,chars),285,455+i*68);
    ctx.fillStyle=rgba(T.ink,.4);ctx.font='500 24px monospace';ctx.fillText(String(i+1).padStart(2,'0'),230,455+i*68);
  });ctx.restore();
}
function drawMath(ctx,nodes,pts,progress,o,T,FONT,colors){
  ctx.save();ctx.strokeStyle=rgba(T.ink,.28);ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(180,850);ctx.lineTo(1760,850);ctx.moveTo(240,900);ctx.lineTo(240,300);ctx.stroke();
  ctx.strokeStyle=T.accent;ctx.lineWidth=6;ctx.beginPath();
  pts.forEach((pt,i)=>{const y=760-i*72,x=pt.x;if(i===0)ctx.moveTo(x,y);else ctx.quadraticCurveTo((pts[i-1].x+x)/2,760-(i-.5)*72-70,x,y);});
  ctx.stroke();
  nodes.forEach((n,i)=>{const p=ease(progress[i]);if(p<=0)return;const x=pts[i].x,y=760-i*72;
    ctx.globalAlpha=p;ctx.fillStyle=colors[i%colors.length];ctx.beginPath();ctx.arc(x,y,34*p+8,0,6.283);ctx.fill();
    ctx.fillStyle=T.ink;ctx.textAlign='center';fitFont(ctx,n.label,250,36,800,FONT);ctx.fillText(n.label,x,y-62);
    if(n.sub){ctx.fillStyle=rgba(T.ink,.62);ctx.font=`500 24px ${FONT},sans-serif`;ctx.fillText(n.sub,x,y+76);}
    if(i<nodes.length-1){ctx.fillStyle=T.accent;ctx.font='800 42px monospace';ctx.fillText('+',(x+pts[i+1].x)/2,y-42);}
  });ctx.restore();
}
function drawProduct(ctx,nodes,progress,o,T,FONT,colors){
  const v=o.visual||{},key=v.keyword||o.keyword||'核心概念';
  ctx.save();ctx.textAlign='center';
  const glow=ctx.createRadialGradient(960,500,40,960,500,520);
  glow.addColorStop(0,rgba(T.accent,.28));glow.addColorStop(1,rgba(T.accent,0));
  ctx.fillStyle=glow;ctx.fillRect(380,0,1160,980);
  ctx.strokeStyle=rgba(T.ink,.18);ctx.lineWidth=2;
  [210,300,390].forEach((r,i)=>{ctx.beginPath();ctx.ellipse(960,505,r*1.55,r*.62,-.12,0,6.283);ctx.stroke();});
  fitFont(ctx,key,980,104,900,FONT);ctx.fillStyle=T.ink;ctx.fillText(key,960,535);
  ctx.fillStyle=rgba(T.ink,.62);ctx.font=`500 30px ${FONT},sans-serif`;ctx.fillText(v.title||o.line||'',960,600);
  const totalW=nodes.length*300+(nodes.length-1)*24,start=960-totalW/2;
  nodes.forEach((n,i)=>{const p=ease(progress[i]);if(p<=0)return;const x=start+i*324,y=820+(1-p)*30;
    ctx.globalAlpha=p;ctx.fillStyle=rgba(T.ink,.08);rr(ctx,x,y,300,112,56);ctx.fill();
    ctx.strokeStyle=colors[i%colors.length];ctx.lineWidth=3;ctx.stroke();
    icon(ctx,n.icon,x+58,y+56,54,colors[i%colors.length]);
    ctx.textAlign='left';ctx.fillStyle=T.ink;fitFont(ctx,n.label,190,34,800,FONT);ctx.fillText(n.label,x+98,y+52);
    if(n.sub){ctx.fillStyle=rgba(T.ink,.62);ctx.font=`500 22px ${FONT},sans-serif`;ctx.fillText(n.sub,x+98,y+84);}
    ctx.textAlign='center';
  });ctx.restore();
}
function draw(ctx,t,o){
  if(!(o.visual&&Array.isArray(o.visual.nodes)&&o.visual.nodes.length)&&/四季|季节|地球公转|太阳直射/.test(o.text||''))return false;
  const style=o.style,T=o.T,FONT=o.FONT,nodes=nodesOf(o),layout=layoutOf(o,nodes);
  const duration=Math.max(.1,o.duration||3),colors=[T.accent,T.second||'#ffcf5c','#2ec4b6','#7c8cff','#ff7aa2'];
  const progress=nodes.map((n,i)=>{
    const at=n.at==null?i*.32:n.at*3/duration;
    return clamp((t-at)/.38);
  });
  background(ctx,o,T,style,t);
  titleBlock(ctx,o,T,FONT,style==='03-product-launch.html'||style==='11-vertical-short.html'?'center':'left');
  if(style==='09-code-screencast.html'){drawCode(ctx,nodes,progress,o,T,FONT,colors);return true;}
  if(style==='03-product-launch.html'&&layout==='flow'){drawProduct(ctx,nodes,progress,o,T,FONT,colors);return true;}
  if(style==='02-math.html'&&layout!=='compare'){drawMath(ctx,nodes,positions('flow',nodes.length,style),progress,o,T,FONT,colors);return true;}
  const pts=positions(layout,nodes.length,style);
  if((layout==='bars'||(style==='07-data-viz.html'&&layout==='flow'))&&style!=='06-ink-wash.html'&&style!=='11-vertical-short.html'){
    drawBars(ctx,nodes,pts,progress,o,T,FONT,colors);return true;
  }
  if(layout==='compare'){
    ctx.save();ctx.fillStyle=T.accent;ctx.beginPath();ctx.arc(960,590,58,0,6.283);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 34px monospace';ctx.textAlign='center';ctx.fillText('VS',960,603);ctx.restore();
  }
  const edges=o.visual&&Array.isArray(o.visual.edges)&&o.visual.edges.length?o.visual.edges:
    (layout==='flow'||layout==='timeline'||layout==='stack'?nodes.slice(1).map((_,i)=>({from:i,to:i+1})):[]);
  edges.forEach(e=>{
    const a=pts[e.from],b=pts[e.to];if(!a||!b)return;
    const vertical=Math.abs(b.y-a.y)>Math.abs(b.x-a.x);
    const dirX=b.x>=a.x?1:-1,dirY=b.y>=a.y?1:-1;
    arrow(ctx,a.x+(vertical?0:dirX*a.w/2),a.y+(vertical?dirY*a.h/2:0),b.x-(vertical?0:dirX*b.w/2),b.y-(vertical?dirY*b.h/2:0),
      T.accent,progress[e.to],e.label||'',FONT);
  });
  if(layout==='hub')pts.forEach((pt,i)=>arrow(ctx,960,590,pt.x,pt.y,T.accent,progress[i],'',FONT));
  nodes.forEach((n,i)=>nodeCard(ctx,n,pts[i],progress[i],o,T,FONT,style,colors[i%colors.length],i));
  if(layout==='hub'){
    ctx.save();ctx.fillStyle=T.accent;ctx.beginPath();ctx.arc(960,590,118,0,6.283);ctx.fill();
    ctx.fillStyle=lum(T.accent)>.62?'#171512':'#fff';ctx.textAlign='center';fitFont(ctx,(o.visual&&o.visual.keyword)||o.keyword||'核心',190,38,900,FONT);
    ctx.fillText((o.visual&&o.visual.keyword)||o.keyword||'核心',960,605);ctx.restore();
  }
  if(style==='08-8bit.html'){
    const done=progress.filter(p=>p>.8).length,x=260+done*300;
    ctx.save();ctx.fillStyle=T.accent;ctx.fillRect(x,930,54,54);ctx.fillStyle=T.ink;ctx.fillRect(x+12,944,10,10);ctx.fillRect(x+34,944,10,10);
    ctx.fillStyle=rgba(T.ink,.25);ctx.fillRect(220,1000,1480,18);ctx.fillStyle=T.accent;ctx.fillRect(220,1000,1480*clamp(t/3),18);ctx.restore();
  }
  return true;
}
window.SemanticScene={draw};
})();
