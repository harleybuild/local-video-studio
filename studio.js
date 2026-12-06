/* Local Video Studio — studio logic, no server needed for preview.
   Preview drives the style iframe with renderFrame(t), the same
   function the Playwright renderer calls. Rendering itself stays
   local on the Mac: Node + Playwright + FFmpeg. */
// 各平台的启动命令不一样：Windows 双击 start.bat，macOS/Linux 跑 bash start.sh。
// 报错提示里别写死 bash start.sh，Windows 用户照抄会跑不通。
const IS_WIN = (navigator.platform || '').toLowerCase().includes('win');
const START_CMD = IS_WIN ? 'start.bat' : 'bash start.sh';
const THEMES = [
  {id:'coral-noir', name:'珊瑚暗夜', en:'Coral Noir', mode:'dark', bg:'#0e0e0d', ink:'#f5f0e8', accent:'#d97757', second:'#ffcf5c', use:'默认 · 产品与科技发布', surface:'#171715', surface2:'#201f1c', line:'#2e2c28', muted:'#a39d92', faint:'#6f6a61'},
  {id:'claude-light', name:'橙光白', en:'Claude Light', mode:'light', bg:'#f4efe6', ink:'#2a2724', accent:'#d97757', second:'#c9a45a', use:'品牌 · 知识 · 访谈', surface:'#fffdf7', surface2:'#efe9db', line:'#ddd5c4', muted:'#6f685c', faint:'#a39a8a'},
  {id:'aqua-morandi', name:'水蓝白 · 莫兰迪', en:'Aqua Morandi', mode:'light', bg:'#eef4f2', ink:'#24343a', accent:'#7fb3a8', second:'#e6c2c6', use:'生活 · 轻科技', surface:'#fffdf7', surface2:'#efe9db', line:'#ddd5c4', muted:'#6f685c', faint:'#a39a8a'},
  {id:'amber-noir', name:'琥珀黑金', en:'Amber Noir', mode:'dark', bg:'#12100c', ink:'#f5ead2', accent:'#c9a45a', second:'#8f6b3d', use:'高端 · 年度片', surface:'#171715', surface2:'#201f1c', line:'#2e2c28', muted:'#a39d92', faint:'#6f6a61'},
  {id:'blueprint-stone', name:'蓝图纸', en:'Blueprint Stone', mode:'light', bg:'#e8edf2', ink:'#1c2a44', accent:'#2456d6', second:'#c2452d', use:'工程 · 建筑 · 数据', surface:'#fffdf7', surface2:'#efe9db', line:'#ddd5c4', muted:'#6f685c', faint:'#a39a8a'},
  {id:'graphite-signal', name:'石墨信号', en:'Graphite Signal', mode:'dark', bg:'#16181a', ink:'#eef1f2', accent:'#ff4a1f', second:'#3d68ff', use:'开发者 · 硬科技', surface:'#171715', surface2:'#201f1c', line:'#2e2c28', muted:'#a39d92', faint:'#6f6a61'},
  {id:'celadon-paper', name:'青瓷白', en:'Celadon Paper', mode:'light', bg:'#eef0e6', ink:'#22302e', accent:'#06525c', second:'#8fb9bc', use:'东方 · 文化 · 极简', surface:'#fffdf7', surface2:'#efe9db', line:'#ddd5c4', muted:'#6f685c', faint:'#a39a8a'},
  {id:'crimson-theater', name:'绯墨剧场', en:'Crimson Theater', mode:'dark', bg:'#140a0c', ink:'#f2e8e4', accent:'#b11226', second:'#e2e2e2', use:'时尚 · 艺术 · 预告', surface:'#171715', surface2:'#201f1c', line:'#2e2c28', muted:'#a39d92', faint:'#6f6a61'},
  {id:'whiteboard-light', name:'白板 · 浅', en:'Whiteboard Light', mode:'light', bg:'#f4efe6', ink:'#2a2724', accent:'#c0392b', second:'#2f6fd0', use:'知识讲解 · 教程', surface:'#fffdf7', surface2:'#efe9db', line:'#ddd5c4', muted:'#6f685c', faint:'#a39a8a'},
  {id:'whiteboard-dark', name:'白板 · 深', en:'Whiteboard Dark', mode:'dark', bg:'#20211f', ink:'#f5f0e8', accent:'#ffcf5c', second:'#7fb3a8', use:'深夜拆解 · 深度讲解', surface:'#171715', surface2:'#201f1c', line:'#2e2c28', muted:'#a39d92', faint:'#6f6a61'},
];
const STYLES = [
  {n:'01', id:'flat-science', file:'01-flat-science.html', name:'扁平科普', title:'为什么会有四季？', tech:'Canvas 2D · 轨道 · 星空粒子', sound:'马林巴'},
  {n:'02', id:'math', file:'02-math.html', name:'数学动画', title:'傅里叶级数：用圆作画', tech:'Canvas 2D · DFT 本轮 · KaTeX 公式', sound:'FM 电钢琶音'},
  {n:'03', id:'product-launch', file:'03-product-launch.html', name:'极简发布会', title:'更轻。更快。更聪明。', tech:'Three.js 金属环 · 环境反射 · LED 光环', sound:'808 + FM 钟声'},
  {n:'04', id:'whiteboard', file:'04-whiteboard.html', name:'手绘白板', title:'如何用 AI 做一支视频？', tech:'SVG stroke-dashoffset · 沸腾线', sound:'尤克里里 + 笔尖声'},
  {n:'05', id:'cyber-glitch', file:'05-cyber-glitch.html', name:'赛博故障', title:'未来 · 已编译', tech:'Canvas 2D · RGB 分离 · 切片', sound:'失真锯齿贝斯'},
  {n:'06', id:'ink-wash', file:'06-ink-wash.html', name:'水墨国风', title:'山水之间', tech:'Canvas 2D · fbm 山峦 · 墨色渐变', sound:'古筝 + 太鼓 + 笛子'},
  {n:'07', id:'data-viz', file:'07-data-viz.html', name:'数据可视化', title:'播放量竞速', tech:'Canvas 2D · 条形竞赛 · 玻璃卡', sound:'方波琶音 + 滴答'},
  {n:'08', id:'pixel-8bit', file:'08-8bit.html', name:'8-bit 像素', title:'STAGE CLEAR!', tech:'240×135 低分辨率 · pixelated', sound:'芯片音乐'},
  {n:'09', id:'code-screencast', file:'09-code-screencast.html', name:'代码录屏', title:'t = 当前时间（秒）', tech:'编辑器 UI · 逐字文本 · 实时预览', sound:'lo-fi 电钢 + 键盘声'},
  {n:'10', id:'clay-3d', file:'10-clay-3d.html', name:'Three.js 3D', title:'3D 质感', tech:'Three.js 粘土结 · 透射玻璃 · 软阴影', sound:'FM 钟声 + boing'},
  {n:'11', id:'vertical-short', file:'11-vertical-short.html', name:'竖屏短视频', title:'用代码做视频有多快？', tech:'Canvas 2D · 手机壳 · 弹出卡片', sound:'808 + 超级锯齿'},
];
const CHORDS = ['Am / F','C / G','F / G','C / F','Am / G','Am / Em','Dm / E','C / G','Dm / G','F / G','Am / F'];
const QA = [
  ['每段帧数 = 时长 × 30，总数 = (8 + 段数 × (1+每段秒数) + 1 + 2 + 6) × 30','ffprobe -count_frames 核对，错一帧就停'],
  ['首帧已满，不黑屏','主视觉 + 标题 + 底色在 t=0 已成立'],
  ['字体无缺字','document.fonts.check()，中文字形齐全'],
  ['无控制台报错、无 404','包括 favicon；字体、KaTeX、Three.js 同源'],
  ['确定性检查','grep：无 CSS 动画、rAF、Date.now、Math.random'],
  ['5 张静帧 + 1fps contact sheet','每段 t=0.2/0.8/1.4/2.0/2.6'],
  ['频谱图卡点在 30ms 内','大字卡降到 6%，风格段第一帧给重击'],
  ['2-pass 编码','H.264 yuv420p 3400kbps，AAC 192k，峰值 -0.6 dBFS'],
];
const DEFAULT_SCRIPT='# 一段话一个画面，空一行就是下一段。\n\n大模型经常一本正经地胡说八道，其实给它配一本外挂知识库就能解决。\n\n纯大模型就像闭卷考试，而 RAG 则是让它带着你的资料去开卷作答。';
const MUSIC_KEYS={Am:{label:'A 小调',offset:0,table:['Am / F','C / G','F / G','C / F','Am / G','Am / Em','Dm / E','C / G','Dm / G','F / G','Am / F']},C:{label:'C 大调',offset:3,table:['C / G','Am / F','F / G','C / F','Am / G','F / C','Dm / G','C / G','Am / F','F / G','C / Am']},Dm:{label:'D 小调',offset:5,table:['Dm / Bb','F / C','Gm / Dm','Bb / F','Dm / C','F / Bb','Gm / C','Dm / Bb','F / C','Gm / Dm','Dm / F']},Em:{label:'E 小调',offset:7,table:['Em / C','G / D','Am / Em','C / G','Em / D','G / C','Am / D','Em / C','G / D','Am / Em','Em / G']},G:{label:'G 大调',offset:-2,table:['G / D','Em / C','C / D','G / Em','Am / D','C / G','Em / D','G / C','Am / C','D / G','G / Em']},F:{label:'F 大调',offset:8,table:['F / C','Dm / Bb','Bb / F','F / Dm','Gm / C','Bb / F','Dm / C','F / Bb','Gm / F','C / F','F / Dm']}};
const MUSIC_MOODS={light:'轻快',steady:'沉稳',energetic:'激昂'};
function cleanMusic(m){
  const d={bpm:120,key:'Am',mood:'light'};
  if(!m||typeof m!=='object') return d;
  const bpm=Math.min(140,Math.max(80,Math.round(+m.bpm)||120));
  return {bpm, key:MUSIC_KEYS[m.key]?m.key:'Am', mood:MUSIC_MOODS[m.mood]?m.mood:'light'};
}
let state = {filmParts:{opening:false,card:false,review:false,flash:false,ending:false,impact:false}, theme:'coral-noir', font:'default', tlSpan:'segment', style:STYLES[0], mode:'showcase', showcaseSource:'text', showcaseStyleOverrides:{}, showcaseSegLen:0, showcaseMaxRounds:0, aspect:'16:9', fps:30, playing:false, playT:0, segLen:3, segCount:11, music:{bpm:120,key:'Am',mood:'light'}, assetFilter:'all'};
function escHtml(v){ return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
/* ---- 影片时长是全局的，不跟项目走：存在浏览器本地，切项目也不变 ---- */
function loadFilm(){
  try{ const f=JSON.parse(localStorage.getItem('avt-film')||'null');
    if(f && +f.segLen>=2 && +f.segLen<=6 && +f.segCount>=1 && +f.segCount<=11) return {segLen:+f.segLen, segCount:+f.segCount};
  }catch(e){}
  return null;
}
function saveFilm(){ try{ localStorage.setItem('avt-film', JSON.stringify({segLen:state.segLen, segCount:state.segCount})); }catch(e){} }
const _film=loadFilm();
if(_film){ state.segLen=_film.segLen; state.segCount=_film.segCount; }

const $ = s => document.querySelector(s);
function fitPreview(){
  const view=$('#stageView'); if(!view) return;
  const vertical=state.aspect==='9:16';
  const cw=vertical?1080:1920, ch=vertical?1920:1080;
  const maxH=vertical?720:Infinity;
  let scale=view.clientWidth/cw;
  if(ch*scale>maxH) scale=maxH/ch;
  frame.style.width=cw+'px'; frame.style.height=ch+'px';
  frame.style.transform='scale('+scale+')';
  view.style.height=(ch*scale)+'px';
  view.style.maxWidth=(cw*scale)+'px';
  view.style.margin=vertical?'0 auto':'';
  const card=$('#cardFrame'), box=card&&card.parentElement;
  if(card&&box){ const cs=box.clientWidth/1920; card.style.width='1920px'; card.style.height='1080px'; card.style.transform='scale('+cs+')'; box.style.height=(1080*cs)+'px'; }
}
window.addEventListener('resize', fitPreview);

function applyTheme(t){
  $('#themeName').textContent=`${t.name} · ${t.id}`;
  const r=document.documentElement;
  r.dataset.theme=t.mode;
  r.style.setProperty('--bg', t.bg);
  r.style.setProperty('--surface', t.surface);
  r.style.setProperty('--surface2', t.surface2);
  r.style.setProperty('--line', t.line);
  r.style.setProperty('--ink', t.ink);
  r.style.setProperty('--muted', t.muted);
  r.style.setProperty('--faint', t.faint);
  r.style.setProperty('--paper', t.mode==='light' ? t.bg : '#f4efe6');
  r.style.setProperty('--coral', t.accent);
  r.style.setProperty('--coral-soft', t.accent);
  r.style.setProperty('--gold', t.second);
}
/* ---- Web Audio 配乐试听：120 BPM，浏览器里直接合成，不用等渲染 ---- */
let audioCtx=null, musicTimer=null, musicNextBar=0, musicBar=0;
const CHORD_FREQS=[[110,130.81,164.81],[87.31,110,130.81],[130.81,164.81,196],[98,123.47,146.83]];
function ensureAudio(){
  if(!audioCtx) audioCtx=new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  return audioCtx;
}
function noiseBuffer(ctx){
  const b=ctx.createBuffer(1, ctx.sampleRate*0.5, ctx.sampleRate), d=b.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  return b;
}
function kick(ctx,t){ const o=ctx.createOscillator(),g=ctx.createGain(); o.type='sine'; o.frequency.setValueAtTime(150,t); o.frequency.exponentialRampToValueAtTime(48,t+0.12); g.gain.setValueAtTime(0.9,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.22); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+0.25); }
function hat(ctx,t,open){ const src=ctx.createBufferSource(); src.buffer=noiseBuffer(ctx); const f=ctx.createBiquadFilter(); f.type='highpass'; f.frequency.value=7500; const g=ctx.createGain(); const d=open?0.18:0.05; g.gain.setValueAtTime(0.22,t); g.gain.exponentialRampToValueAtTime(0.001,t+d); src.connect(f).connect(g).connect(ctx.destination); src.start(t); src.stop(t+d+0.02); }
function snare(ctx,t){ const src=ctx.createBufferSource(); src.buffer=noiseBuffer(ctx); const f=ctx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=1800; const g=ctx.createGain(); g.gain.setValueAtTime(0.5,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.16); src.connect(f).connect(g).connect(ctx.destination); src.start(t); src.stop(t+0.18); }
function bass(ctx,t,freq,dur){ const o=ctx.createOscillator(),g=ctx.createGain(); o.type='triangle'; o.frequency.value=freq; g.gain.setValueAtTime(0.35,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+dur+0.02); }
function pad(ctx,t,freqs,dur){ for(const f of freqs){ const o=ctx.createOscillator(),g=ctx.createGain(); o.type='sine'; o.frequency.value=f*2; g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(0.07,t+0.1); g.gain.linearRampToValueAtTime(0.0001,t+dur); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+dur+0.02); } }
function musicBeat(){ return 60/(state.music?.bpm||120); }
function scheduleBar(ctx, start, bar){
  const beat=musicBeat(), chord=CHORD_FREQS[bar%CHORD_FREQS.length]
    .map(f=>f*Math.pow(2,(MUSIC_KEYS[state.music?.key||'Am']?.offset||0)/12));
  pad(ctx, start, chord, beat*6);
  for(let i=0;i<6;i++){
    const t=start+i*beat;
    kick(ctx,t);
    hat(ctx,t+beat/2,false);
    if(i===1||i===4) snare(ctx,t);
    if(i%2===0) bass(ctx,t,chord[0],beat*1.8);
  }
}
function startMusic(){
  const ctx=ensureAudio(); stopMusic(true);
  musicBar=0; musicNextBar=ctx.currentTime+0.08;
  const barLen=musicBeat()*6;
  scheduleBar(ctx, musicNextBar, musicBar++);
  musicNextBar+=barLen;
  musicTimer=setInterval(()=>{ scheduleBar(ctx, musicNextBar, musicBar++); musicNextBar+=barLen; }, barLen*1000);
  const b=$('#musicBtn'); if(b) b.textContent='■ 停止试听';
}
function stopMusic(silent){
  if(musicTimer){ clearInterval(musicTimer); musicTimer=null; }
  if(audioCtx && !silent){ /* 让已排好的音自然收尾，不强行断 */ }
  const b=$('#musicBtn'); if(b) b.textContent='▶ 试听配乐';
}

const frame = $('#stageFrame'), scrub = $('#scrub');
/* iframe 换 src 会往联合 history 里加一项：后退键会先卡在预览 iframe 的历史里，
   地址栏 hash 不动，路由的后退就失灵了。已经加载过的 iframe 用 location.replace() 换页，
   画出来的内容一样，只是不产生新历史项；还没加载完（about:blank）时直接设 src。 */
function setFrameSrc(f,url){
  try{
    const w=f.contentWindow;
    if(w&&w.location&&w.location.href&&!w.location.href.startsWith('about:')){ w.location.replace(url); return; }
  }catch(e){}
  f.src=url;
}

function updateThemeCurrent(t){
  const n=$('#themeCurrentName'); if(n) n.textContent=`${t.name} · ${t.id}`;
  const sw=$('#themeCurrentSw'); if(sw) sw.innerHTML=`<i style="background:${t.bg};border:1px solid #444"></i><i style="background:${t.accent}"></i><i style="background:${t.second}"></i><i style="background:${t.ink}"></i>`;
}
function renderThemes(){
  updateThemeCurrent(THEMES.find(x=>x.id===state.theme)||THEMES[0]);
  $('#themeGrid').innerHTML = THEMES.map(t=>`<button class="theme ${t.id===state.theme?'active':''}" data-theme="${t.id}" type="button">
    <span class="sw"><i style="background:${t.bg};border:1px solid #444"></i><i style="background:${t.accent}"></i><i style="background:${t.second}"></i><i style="background:${t.ink}"></i></span>
    <b>${t.name}</b><span>${t.en} · ${t.use}</span></button>`).join('');
  document.querySelectorAll('.theme').forEach(b=>b.onclick=()=>{
    state.theme=b.dataset.theme;
    applyTheme(THEMES.find(x=>x.id===state.theme));
    renderThemes(); loadStyle(); updateCard(); updateCmd();
    markParamsChanged();
    saveProjectSoon({theme:state.theme});
  });
}
function renderStyles(){
  $('#styleGrid').innerHTML = STYLES.map(s=>`<button class="style ${s.n===state.style.n?'active':''}" data-n="${s.n}" type="button">
    <span class="num">${s.n}</span><span><b>${s.name} — ${s.title}</b><span>${s.tech} · ${s.sound}</span></span><span class="tag">${s.sound}</span></button>`).join('');
  document.querySelectorAll('.style').forEach(b=>b.onclick=()=>{
    state.style=STYLES.find(x=>x.n===b.dataset.n); renderStyles(); loadStyle();
  });
}
function loadStyle(){
  const s=state.style;
  $('#previewTitle').textContent=`${s.n} · ${s.name} — ${s.title}`;
  setFrameSrc(frame,`styles/${s.file}?theme=${state.theme}&font=${state.font}`);
  state.playT=0; scrub.value=0; $('#previewChip').textContent='t = 0.00s / 3.00s';
  // 大字卡就是当前这段的卡：编号跟段走，改风格时卡的编号也跟着换
  const ci=$('#cardIndex'); if(ci) ci.value=s.n;
  updateCard();
  renderTimeline();
}
function setT(t){
  state.playT=t; scrub.value=t;
  $('#previewChip').textContent=`t = ${t.toFixed(2)}s / 3.00s`;
  try{ const w=frame.contentWindow; if(w && typeof w.renderFrame==='function') w.renderFrame(t); }catch(e){}
}
function filmTotal(){ return 8 + state.segCount*(1+state.segLen) + 1 + 2 + 6; }
function segTotal(){ return 1+state.segLen; }
function activeFilmTotal(){
  return state.mode==='showcase' && state.showcaseSource==='text'
    ? textFilmTotal(parseShowcaseText()) : filmTotal();
}
function filmPartsText(){
  const fp=state.filmParts||{};
  const bits=[];
  if(fp.opening) bits.push('开场 8s');
  if(fp.card) bits.push('每轮大字卡 1s');
  bits.push('风格段');
  if(fp.review) bits.push('回顾卡 1s');
  if(fp.flash) bits.push('闪切 2s');
  if(fp.ending) bits.push('结尾 6s');
  return bits.join(' + ');
}
function updateFilmLabels(){
  const total=filmTotal(), seg=segTotal();
  const rounds=parseShowcaseText();
  const textTotal=textFilmTotal(rounds);
  const isTextShowcase=state.mode==='showcase' && state.showcaseSource==='text';
  const shownTotal=isTextShowcase?textTotal:total;
  const ms=$('#modeShowcase'); if(ms) ms.textContent='展示片模式';
  const tf=document.querySelector('#tlToggle .tl-btn[data-tl="film"]'); if(tf) tf.textContent=`整片 ${formatSeconds(shownTotal)}`;
  const ts=document.querySelector('#tlToggle .tl-btn[data-tl="segment"]'); if(ts) ts.textContent=`本段 ${seg}s`;
  const rf=$('#runSegFilmBtn'); if(rf) rf.textContent=`出本段成片（${seg} 秒）`;
  const ff=$('#runFilmBtn'); if(ff) ff.textContent=isTextShowcase?`按文本渲整片 ${formatSeconds(textTotal)}`:`渲固定模板 ${total} 秒`;
  const rr=$('#runRenderBtn'); if(rr) rr.textContent=`一键渲 ${state.segLen} 秒`;
  const totalRounds=rounds.totalRounds||rounds.length;
  const fh=$('#filmTotalHint');
  if(fh) fh.textContent=isTextShowcase
    ? `文本共拆 ${totalRounds} 轮，本次用 ${rounds.length} 轮，整片约 ${formatSeconds(textTotal)}（${filmPartsText()}）`
    : `固定模板整片共 ${total} 秒（开场 8s + ${state.segCount} 轮 × ${seg} 秒 + 闪切 3s + 结尾 6s）`;
  const sn=$('#stageNote');
  if(sn && state.mode==='showcase') sn.textContent=isTextShowcase
    ? `展示片模式：左侧文本拆成 ${totalRounds} 轮，本次用 ${rounds.length} 轮，每轮一段带正文的风格画面（${filmPartsText()}），整片约 ${formatSeconds(textTotal)}。上面是实时预览，拖时间轴就能看每一帧。`
    : `展示片模式：固定模板，开场 8s + ${state.segCount} 轮大字卡 + 风格段 + 闪切 3s + 结尾 6s，整片 ${total} 秒。上面是实时预览，拖时间轴就能看每一帧。`;
  const cf=$('#chipFrames'); if(cf) cf.textContent=`${state.music.bpm} BPM · ${MUSIC_KEYS[state.music.key].label} · ${Math.round(shownTotal*state.fps)} 帧`;
  const mh=$('#musicHead'); if(mh) mh.textContent=`配乐 · ${state.music.bpm} BPM`;
  const mk=$('#musicKeyLabel'); if(mk) mk.textContent=`${MUSIC_KEYS[state.music.key].label} · ${MUSIC_MOODS[state.music.mood]}`;
  document.querySelectorAll('[data-showcase-source]').forEach(b=>b.classList.toggle('active',b.dataset.showcaseSource===state.showcaseSource));
  const row=$('#templateDurationRow'); if(row) row.hidden=!(state.mode==='showcase' && state.showcaseSource==='template');
  const textRow=$('#textDurationRow'); if(textRow) textRow.hidden=!isTextShowcase;
  const rb=$('#renderTextFilmBtn');
  if(rb){ rb.textContent=rounds.length?`一键生成展示片 · ${formatSeconds(textTotal)}`:'一键生成展示片'; rb.disabled=!rounds.length||rounds.length>60; }
  const st=$('#showcaseTextStatus');
  if(st) st.textContent=!rounds.length
    ? '先在上面输入文本，一段话就是一轮画面。'
    : rounds.length>60
      ? `文本拆出了 ${totalRounds} 段，最多先做 60 段，请把“文本用几段”设为 60 以内，或拆成两个项目。`
      : totalRounds>rounds.length
        ? `已拆成 ${totalRounds} 轮，只用前 ${rounds.length} 轮；模板先按内容自动判断，每段都能单独改。`
        : `已拆成 ${rounds.length} 轮：模板先按内容自动判断，每段都能单独改，选回“自动”就恢复判断。`;
}
function renderTimeline(){
  const tl=$('#timeline');
  const tgl=$('#tlToggle'); if(tgl) tgl.style.display=state.mode==='showcase'?'flex':'none';
  if(state.mode==='showcase' && state.tlSpan==='segment'){
    // 默认看本段：1 秒大字卡 + segLen 秒风格段，跟现在预览的这段对得上
    const s=state.style, seg=segTotal();
    const cw=(100/seg).toFixed(1), sw=(100*state.segLen/seg).toFixed(1);
    tl.innerHTML=`<div class="tl-card" style="width:${cw}%"></div><div class="tl-style" style="width:${sw}%"></div>`;
    $('#timelineTotal').textContent=`本段 ${seg.toFixed(2)}s · ${seg*state.fps} 帧`;
    $('#timelineLegend').innerHTML=`<span><i style="background:#d97757"></i>大字卡 1s</span><span><i style="background:#3f6d8a"></i>风格 ${s.n} ${s.name} ${state.segLen}s</span>`;
    $('#timelineHint').textContent=`本段 = 1 秒大字卡 + ${state.segLen} 秒风格段，就是上面预览的这段。想看整片结构再切「整片 ${filmTotal()}s」。`;
  } else if(state.mode==='showcase' && state.showcaseSource==='text'){
    const rounds=parseShowcaseText();
    const total=textFilmTotal(rounds);
    const pct=v=>(100*v/total).toFixed(2);
    const fp=state.filmParts;
    tl.innerHTML=(fp.opening?`<div class="tl-open" style="width:${pct(8)}%"></div>`:'')
      +rounds.map(r=>(fp.card?`<div class="tl-card" style="width:${pct(1)}%"></div>`:'')+`<div class="tl-style" style="width:${pct(r.dur)}%"></div>`).join('')
      +(fp.review?`<div class="tl-card" style="width:${pct(1)}%"></div>`:'')
      +(fp.flash?`<div class="tl-flash" style="width:${pct(2)}%"></div>`:'')
      +(fp.ending?`<div class="tl-end" style="width:${pct(6)}%"></div>`:'');
    $('#timelineTotal').textContent=`总计 ${total.toFixed(2)}s · ${Math.round(total*state.fps)} 帧 · ${rounds.length} 段文本`;
    $('#timelineLegend').innerHTML='<span><i style="background:#3f6d8a"></i>文本风格段</span>'+(fp.opening?'<span>开场 8s</span>':'')+(fp.card?'<span>大字卡 1s/段</span>':'')+(fp.review?'<span>回顾卡</span>':'')+(fp.flash?'<span>闪切 2s</span>':'')+(fp.ending?'<span>结尾 6s</span>':'');
    $('#timelineHint').textContent=rounds.length
      ? `整片按文本走：${rounds.length} 段风格画面，可选部件在文本面板里勾选，总计 ${formatSeconds(total)}。`
      : '先输入文本，这里会按段落生成整片时间线。';
  } else if(state.mode==='showcase'){
    const total=filmTotal();
    const cw=(100/total).toFixed(2), sw=(100*state.segLen/total).toFixed(2);
    const ow=(100*8/total).toFixed(2), mw=(100*1/total).toFixed(2), fw=(100*2/total).toFixed(2), ew=(100*6/total).toFixed(2);
    tl.innerHTML=`<div class="tl-open" style="width:${ow}%"></div>`+Array.from({length:state.segCount},()=>`<div class="tl-card" style="width:${cw}%"></div><div class="tl-style" style="width:${sw}%"></div>`).join('')+`<div class="tl-card" style="width:${mw}%"></div><div class="tl-flash" style="width:${fw}%"></div><div class="tl-end" style="width:${ew}%"></div>`;
    $('#timelineTotal').textContent=`总计 ${total.toFixed(2)}s · ${total*state.fps} 帧`;
    $('#timelineLegend').innerHTML=`<span><i style="background:#8a8578"></i>开场 8s</span><span><i style="background:#d97757"></i>大字卡 1s ×${state.segCount}</span><span><i style="background:#3f6d8a"></i>风格段 ${state.segLen}s ×${state.segCount}</span><span><i style="background:#d97757"></i>还有更多？ 1s</span><span><i style="background:#ffcf5c"></i>闪切 2s</span><span><i style="background:#8a8578"></i>结尾 6s</span>`;
    $('#timelineHint').textContent=`整片 = 开场 8s + ${state.segCount} 轮 × (1 秒卡 + ${state.segLen} 秒风格) + 1 秒“还有更多？” + 闪切 2s + 结尾 6s = ${total} 秒。`;
  } else {
    const shots=parseNarration();
    const total=shots.reduce((a,s)=>a+s.dur,0);
    tl.innerHTML=shots.map(s=>`<div class="tl-style" style="width:${(s.dur/total*100).toFixed(1)}%"></div>`).join('') || '<div class="tl-style" style="width:100%"></div>';
    $('#timelineTotal').textContent=`总计 ${total.toFixed(2)}s · ${Math.round(total*state.fps)} 帧 · ${shots.length} 镜头`;
    $('#timelineLegend').innerHTML=shots.map((s,i)=>`<span><i style="background:#3f6d8a"></i>${String(i+1).padStart(2,'0')} ${escHtml(s.type)} ${s.dur.toFixed(1)}s</span>`).join('');
    $('#timelineHint').textContent='口播模式：时间按句子走。录音用 silencedetect 切句；没录音按字数比例兜底，+0.15s 垫片，最短 0.8s。';
  }
  updateFilmLabels();
}
function parseScriptBlock(block){
  const lines=block.split('\n').map(x=>x.trim()).filter(Boolean);
  const head=lines[0]||'';
  const isHead=/^\s*(\[\d+\]|\([\w-]+\)|[^|]*\|\s*关键词)/.test(head);
  if(!isHead) return {type:'',title:'',keyword:'',body:lines.join(' '),lines};
  const type=(head.match(/\(([^)]+)\)/)||[])[1]||'';
  const beforeBar=head.split('|')[0].replace(/^\s*\[\d+\]\s*/,'').replace(/\([^)]+\)/,'').trim();
  const kwMatch=head.match(/关键词\s*[:：]\s*([^|]+)/);
  const keyword=kwMatch?kwMatch[1].split(/[\/、,，]/)[0].trim():'';
  return {type,title:beforeBar,keyword,body:lines.slice(1).join(' ').trim()||beforeBar,lines};
}
function scriptBlocks(script){
  const text=String(script??$('#narration')?.value??'')
    .split('\n').filter(line=>!line.trim().startsWith('#')).join('\n');
  return text.split(/\n\s*\n/).map(b=>b.trim()).filter(Boolean);
}
function parseNarration(script){
  return scriptBlocks(script).map(block=>{
    const parsed=parseScriptBlock(block);
    const body=parsed.body;
    const chars=body.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g,'').length;
    const dur=Math.max(0.8, chars/4.5 + 0.15);
    return {type:parsed.type||'big_card', title:parsed.title, keyword:parsed.keyword, dur, text:body};
  });
}
function splitLongText(text,maxChars=48){
  const sentences=String(text).match(/[^。！？!?；;]+[。！？!?；;]?/g)||[String(text)];
  const chunks=[]; let cur='';
  const pushLong=value=>{
    let rest=value.trim();
    while(rest.length>maxChars){ chunks.push(rest.slice(0,42).trim()); rest=rest.slice(42).trim(); }
    if(rest) chunks.push(rest);
  };
  for(const raw of sentences){
    const sentence=raw.trim(); if(!sentence) continue;
    if(sentence.length>maxChars){
      if(cur){ chunks.push(cur); cur=''; }
      pushLong(sentence);
    }else if(!cur || (cur+sentence).length<=maxChars){
      cur+=sentence;
    }else{
      chunks.push(cur); cur=sentence;
    }
  }
  if(cur) chunks.push(cur);
  return chunks.filter(Boolean);
}
function deriveCard(text,title='',keyword=''){
  const clauses=String(text).split(/[，。！？!?；;：:、\n]/).map(x=>x.trim()).filter(x=>x.length>=2);
  const line=(title||clauses[0]||text).slice(0,12);
  let key=(keyword||clauses.find(c=>c!==clauses[0]&&c.length>=3)||'').slice(0,8);
  if(!key || key===line){
    const rest=String(text).replace(line,'').replace(/^[，。！？!?；;：:、\s]+/,'');
    key=(rest||line).slice(0,8);
  }
  return {line,keyword:key||line};
}
function deriveVisual(text,title='',keyword=''){
  const body=String(text||'');
  const card=deriveCard(body,title,keyword);
  if(/RAG|检索增强|知识库|向量检索|embedding/i.test(body)){
    return {kind:'rag',layout:'flow',title:card.line,keyword:'RAG 开卷作答',nodes:[
      {icon:'chat',label:'用户问题',sub:'先提问'},
      {icon:'database',label:'知识库',sub:'你的资料'},
      {icon:'search',label:'检索片段',sub:'找相关内容'},
      {icon:'chip',label:'大模型',sub:'结合上下文'},
      {icon:'answer',label:'生成回答',sub:'带着依据'}
    ]};
  }
  if(/大模型|人工智能|AI|智能体|Agent|提示词/i.test(body)){
    return {kind:'llm',layout:'flow',title:card.line,keyword:card.keyword,nodes:[
      {icon:'chat',label:'输入问题',sub:'提示词'},
      {icon:'chip',label:'大模型',sub:'理解与推理'},
      {icon:'answer',label:'输出结果',sub:'生成回答'}
    ]};
  }
  if(/API|接口|服务器|部署|代码|程序|函数/i.test(body)){
    return {kind:'api',layout:'flow',title:card.line,keyword:card.keyword,nodes:[
      {icon:'chat',label:'发起请求',sub:'客户端'},
      {icon:'chip',label:'接口处理',sub:'服务端'},
      {icon:'database',label:'读取数据',sub:'存储层'},
      {icon:'answer',label:'返回结果',sub:'响应'}
    ]};
  }
  const clauses=body.split(/[，。！？!?；;：:、\n]/).map(x=>x.trim()).filter(x=>x.length>=2);
  const labels=[...new Set([card.line,card.keyword,...clauses].map(x=>String(x).slice(0,8)).filter(Boolean))].slice(0,4);
  const safeLabels=labels.length?labels:['问题','方法','结果'];
  let kind='generic',layout='flow';
  if(/对比|区别|相比|而不是|优于|劣于|VS|vs/.test(body)){kind='compare';layout='compare';}
  else if(/数据|增长|下降|比例|统计|播放量|收入|销量|%|％/.test(body)){kind='data';layout='bars';}
  else if(/架构|平台|系统|网关|中枢|中心/.test(body)){kind='architecture';layout='hub';}
  else if(/第一步|第二步|先.+再|最后|流程|步骤/.test(body)){kind='process';layout='timeline';}
  const numbers=[...body.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|％|万|亿|倍)?/g)].map(m=>Number(m[1]));
  return {kind,layout,title:card.line,keyword:card.keyword,
    nodes:safeLabels.map((label,i)=>({icon:['chat','search','chip','answer'][i]||'generic',label,sub:'',
      ...(layout==='bars'&&Number.isFinite(numbers[i])?{value:numbers[i]}:{})}))};
}
function pickStyleFile(text,type='',index=0,previousFile=''){
  const typeMap={big_card:'03-product-launch.html',comparison_split:'01-flat-science.html',flow_nodes:'04-whiteboard.html'};
  let file=typeMap[type]||'';
  if(!file){
    const rules=[
      [/RAG|大模型|知识库|检索增强|向量检索|embedding|提示词|智能体|Agent/i,'04-whiteboard.html'],
      [/代码|程序|开发|函数|接口|API|SDK|GitHub|部署|服务器/i,'09-code-screencast.html'],
      [/数据|增长|下降|用户|播放量|销量|收入|比例|统计|%|％/,'07-data-viz.html'],
      [/公式|数学|算法|方程|概率|向量|矩阵|傅里叶/,'02-math.html'],
      [/产品|发布|功能|工具|应用|上线|版本/,'03-product-launch.html'],
      [/流程|步骤|方法|如何|教程|讲解|白板|拆解/,'04-whiteboard.html'],
      [/山水|文化|历史|东方|国风|诗词|传统/,'06-ink-wash.html'],
      [/游戏|关卡|像素|玩家|得分/,'08-8bit.html'],
      [/手机|竖屏|短视频|小红书|抖音/,'11-vertical-short.html'],
      [/3D|三维|空间|立体|模型渲染/i,'10-clay-3d.html'],
      [/未来|赛博|机器人/i,'05-cyber-glitch.html'],
      [/人工智能|AI|智能/i,'04-whiteboard.html'],
      [/自然|地球|四季|科学|宇宙|星球|气候/,'01-flat-science.html'],
    ];
    const hit=rules.find(([re])=>re.test(text));
    if(hit) return hit[1];
    const neutral=['04-whiteboard.html','01-flat-science.html','03-product-launch.html','10-clay-3d.html'];
    file=neutral[index%neutral.length];
  }else{
    return file;
  }
  if(file===previousFile){
    const neutral=['04-whiteboard.html','01-flat-science.html','03-product-launch.html','10-clay-3d.html'];
    const ni=neutral.indexOf(file);
    file=neutral[(ni+1)%neutral.length];
  }
  return file;
}
function cleanShowcaseStyleOverrides(value){
  const out={};
  if(!value || typeof value!=='object' || Array.isArray(value)) return out;
  for(const [key,file] of Object.entries(value)){
    if(STYLES.some(x=>x.file===file)) out[key]=file;
  }
  return out;
}
function cleanShowcaseSegLen(value){
  const n=+value||0;
  return n>=3 && n<=6 ? Math.round(n*2)/2 : 0;
}
function cleanShowcaseMaxRounds(value){
  const n=Math.floor(+value||0);
  return n>=1 && n<=60 ? n : 0;
}
function parseShowcaseText(script, overrides, options){
  const rounds=[]; let previousFile='';
  const chosen=cleanShowcaseStyleOverrides(overrides===undefined ? state.showcaseStyleOverrides : overrides);
  const opts=options||{segLen:state.showcaseSegLen, maxRounds:state.showcaseMaxRounds};
  const fixedDur=cleanShowcaseSegLen(opts.segLen);
  const maxRounds=cleanShowcaseMaxRounds(opts.maxRounds);
  const seen={};
  for(const block of scriptBlocks(script)){
    const parsed=parseScriptBlock(block);
    const bodies=(!parsed.title && parsed.lines.length>1) ? parsed.lines : [parsed.body];
    for(const body of bodies){
      for(const chunk of splitLongText(body)){
        const card=deriveCard(chunk,parsed.title,parsed.keyword);
        const occurrence=seen[chunk]||0;
        seen[chunk]=occurrence+1;
        const overrideKey=chunk+'\n#'+occurrence;
        const autoFile=pickStyleFile(chunk,parsed.type,rounds.length,previousFile);
        const overrideFile=chosen[overrideKey]||'';
        const file=overrideFile||autoFile;
        previousFile=file;
        const style=STYLES.find(x=>x.file===file)||STYLES[0];
        const autoStyle=STYLES.find(x=>x.file===autoFile)||STYLES[0];
        const chars=chunk.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g,'').length;
        const autoDur=Math.max(3,Math.min(6,Math.round((chars/7)*2)/2));
        const dur=fixedDur||autoDur;
        rounds.push({text:chunk,line:card.line,keyword:card.keyword,visual:deriveVisual(chunk,parsed.title,parsed.keyword),file,autoFile,overrideKey,overridden:!!overrideFile,styleName:style.name,autoStyleName:autoStyle.name,dur,autoDur,type:parsed.type});
      }
    }
  }
  const used=maxRounds ? rounds.slice(0,maxRounds) : rounds;
  used.totalRounds=rounds.length;
  return used;
}
function textFilmTotal(rounds, parts){
  const list=rounds||parseShowcaseText();
  const fp=parts||state.filmParts||{};
  return (fp.opening?8:0) + list.reduce((sum,r)=>sum+(fp.card?1:0)+r.dur,0)
    + (fp.review?1:0) + (fp.flash?2:0) + (fp.ending?6:0);
}
function formatSeconds(v){
  const n=Math.round((+v||0)*10)/10;
  return (Number.isInteger(n)?String(n):n.toFixed(1))+' 秒';
}
function projectDurationInfo(project){
  const segments=Array.isArray(project.segments)?project.segments:[];
  const script=project.script || segments.map(s=>s.text||'').filter(Boolean).join('\n\n');
  if(project.mode==='narration'){
    const total=segments.length
      ? segments.reduce((sum,s)=>sum+(+s.dur||0),0)
      : parseNarration(script).reduce((sum,s)=>sum+s.dur,0);
    return total?`口播片约 ${formatSeconds(total)}`:'口播片未定时长';
  }
  if(project.showcaseSource!=='template' && script){
    const rounds=parseShowcaseText(script, {}, {segLen:project.showcaseSegLen, maxRounds:project.showcaseMaxRounds});
    if(rounds.length) return `展示片约 ${formatSeconds(textFilmTotal(rounds, project.filmParts))} · ${rounds.length} 段文本`;
  }
  const segLen=Math.min(6,Math.max(2,+project.segLen||state.segLen||3));
  const segCount=Math.min(11,Math.max(1,+project.segCount||state.segCount||11));
  return `固定模板约 ${formatSeconds(8+segCount*(1+segLen)+1+2+6)}`;
}
function renderShots(){
  const list=$('#shotList'); if(!list) return;
  if(state.mode==='showcase' && state.showcaseSource==='text'){
    const rounds=parseShowcaseText();
    list.innerHTML=rounds.length
      ? rounds.map((r,i)=>`<div class="shot shot-edit"><b>${String(i+1).padStart(2,'0')}</b><span>${escHtml(r.line)} → ${escHtml(r.keyword)} · ${escHtml(r.text)}</span><select class="shot-style" data-override-key="${escHtml(r.overrideKey)}" aria-label="第 ${i+1} 段模板"><option value="">自动 · ${escHtml(r.autoStyleName)}</option>${STYLES.map(s=>`<option value="${s.file}" ${r.overridden&&r.file===s.file?'selected':''}>${s.n} ${escHtml(s.name)}</option>`).join('')}</select><em>${formatSeconds(1+r.dur)}</em></div>`).join('')
        + ((rounds.totalRounds||rounds.length)>rounds.length ? `<div class="shot"><b>…</b><span>后面还有 ${(rounds.totalRounds||rounds.length)-rounds.length} 段，本次不用。</span><em>已截取</em></div>` : '')
      : '<div class="shot"><b>--</b><span>在上面输入文本后，这里会按段落拆成一轮轮画面。</span><em>0 秒</em></div>';
    list.querySelectorAll('.shot-style').forEach((sel,idx)=>sel.onchange=()=>{
      const key=sel.dataset.overrideKey;
      if(sel.value) state.showcaseStyleOverrides[key]=sel.value;
      else delete state.showcaseStyleOverrides[key];
      saveProjectSoon({showcaseStyleOverrides:{...state.showcaseStyleOverrides}});
      markSceneDirty(idx+1); // 这段换了模板风格：只重渲时就定位到这一段
      renderShots();
    });
  }else if(state.mode==='showcase'){
    list.innerHTML=`<div class="shot"><b>固定</b><span>固定模板不读文本：${state.segCount} 轮风格段，每轮 ${formatSeconds(1+state.segLen)}。</span><em>${formatSeconds(filmTotal())}</em></div>`;
  }else{
    const shots=parseNarration();
    list.innerHTML=shots.map((s,i)=>`<div class="shot"><b>${String(i+1).padStart(2,'0')}</b><span>${escHtml(s.type)} — ${escHtml(s.text)}</span><em>${s.dur.toFixed(1)}s</em></div>`).join('');
  }
  renderTimeline();
}
function updateCard(){
  const line=encodeURIComponent($('#cardLine').value||'想做');
  const kw=encodeURIComponent($('#cardKeyword').value||'产品发布会');
  const layout=$('#cardLayout').value, idx=$('#cardIndex').value||'03';
  setFrameSrc($('#cardFrame'),`big-card.html?layout=${layout}&line=${line}&keyword=${kw}&index=${idx}&theme=${state.theme}&font=${state.font}&t=0.8`);
}
function renderCmds(){
  const s=state.style;
  const dims=state.aspect==='16:9'?'1920×1080':'1080×1920';
  const page=`styles/${s.file}?theme=${state.theme}&font=${state.font}`;
  const dir='~/projects/local-video-studio';
  return {
    setup:`cd ${dir}
# 首次设置（只跑一次）：装 Playwright + Chromium，脚本加执行权限
npm i playwright
npx playwright install chromium
chmod +x tools/*.sh
ffmpeg -version`,
    stills:`cd ${dir}
# 先出静帧，t=0.2/0.8/1.4/2.0/2.6（在 out/stills 里看图）
node tools/render-segment.mjs --page '${page}' --still 0.2,0.8,1.4,2.0,2.6 --outdir out/stills`,
    render:`cd ${dir}
# 渲 ${state.segLen} 秒片段（${dims} · ${state.fps}fps · ${state.segLen*state.fps} 帧）
node tools/render-segment.mjs --page '${page}' --out out/${s.n}.mp4 --duration ${state.segLen} --fps ${state.fps}`,
    full:`cd ${dir}
# 0) 首次设置（只跑一次）${IS_WIN ? '\n# Windows 注意：下面 tools/*.sh 是 bash 脚本，在 Git Bash 或 WSL 里跑；Studio 里的一键生成不受影响' : ''}
npm i playwright && npx playwright install chromium${IS_WIN ? '' : ' && chmod +x tools/*.sh'}
# 1) 先出静帧，t=0.2/0.8/1.4/2.0/2.6
node tools/render-segment.mjs --page '${page}' --still 0.2,0.8,1.4,2.0,2.6 --outdir out/stills
# 2) 渲 ${state.segLen} 秒片段（${dims} · ${state.fps}fps · ${state.segLen*state.fps} 帧）
node tools/render-segment.mjs --page '${page}' --out out/${s.n}.mp4 --duration ${state.segLen} --fps ${state.fps}
# 3) 核帧数${IS_WIN ? '（bash 脚本，Git Bash / WSL 里跑）' : ''}
./tools/qa-check.sh out ${state.fps}
# 4) 完整编曲（固定模板结构：开场 8s + 轮次 + 闪切 + 结尾；段数/段长改了就改 --seg-count/--seg-len/--duration）
python3 tools/synth_audio.py --full --duration ${filmTotal()} --seg-len ${state.segLen} --seg-count ${state.segCount} --bpm ${state.music.bpm} --key ${state.music.key} --mood ${state.music.mood} --out audio/film-music.wav
# 5) 拼接 + 2-pass（先写 segments.txt，每行 file 'out/01.mp4'，再跑）${IS_WIN ? '（bash 脚本，Git Bash / WSL 里跑）' : ''}
./tools/concat-and-encode.sh segments.txt audio/mix.wav out/final.mp4`
  };
}
function updateCmd(){
  $('#cmdText').textContent=renderCmds().full;
}
async function showCmd(text, btn, doneLabel){
  $('#cmdText').textContent=text;
  $('#cmdText').scrollIntoView({behavior:'smooth',block:'center'});
  try{ await navigator.clipboard.writeText(text); }catch(e){}
  if(btn){ const orig=btn.textContent; btn.textContent=doneLabel; setTimeout(()=>{btn.textContent=orig;},1800); }
}
function renderChords(){ $('#chordList').innerHTML=(MUSIC_KEYS[state.music?.key||'Am']?.table||CHORDS).map(c=>`<span>${c}</span>`).join(''); }
function syncMusicControls(){
  const m=state.music;
  const bpm=$('#musicBpm'); if(bpm) bpm.value=String(m.bpm);
  const bv=$('#musicBpmVal'); if(bv) bv.textContent=m.bpm+' BPM';
  const k=$('#musicKey'); if(k) k.value=m.key;
  const mo=$('#musicMood'); if(mo) mo.value=m.mood;
  renderChords();
}
function applyMusic(patch){
  state.music=cleanMusic({...state.music,...(patch||{})});
  syncMusicControls(); updateFilmLabels(); updateCmd();
  markParamsChanged();
  saveProjectSoon({music:{...state.music}});
}
function renderQA(){
  $('#qaList').innerHTML=QA.map((q,i)=>`<label class="qa"><input type="checkbox" data-qa="${i}"><span><b style="color:var(--ink)">${q[0]}</b><span>${q[1]}</span></span></label>`).join('');
  document.querySelectorAll('[data-qa]').forEach(c=>c.onchange=()=>{
    const n=document.querySelectorAll('[data-qa]:checked').length;
    $('#qaScore').textContent=`${n} / ${QA.length} 通过`;
  });
}
function setMode(mode,persist=false){
  state.mode=mode;
  document.body.classList.toggle('mode-showcase', mode==='showcase');
  document.body.classList.toggle('mode-narration', mode==='narration');
  $('#modeShowcase').classList.toggle('active', mode==='showcase');
  $('#modeNarration').classList.toggle('active', mode==='narration');
  const title=$('#scriptPanelTitle'), hint=$('#scriptPanelHint');
  if(title) title.textContent=mode==='showcase'?'展示片文本':'脚本口播';
  if(hint) hint.textContent=mode==='showcase'
    ? '一段话一轮画面，空一行就是下一段'
    : '写完脚本，点一键生成口播片';
  if(mode==='narration') $('#stageNote').textContent='口播模式：时间按句子走。写好脚本后点一键生成口播片；有录音也可以上传后按静音切句。';
  const pmh=$('#projectModeHint');
  if(pmh) pmh.textContent=mode==='showcase'?'展示片：按段落出风格画面，适合做讲解片。':'口播：按句子走，配你的录音或脚本出片，适合做口播讲解。';
  if(persist){ saveProjectSoon({mode}); syncProjectCard(); }
  renderShots();
}
$('#modeShowcase').onclick=()=>setMode('showcase',true);
$('#modeNarration').onclick=()=>setMode('narration',true);
$('#narration').addEventListener('input', ()=>{
  renderShots();
  saveProjectSoon({script:$('#narration').value});
  syncProjectCard();
  updateStepBar();
});
['cardLine','cardKeyword','cardLayout','cardIndex'].forEach(id=>document.getElementById(id).addEventListener('input', ()=>{ updateCard(); saveProjectSoon({card:{line:$('#cardLine').value, keyword:$('#cardKeyword').value, layout:$('#cardLayout').value, index:$('#cardIndex').value}}); }));
$('#aspect').onchange=e=>{state.aspect=e.target.value;$('#stage').classList.toggle('vertical',state.aspect==='9:16');updateCmd();setTimeout(fitPreview,0);markParamsChanged();saveProjectSoon({aspect:state.aspect});};
$('#fps').onchange=e=>{state.fps=+e.target.value;updateCmd();renderTimeline();markParamsChanged();saveProjectSoon({fps:state.fps});};
$('#segLen').onchange=e=>{ state.segLen=Math.min(6,Math.max(2,+e.target.value||3)); e.target.value=String(state.segLen); updateCmd(); renderTimeline(); saveFilm(); markParamsChanged(); };
function applySegCount(v,commit){ const n=Math.min(11,Math.max(1,+v||11)); state.segCount=n; updateCmd(); renderTimeline(); saveFilm(); markParamsChanged(); if(commit){ const el=$('#segCount'); if(el) el.value=String(n); } }
$('#segCount').addEventListener('input',e=>{ if(e.target.value==='') return; applySegCount(e.target.value,false); });
$('#segCount').onchange=e=>applySegCount(e.target.value,true);
$('#copyCmd').onclick=async()=>{try{await navigator.clipboard.writeText($('#cmdText').textContent);$('#copyCmd').textContent='已复制';setTimeout(()=>$('#copyCmd').textContent='复制命令',1500);}catch(e){$('#cmdText').select&&$('#cmdText').select();}};
$('#drumOnly').onchange=e=>{if(e.target.checked)$('#fullMusic').checked=false;updateCmd();};
$('#fullMusic').onchange=e=>{if(e.target.checked)$('#drumOnly').checked=false;};
let playTimer=null;
$('#playBtn').onclick=()=>{
  if(state.playing){clearInterval(playTimer);state.playing=false;$('#playBtn').textContent='▶ 预览'; if($('#playWithMusic')&&$('#playWithMusic').checked) stopMusic(); return;}
  state.playing=true;$('#playBtn').textContent='■ 停止';
  if($('#playWithMusic')&&$('#playWithMusic').checked) startMusic();
  playTimer=setInterval(()=>{let t=state.playT+0.033; if(t>=3){t=0;} setT(t);},33);
};
const musicBtn=$('#musicBtn');
if(musicBtn) musicBtn.onclick=()=>{ if(musicTimer){ stopMusic(); } else { startMusic(); } };
const musicBpm=$('#musicBpm');
if(musicBpm) musicBpm.oninput=e=>applyMusic({bpm:+e.target.value});
const musicKey=$('#musicKey');
if(musicKey) musicKey.onchange=e=>applyMusic({key:e.target.value});
const musicMood=$('#musicMood');
if(musicMood) musicMood.onchange=e=>applyMusic({mood:e.target.value});
syncMusicControls();
scrub.addEventListener('input',e=>setT(+e.target.value));
$('#stillBtn').onclick=()=>{ [0.2,0.8,1.4,2.0,2.6].forEach((t,i)=>setTimeout(()=>setT(t),i*450)); };
const cardPlayBtn=$('#cardPlayBtn');
if(cardPlayBtn) cardPlayBtn.onclick=()=>{ const f=$('#cardFrame'); setFrameSrc(f,f.src.replace(/&play=1/g,'').replace(/&t=[0-9.]+/g,'')+'&t=0&play=1'); };
$('#stillsBtn').onclick=e=>{ showCmd(renderCmds().stills, e.currentTarget, '已复制 · 静帧命令'); };
$('#renderBtn').onclick=e=>{ showCmd(renderCmds().render, e.currentTarget, '已复制 · 渲染命令'); };
const setupBtn=$('#setupBtn');
if(setupBtn) setupBtn.onclick=e=>{ showCmd(renderCmds().setup, e.currentTarget, '已复制 · 首次设置命令'); };
frame.addEventListener('load',()=>{fitPreview();setT(0);});

/* ---- 本地服务（server.py）：页面里直接出帧、渲染、成片 ---- */
let serverUp=false, jobTimer=null;
async function checkServer(){
  const el=$('#serverStatus'); if(!el) return;
  try{
    const r=await fetch('/api/health',{signal:AbortSignal.timeout(2000)});
    serverUp=r.ok;
  }catch(e){ serverUp=false; }
  el.textContent=serverUp?'本地服务：已连接（server.py · 127.0.0.1:4600）':'本地服务：没连上 — 先在终端跑 python3 server.py，再刷新本页；着急的话也可以用下面“终端命令”里的复制命令自己跑';
  el.className='server-status '+(serverUp?'on':'off');
}
/* ---- 通用运行态：按钮置灰禁用 + 文案换成“进行中”，跑完恢复原样 ----
   busyBtn 存一次原文案（重复调不覆盖），freeBtn 只恢复它自己置忙的按钮，
   这样两个入口共用一个按钮也不会互相抢文案。 */
function busyBtn(btn, busyLabel){
  if(!btn||btn.dataset.busy) return;
  btn.dataset.busy='1';
  btn.dataset.label=btn.textContent;
  btn.disabled=true;
  if(busyLabel) btn.textContent=busyLabel;
}
function freeBtn(btn){
  if(!btn||!btn.dataset.busy) return;
  delete btn.dataset.busy;
  btn.disabled=false;
  if(btn.dataset.label!==undefined){ btn.textContent=btn.dataset.label; delete btn.dataset.label; }
}
function setRunButtons(disabled){
  ['runStillsBtn','runRenderBtn','runSegFilmBtn','runFilmBtn','renderNarrBtn','renderTextFilmBtn','rerenderChangedBtn','rerenderAllBtn'].forEach(id=>{
    const b=document.getElementById(id);
    if(!b) return;
    if(disabled) busyBtn(b,'运行中…'); else freeBtn(b);
  });
  if(!disabled) updateRerenderPanel();
}
/* onProgress 可选回调：每轮询一次调一次 {done,total,label,status:'running'}，
   跑完调一次 {status:'done',result} 或 {status:'error',error}。
   一句话生成靠它等渲染跑完、推自己的大进度条；老调用方不传，不受影响。 */
async function startJob(kind, params, label, onProgress){
  if(!serverUp){ showSideTab('render'); const log=$('#jobLog'); if(log){ log.hidden=false; log.textContent='[提示] 本地服务没连上：先在终端跑 python3 server.py，再刷新本页。没服务时用下面“更多操作”里的复制命令自己跑。'; } setRunButtons(false); if(onProgress) onProgress({status:'error',error:'本地服务没连上：先在终端跑 python3 server.py，再刷新本页。'}); return; }
  if(currentProject) params.project_id=currentProject.id;
  params.font=state.font;
  showSideTab('render');
  const log=$('#jobLog'), res=$('#jobResult'), bar=$('#jobProgress'), fill=$('#jobProgressFill'), st=$('#jobStatus');
  const startedAt=Date.now();
  const fmtElapsed=()=>((Date.now()-startedAt)/1000).toFixed(0)+'s';
  if(log){ log.hidden=false; log.textContent='['+label+'] 开始…\n'; }
  if(bar){ bar.hidden=false; }
  if(fill) fill.style.width='0%';
  if(st) st.textContent='['+label+'] 开始…';
  if(res) res.innerHTML='';
  setRunButtons(true);
  let id;
  try{
    const r=await fetch('/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,params})});
    const j=await r.json();
    if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
    id=j.job_id;
  }catch(e){ if(log) log.textContent+='[error] '+e.message+'\n'; setRunButtons(false); if(onProgress) onProgress({status:'error',error:e.message}); return; }
  if(jobTimer) clearInterval(jobTimer);
  jobTimer=setInterval(async()=>{
    try{
      const r=await fetch('/api/jobs/'+id); const j=await r.json();
      if(log) log.textContent='['+label+']\n'+(j.log||[]).join('\n');
      log.scrollTop=log.scrollHeight;
      const pg=j.progress||{};
      if(pg.total>0){
        const pct=Math.min(100, Math.round(pg.done/pg.total*100));
        if(fill) fill.style.width=pct+'%';
        if(st) st.textContent='['+label+'] '+(pg.label||'')+' · '+pct+'% · 已用 '+fmtElapsed();
      } else if(st) st.textContent='['+label+'] 进行中… · 已用 '+fmtElapsed();
      if(onProgress) onProgress({done:pg.done||0,total:pg.total||0,label:pg.label||'',status:j.status});
      if(j.status==='done'||j.status==='error'){
        clearInterval(jobTimer); jobTimer=null; setRunButtons(false);
        if(j.status==='done'){
          if(fill) fill.style.width='100%';
          if(st) st.textContent='['+label+'] 完成 · 用时 '+fmtElapsed();
          if(log) log.textContent+='\n[done] 完成\n';
          showJobResult(j.result);
          loadAssets();
          if(onProgress) onProgress({status:'done',result:j.result,done:pg.done||0,total:pg.total||0});
          if(kind==='text-film'||kind==='narration'){
            // 整片刚生成好：从现在起改分镜/分段才算“改过”，才能只重渲
            lastGenerated={mode:kind==='narration'?'narration':'showcase', at:new Date().toISOString(),
              rounds:(params.rounds||params.segments||[]).length};
            dirtyScenes=new Set(); paramsChanged=false; saveLastGenerated();
          } else if((kind==='text-film-scenes'||kind==='narration-scenes') && pendingRerender){
            pendingRerender.indices.forEach(n=>dirtyScenes.delete(n));
            saveLastGenerated();
            pendingRerender=null;
          }
          updateRerenderPanel();
        } else {
          if(st) st.textContent='['+label+'] 失败 · 用时 '+fmtElapsed();
          if(log) log.textContent+='\n[error] '+(j.error||'失败')+'\n';
          if(onProgress) onProgress({status:'error',error:j.error||'失败'});
        }
      }
    }catch(e){ /* 轮询失败就等下一次 */ }
  }, 1500);
}
function showJobResult(result){
  const res=$('#jobResult'); if(!res||!result) return;
  if(result.videos){
    res.innerHTML=result.videos.map(v=>`<video controls src="${v}"></video>`).join('')
      +'<p class="hint">只重渲了这几场的新版分段，点上面直接播；整片还是旧的拼接，点「全部重渲」才会拼出新整片。</p>'
      +(result.note?`<p class="hint">${escHtml(result.note)}</p>`:'');
  } else if(result.stills){
    const stillsWhere=currentProject?('静帧在项目里（projects/'+currentProject.id+'/stills/），点一张看原图。'):'静帧在 out/stills/ 里，点一张看原图。';
    res.innerHTML='<div class="stills">'+result.stills.map(f=>`<a href="${f}" target="_blank" rel="noopener"><img src="${f}" alt="静帧"></a>`).join('')+'</div><p class="hint">'+stillsWhere+'</p>';
  } else if(result.video){
    res.innerHTML=`<video controls src="${result.video}"></video><p class="hint">成片：${result.video}，点上面直接播。</p>`+(result.warning?`<p class="warn">${escHtml(result.warning)}</p>`:'');
  }
}
function currentPage(){
  return `styles/${state.style.file}?theme=${state.theme}&font=${state.font}`;
}
function wireRunButtons(){
  const rs=$('#runStillsBtn'); if(rs) rs.onclick=()=>startJob('stills',{page:currentPage()},'出静帧');
  const rr=$('#runRenderBtn'); if(rr) rr.onclick=()=>startJob('render',{page:currentPage(),out:state.style.n+'.mp4',duration:state.segLen,fps:state.fps},'渲 '+state.segLen+' 秒');
  const rf=$('#runSegFilmBtn'); if(rf) rf.onclick=()=>startJob('seg-film',{theme:state.theme,segLen:state.segLen,card:{line:$('#cardLine').value,keyword:$('#cardKeyword').value,layout:$('#cardLayout').value,index:$('#cardIndex').value},style:{n:state.style.n,name:state.style.name,title:state.style.title,file:state.style.file}},'本段成片');
  const ff=$('#runFilmBtn'); if(ff) ff.onclick=()=>{
    if(state.showcaseSource==='text'){ startTextFilm(); return; }
    startJob('film',{theme:state.theme,segLen:state.segLen,segCount:state.segCount,music:{...state.music}},'固定模板整片 '+filmTotal()+' 秒');
  };
}


let currentScenes=[];
/* ---- 一键生成后的微调与重渲：只重渲改过的场，要能定位到场次 ---- */
let dirtyScenes=new Set();   // 自上次生成后改过的场次号（1 起）
let paramsChanged=false;     // 主题/配乐/可选部件/时长等全局参数改过（只影响整片，不定位到场）
let lastGenerated=null;      // {mode:'showcase'|'narration', at:'...', rounds: n}，localStorage 持久化
let pendingRerender=null;    // 本次只重渲任务的 {kind, indices}，job 完成后从 dirtyScenes 里清掉
let pendingGenerateRetry=null; // 分镜报错后，“重新选择并重试”要回到的那个一键生成入口
function loadLastGenerated(){
  try{
    const raw=localStorage.getItem('avt-last-generated');
    if(!raw) return;
    const j=JSON.parse(raw);
    if(currentProject && j.project!==currentProject.id) return;
    lastGenerated=j;
    dirtyScenes=new Set((j.dirty||[]).filter(n=>Number.isInteger(n)));
    paramsChanged=!!j.paramsChanged;
  }catch(e){ lastGenerated=null; dirtyScenes=new Set(); }
}
function saveLastGenerated(){
  try{
    if(!lastGenerated){ localStorage.removeItem('avt-last-generated'); return; }
    localStorage.setItem('avt-last-generated', JSON.stringify({
      ...lastGenerated, project:currentProject?currentProject.id:null,
      dirty:[...dirtyScenes], paramsChanged}));
  }catch(e){}
}
function markSceneDirty(n){
  if(!lastGenerated) return; // 还没生成过整片，改分镜就是生成前调整，不算“重渲”
  dirtyScenes.add(+n); saveLastGenerated(); updateRerenderPanel();
}
function markParamsChanged(){
  if(!lastGenerated) return;
  paramsChanged=true; saveLastGenerated(); updateRerenderPanel();
}
const SCENE_LAYOUTS=['flow','compare','hub','timeline','stack','bars'];
function scenesToJsonText(){ return JSON.stringify({scenes:currentScenes},null,2); }
function syncScenesJson(){ const el=$('#scenesJson'); if(el) el.value=currentScenes.length?scenesToJsonText():''; }
function buildScenes(items){
  let t=0;
  return items.map((x,i)=>{
    const dur=Math.max(0.8,+x.dur||3);
    const start=(state.mode==='narration'&&x.start!=null)?+x.start:t;
    t=start+dur;
    return {scene:i+1,text:x.text||'',start:+start.toFixed(2),end:+(start+dur).toFixed(2),
      type:'animation',style:x.file||STYLES[0].file,theme:state.theme,
      title:x.line||x.title||'',line:x.line||x.title||'',keyword:x.keyword||'',
      visual:x.visual||deriveVisual(x.text||'')};
  });
}
function scenesMatchItems(items){
  return currentScenes.length===items.length && items.every((x,i)=>(currentScenes[i].text||'')===(x.text||''));
}
function applyScenesToItems(items){
  if(!scenesMatchItems(items)) return false;
  items.forEach((x,i)=>{
    const sc=currentScenes[i];
    if(sc.style) x.file=sc.style;
    if(sc.visual) x.visual=sc.visual;
    if(sc.title||sc.line){ x.line=sc.line||sc.title; x.title=sc.title||sc.line; }
    if(sc.keyword) x.keyword=sc.keyword;
    const dur=(+sc.end||0)-(+sc.start||0);
    if(dur>=0.8) x.dur=+dur.toFixed(2);
    if(state.mode==='narration'&&sc.start!=null) x.start=+sc.start;
  });
  return true;
}
function nodesToText(nodes){
  return (nodes||[]).map(n=>[n.label||'',n.sub||'',n.at??'',n.icon||'generic',n.value??''].join(' | ')).join('\n');
}
function textToNodes(text){
  return text.split('\n').map(line=>line.trim()).filter(Boolean).slice(0,5).map(line=>{
    const [label='',sub='',at='',icon='generic',value='']=line.split('|').map(x=>x.trim());
    const node={icon:icon||'generic',label,sub};
    if(at!==''&&isFinite(+at)) node.at=+at;
    if(value!==''&&isFinite(+value)) node.value=+value;
    return node;
  }).filter(n=>n.label);
}
function renderSceneCards(){
  const box=$('#sceneCards'); if(!box) return;
  syncScenesJson();
  if(!currentScenes.length){ box.innerHTML=''; return; }
  box.innerHTML=currentScenes.map((sc,i)=>{
    const v=sc.visual||{};
    return `<div class="scene-card" data-i="${i}">
      <div class="scene-card-head"><b>场景 ${sc.scene||i+1}</b><span>${escHtml(sc.text||'')}</span></div>
      <div class="scene-grid">
        <label>开始 (s)<input data-f="start" type="number" step="0.1" min="0" value="${+sc.start||0}"></label>
        <label>结束 (s)<input data-f="end" type="number" step="0.1" min="0" value="${+sc.end||0}"></label>
        <label>风格<select data-f="style">${STYLES.map(x=>`<option value="${x.file}" ${x.file===sc.style?'selected':''}>${x.n} ${escHtml(x.name)}</option>`).join('')}</select></label>
        <label>布局<select data-f="layout">${SCENE_LAYOUTS.map(x=>`<option value="${x}" ${x===(v.layout||'flow')?'selected':''}>${x}</option>`).join('')}</select></label>
        <label>标题<input data-f="title" value="${escHtml(v.title||sc.title||'')}"></label>
        <label>关键词<input data-f="keyword" value="${escHtml(v.keyword||sc.keyword||'')}"></label>
        <label class="scene-nodes">节点（每行：标签 | 说明 | 出现秒 | 图标 | 数值）<textarea data-f="nodes" rows="${Math.max(2,(v.nodes||[]).length)}" spellcheck="false">${escHtml(nodesToText(v.nodes))}</textarea></label>
      </div></div>`;
  }).join('');
  box.querySelectorAll('.scene-card').forEach(card=>{
    const i=+card.dataset.i;
    card.querySelectorAll('[data-f]').forEach(el=>{
      el.addEventListener('input',()=>{
        const sc=currentScenes[i]; sc.visual=sc.visual||{kind:'generic',layout:'flow',title:'',keyword:'',nodes:[],edges:[]};
        const f=el.dataset.f;
        if(f==='start'||f==='end') sc[f]=+el.value||0;
        else if(f==='style') sc.style=el.value;
        else if(f==='layout') sc.visual.layout=el.value;
        else if(f==='title'){ sc.visual.title=el.value; sc.title=el.value; sc.line=el.value; }
        else if(f==='keyword'){ sc.visual.keyword=el.value; sc.keyword=el.value; }
        else if(f==='nodes') sc.visual.nodes=textToNodes(el.value);
        syncScenesJson();
        saveProjectSoon({scenes:currentScenes});
        markSceneDirty(i+1); // 分镜表里改了这一场：只重渲时就定位到它
        const st=$('#scenesStatus'); if(st) st.textContent='已微调，正在保存到项目 scenes.json；渲染时会按这一版走。';
      });
    });
  });
}
function currentSceneItems(){
  if(state.mode==='narration'){
    narrSegs=collectSegs();
    if(!narrSegs.length){ const gen=$('#genSegBtn'); if(gen) gen.click(); narrSegs=collectSegs(); }
    return narrSegs;
  }
  return parseShowcaseText();
}
async function generateScenes(mode){
  /* 分步入口的分镜生成：mode 由按钮定——“让大模型排分镜”就是 model，
     “本地规则排分镜”就是 local。model 失败时停在这里，报错框里写清原因
     和下一步，不建分镜、不静默回落本地规则。 */
  mode=(mode==='local')?'local':'model';
  const st=$('#scenesStatus');
  const items=currentSceneItems();
  if(!items.length){ if(st) st.textContent='先写点脚本：文本是空的，排不了分镜。'; return; }
  if(currentScenes.length && !confirm('重新排分镜会覆盖你现在这版分镜表，逐场微调过的内容也会丢。确定重新排吗？')) return;
  const res=await planVisuals(items,st,mode);
  if(!res.ok) return;
  currentScenes=buildScenes(items);
  renderSceneCards();
  if(currentProject) await saveProject({script:$('#narration').value,scenes:currentScenes,mode:state.mode});
  if(st) st.textContent=(mode==='local'?'已按本地规则排好 ':'已用分镜模型排好 ')
    +currentScenes.length+' 场分镜，存到项目文件夹了。下面可以逐场微调，也能直接改分镜表原文。';
}
function applyScenesJson(opts){
  const st=$('#scenesStatus'); const el=$('#scenesJson');
  if(currentScenes.length && !(opts&&opts.skipConfirm) && !confirm('这会用下面分镜表原文里的内容覆盖现在的分镜，逐场微调过的内容会被替换。确定吗？')) return;
  try{
    const data=JSON.parse(el.value);
    const scenes=Array.isArray(data)?data:data.scenes;
    if(!Array.isArray(scenes)||!scenes.length) throw new Error('需要 {"scenes":[...]} 且至少一场');
    scenes.forEach((sc,i)=>{
      if(!sc||typeof sc!=='object') throw new Error('第 '+(i+1)+' 场不是对象');
      sc.scene=i+1; sc.type=sc.type||'animation';
      sc.start=+sc.start||0; sc.end=+sc.end||(sc.start+3);
      if(sc.end<=sc.start) throw new Error('第 '+(i+1)+' 场 end 必须大于 start');
      if(sc.style&&!STYLES.some(x=>x.file===sc.style)) throw new Error('第 '+(i+1)+' 场 style 不在 11 种风格里');
      sc.visual=sc.visual||deriveVisual(sc.text||'');
    });
    const before=currentScenes;
    const changedScenes=[];
    scenes.forEach((sc,i)=>{
      if(!before[i] || JSON.stringify(before[i])!==JSON.stringify(sc)) changedScenes.push(i+1);
    });
    currentScenes=scenes;
    renderSceneCards();
    saveProjectSoon({scenes:currentScenes});
    changedScenes.forEach(n=>markSceneDirty(n));
    if(st) st.textContent='分镜表已按你改的保存，渲染时会按这一版画。';
  }catch(e){ if(st) st.textContent='分镜表没改成：'+e.message+'（先检查括号、逗号有没有写错）'; }
}
function wireScenesEditor(){
  const g=$('#genScenesBtn'); if(g) g.onclick=()=>generateScenes('model');
  const gl=$('#genScenesLocalBtn'); if(gl) gl.onclick=()=>generateScenes('local');
  const a=$('#applyScenesBtn'); if(a) a.onclick=()=>applyScenesJson();
  const f=$('#formatScenesBtn'); if(f) f.onclick=()=>{ applyScenesJson({skipConfirm:true}); };
  renderSceneCards();
}

let lastPlannerMsg='';
/* ---- 分镜报错展示：原因 + 下一步，不静默回落 ---- */
function showPlannerError(err){
  if(oneClickActive) return; // 一句话生成在跑：报错由一句话面板统一展示，这里不单独弹框
  const box=$('#plannerErrorBox'); if(!box) return;
  const reason=(err&&err.reason)||(err&&err.message)||'分镜模型调用失败。';
  const code=(err&&err.error_code)||'';
  const steps=(err&&err.next_steps)||[];
  const t=$('#plannerErrorText');
  if(t) t.textContent=(code?('['+code+'] '):'')+reason;
  const ul=$('#plannerErrorSteps');
  if(ul) ul.innerHTML=steps.map(s=>`<li>${escHtml(s)}</li>`).join('');
  const retry=$('#plannerErrorRetryBtn');
  if(retry) retry.hidden=!pendingGenerateRetry;
  freeBtn(retry); // 上次重试点过后置灰了，报错框再出现时恢复可点
  box.hidden=false;
  box.scrollIntoView({behavior:'smooth',block:'center'});
}
function hidePlannerError(){ const box=$('#plannerErrorBox'); if(box) box.hidden=true; }


/* ---- 脚本生成（只在口播模式出现）：主题 + 场数 -> 大模型写脚本 -> 填脚本框并自动分段 ----
   callGenerateScript 是接口封装：“让大模型写脚本”按钮和一句话生成共用；
   失败抛带 reason / next_steps 的 Error，调用方原样展示，不静默回落。 */
async function callGenerateScript(topic, scenes){
  const r=await fetch('/api/generate-script',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({topic,scenes}),signal:AbortSignal.timeout(130000)});
  const j=await r.json();
  if(!r.ok){
    const err=new Error(j.reason||j.error||('HTTP '+r.status));
    err.next_steps=j.next_steps||[]; err.error_code=j.error_code||'';
    throw err;
  }
  return j;
}
function wireScriptGen(){
  const btn=$('#scriptGenBtn'); if(!btn) return;
  btn.onclick=async()=>{
    const topicEl=$('#scriptGenTopic'), countEl=$('#scriptGenScenes'), st=$('#scriptGenStatus');
    const topic=(topicEl.value||'').trim();
    if(topic.length<2){
      if(st){ st.hidden=false; st.className='script-gen-status err'; st.textContent='先写一句主题：想讲什么，比如“748B 模型塞进一张 4090，到底是真是假”。'; }
      topicEl.focus(); return;
    }
    const rawCount=(countEl.value||'').trim();
    const scenes=rawCount===''?null:Math.max(1,Math.min(20,parseInt(rawCount,10)||0))||null;
    const ta=$('#narration');
    if(ta.value.trim() && !confirm('脚本框里已有内容，生成的新稿会替换它，确定吗？')) return;
    busyBtn(btn,'写脚本中…'); topicEl.disabled=true; countEl.disabled=true;
    const started=Date.now();
    if(st){ st.hidden=false; st.className='script-gen-status running'; st.textContent='正在写脚本…'; st.scrollIntoView({behavior:'smooth',block:'nearest'}); }
    const timer=setInterval(()=>{ if(st) st.textContent='正在写脚本…已用 '+((Date.now()-started)/1000).toFixed(0)+'s，别关页面。'; },1000);
    try{
      const j=await callGenerateScript(topic, scenes);
      ta.value=j.script||'';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      saveProjectSoon({script:ta.value});
      updateStepBar(); updateScriptHeroCount();
      const gen=$('#genSegBtn'); if(gen) gen.click();  // 自动分段：每段 = 一句口播
      const secs=((Date.now()-started)/1000).toFixed(0);
      if(st){ st.className='script-gen-status ok';
        st.textContent='写好了：'+j.scenes.length+' 段脚本（'+j.chars+' 字），已填进脚本框并自动分了 '+narrSegs.length+' 段，用时 '+secs+'s。逐句改，改完点“一键生成口播片”。'; }
    }catch(e){
      const reason=(e&&e.reason)||e.message||'写脚本失败。';
      const steps=(e&&e.next_steps)||[];
      if(st){ st.className='script-gen-status err';
        st.innerHTML='写脚本没成功：'+escHtml(reason)
          +(steps.length?'<ul>'+steps.map(x=>'<li>'+escHtml(x)+'</li>').join('')+'</ul>':'')
          +'<button type="button" id="scriptGenSettingsBtn">去模型设置检查</button>';
        const gs=$('#scriptGenSettingsBtn'); if(gs) gs.onclick=()=>openPlannerSettings(); }
    }finally{
      clearInterval(timer); freeBtn(btn); topicEl.disabled=false; countEl.disabled=false;
    }
  };
}

/* ---- 一句话生成：主题 + 场数 + 勾选步骤，按顺序自动跑全流程 ----
   只串联已有的能力：写脚本走 callGenerateScript，分镜走 planVisuals（大模型），
   配音走 startFishDubJob（Fish，正式付费开始前弹确认），分段走“按脚本自动分段”+
   配音后按时间戳对齐，成片走 startJob('narration')（和“一键生成口播片”同一条路）。
   任一步失败就停在那一步、报错里写清原因和下一步，不静默跳过。 */
let oneClickRunning=false;
let oneClickTimer=null;

function oneClickCheckedSteps(){
  return [
    {id:'script', label:'写脚本', checked:!!document.getElementById('oneClickStepScript')?.checked},
    {id:'plan', label:'排分镜', checked:!!document.getElementById('oneClickStepPlan')?.checked},
    {id:'dub', label:'配音', checked:!!document.getElementById('oneClickStepDub')?.checked},
    {id:'film', label:'生成视频', checked:!!document.getElementById('oneClickStepFilm')?.checked},
  ].filter(s=>s.checked);
}
function setOneClickControls(disabled){
  ['oneClickTopic','oneClickScenes','oneClickStepScript','oneClickStepPlan','oneClickStepDub','oneClickStepFilm'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.disabled=disabled;
  });
  document.querySelectorAll('input[name="oneClickDubKind"]').forEach(r=>{ r.disabled=disabled||!document.getElementById('oneClickStepDub')?.checked; });
  if(disabled){
    busyBtn(document.getElementById('oneClickBtn'),'生成中…');
    busyBtn(document.getElementById('scriptGenBtn'),'生成中…');
    busyBtn(document.getElementById('heroGenerateBtn'),'生成中…');
    busyBtn(document.getElementById('fishDraftBtn'),'生成中…');
    busyBtn(document.getElementById('fishPublishBtn'),'生成中…');
    busyBtn(document.getElementById('genScenesBtn'),'排分镜中…');
    busyBtn(document.getElementById('genScenesLocalBtn'),'排分镜中…');
    setRunButtons(true);
  } else {
    freeBtn(document.getElementById('oneClickBtn'));
    freeBtn(document.getElementById('scriptGenBtn'));
    freeBtn(document.getElementById('heroGenerateBtn'));
    freeBtn(document.getElementById('fishDraftBtn'));
    freeBtn(document.getElementById('fishPublishBtn'));
    freeBtn(document.getElementById('genScenesBtn'));
    freeBtn(document.getElementById('genScenesLocalBtn'));
    setRunButtons(false);
  }
}
function showOneClickStatus(kind, html){
  const st=document.getElementById('oneClickStatus'); if(!st) return;
  st.hidden=false;
  st.className='script-gen-status '+kind;
  st.innerHTML=html;
}
function setOneClickStep(stepIdx, total, label, sub, intra){
  const t=document.getElementById('oneClickStepText');
  if(t) t.textContent='第 '+(stepIdx+1)+'/'+total+' 步：'+label;
  const fill=document.getElementById('oneClickFill');
  if(fill) fill.style.width=Math.max(0,Math.min(100,Math.round((stepIdx+(intra||0))/total*100)))+'%';
  const sb=document.getElementById('oneClickSubText');
  if(sb) sb.textContent=sub||'';
}

async function runOneClick(){
  const topicEl=document.getElementById('oneClickTopic'), countEl=document.getElementById('oneClickScenes');
  const topic=(topicEl.value||'').trim();
  const rawCount=(countEl.value||'').trim();
  const scenes=rawCount===''?null:Math.max(1,Math.min(20,parseInt(rawCount,10)||0))||null;
  const steps=oneClickCheckedSteps();
  if(topic.length<2){
    showOneClickStatus('err','先写一句主题：想讲什么，比如“748B 模型塞进一张 4090，到底是真是假”。');
    topicEl.focus(); return;
  }
  if(!steps.length){ showOneClickStatus('err','至少勾一个步骤：不然不知道要做什么。'); return; }
  if(!currentProject){
    showOneClickStatus('err','先打开一个项目：一句话生成会把脚本、分镜、配音和成片都存进这个项目里。');
    return;
  }
  if(!serverUp){
    showOneClickStatus('err','本地服务没连上：先在终端跑 '+START_CMD+'，再刷新本页。');
    return;
  }
  const has=id=>steps.some(s=>s.id===id);
  const ta=document.getElementById('narration');
  if(has('script') && ta.value.trim() && !confirm('脚本框里已有内容，生成的新稿会替换它，确定吗？')) return;

  const total=steps.length;
  const startedAt=Date.now();
  const elapsed=()=>((Date.now()-startedAt)/1000).toFixed(0)+'s';
  let stepIdx=0, curLabel='';
  oneClickRunning=true; oneClickActive=true;
  setOneClickControls(true);
  const prog=document.getElementById('oneClickProgress'); if(prog) prog.hidden=false;
  const fill=document.getElementById('oneClickFill'); if(fill) fill.style.width='0%';
  const el=document.getElementById('oneClickElapsed'); if(el) el.textContent='已耗时 0s';
  showOneClickStatus('running','正在按勾选跑全流程，别关页面…');
  oneClickTimer=setInterval(()=>{ const e2=document.getElementById('oneClickElapsed'); if(e2) e2.textContent='已耗时 '+elapsed(); },500);
  const failHtml=(err)=>{
    const reason=(err&&err.reason)||(err&&err.message)||'失败。';
    const next=(err&&err.next_steps)||[];
    return '停在“'+curLabel+'”这一步：'+escHtml(reason)
      +(next.length?'<ul>'+next.map(x=>'<li>'+escHtml(x)+'</li>').join('')+'</ul>':'')
      +'<button type="button" id="oneClickSettingsBtn">去模型设置检查</button>';
  };
  try{
    // ① 写脚本
    if(has('script')){
      curLabel='写脚本';
      setOneClickStep(stepIdx,total,'正在写脚本…','按主题让大模型写脚本，写完填进脚本框。',0);
      const j=await callGenerateScript(topic, scenes);
      ta.value=j.script||'';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      saveProjectSoon({script:ta.value});
      updateStepBar(); updateScriptHeroCount();
      const gen=document.getElementById('genSegBtn'); if(gen) gen.click(); // 自动分段：每段 = 一句口播
      setOneClickStep(stepIdx,total,'写脚本完成','写好了：'+j.scenes.length+' 段脚本（'+j.chars+' 字），已自动分了 '+narrSegs.length+' 段。',1);
      stepIdx++;
    }
    // ② 排分镜
    if(has('plan')){
      curLabel='排分镜';
      let segs=collectSegs();
      if(!segs.length){ const gen=document.getElementById('genSegBtn'); if(gen) gen.click(); segs=collectSegs(); }
      if(!segs.length) throw new Error('脚本是空的，排不了分镜：先写几句口播，一段话一个画面，空一行分段。');
      setOneClickStep(stepIdx,total,'正在排分镜…','正在调用分镜模型规划每段画面…',0);
      const planned=await planVisuals(segs, document.getElementById('oneClickSubText'), 'model');
      if(!planned.ok){
        const err=new Error(planned.error.reason||'排分镜失败。');
        err.next_steps=planned.error.next_steps||[];
        throw err;
      }
      currentScenes=buildScenes(segs); renderSceneCards();
      if(currentProject) await saveProject({segments:segs, scenes:currentScenes});
      setOneClickStep(stepIdx,total,'排分镜完成','已规划 '+segs.length+' 场画面，分镜表在下面，逐场改都行。',1);
      stepIdx++;
    }
    // ③ 配音
    if(has('dub')){
      curLabel='配音';
      const kind=document.querySelector('input[name="oneClickDubKind"]:checked')?.value||'draft';
      const text=fishDubText();
      if(!text.trim()) throw new Error('配音文本是空的：先在上面写几句口播，一段话一个画面，空一行分段。');
      if(kind==='publish' && !confirm('正式配音用付费模型 s3-pro，会按 Fish Audio 的计费扣费（不是免费额度）。\n\n文本 '+text.length+' 字，确认要生成吗？')){
        // 用户在二次确认里点了取消：停在这一步，不算失败，但要说清楚
        showOneClickStatus('err','已在“配音”这一步停下：你在正式配音的确认框里点了取消，没扣费，也没继续往下跑。想继续就再点一次「一句话生成」。');
        return;
      }
      const label=kind==='publish'?'正在正式配音…':'正在试听配音…';
      setOneClickStep(stepIdx,total,label,'文本 '+text.length+' 字，配音要花一点时间，别关页面。',0);
      const res=await startFishDubJob(kind, text, (jj, secs)=>{
        const last=(jj.log&&jj.log.length)?jj.log[jj.log.length-1]:'';
        setOneClickStep(stepIdx,total,label,'配音生成中…已用 '+secs.toFixed(0)+'s'+(last?' · '+last:''),0.5);
      });
      setOneClickStep(stepIdx,total,'配音完成','配音好了 · '+res.model+' · '+res.duration+'s · '+res.segments+' 段，正在按时间戳对齐分段…',0.9);
      const aligned=await alignSegsToTimestamps();
      if(!aligned) throw new Error('配音好了，但按时间戳对齐分段没成功：看配音面板里的提示，手动点“按时间戳对齐分段”后再点「一键生成口播片」。');
      setOneClickStep(stepIdx,total,'配音完成','配音好了 · '+res.model+' · '+res.duration+'s · '+res.segments+' 段，分段已按配音时间戳对齐。',1);
      stepIdx++;
    }
    // ④ 生成视频
    if(has('film')){
      curLabel='生成视频';
      let segs=collectSegs();
      if(!segs.length){ const gen=document.getElementById('genSegBtn'); if(gen) gen.click(); segs=collectSegs(); }
      if(!segs.length) throw new Error('脚本是空的，生成不了视频：先写几句口播，一段话一个画面，空一行分段。');
      applyScenesToItems(segs);
      currentScenes=buildScenes(segs); renderSceneCards();
      if(currentProject) await saveProject({segments:segs, audio:narrAudio, scenes:currentScenes});
      renderSegTable();
      setOneClickStep(stepIdx,total,'正在生成视频…','正在逐帧渲染并拼接成片…',0);
      // 配音没勾时用项目里已有的配音（narrAudio 打开项目时就从 project.json 恢复了），没有就无声出片
      await new Promise((resolve,reject)=>{
        startJob('narration',{segments:segs,theme:state.theme,audio:narrAudio,impact:!!state.filmParts.impact},'口播片',(p)=>{
          if(p.status==='done') resolve(p.result);
          else if(p.status==='error') reject(new Error(p.error||'生成视频失败'));
          else if(p.total>0) setOneClickStep(stepIdx,total,'正在生成视频…',(p.label||'渲染中')+' · '+Math.round(p.done/p.total*100)+'%',p.done/p.total);
        });
      });
      setOneClickStep(stepIdx,total,'生成视频完成','成片好了，在右侧“渲染”签页里，点开直接播。',1);
      stepIdx++;
    }
    if(fill) fill.style.width='100%';
    const t=document.getElementById('oneClickStepText'); if(t) t.textContent='全部完成 · 用时 '+elapsed();
    showOneClickStatus('ok','一句话生成跑完了，用时 '+elapsed()+'。'
      +(has('film')?'成片在右侧“渲染”签页里，点开直接播；想改哪场就去分镜表/分段里改，改完只重渲那场就行。':'跑完的步骤都已存进这个项目里，接着改、接着生成都行。'));
  }catch(e){
    showOneClickStatus('err', failHtml(e));
    const gs=document.getElementById('oneClickSettingsBtn'); if(gs) gs.onclick=()=>openPlannerSettings();
  }finally{
    if(oneClickTimer){ clearInterval(oneClickTimer); oneClickTimer=null; }
    setOneClickControls(false);
    oneClickRunning=false; oneClickActive=false;
  }
}

function wireOneClick(){
  const btn=document.getElementById('oneClickBtn'); if(!btn) return;
  btn.onclick=()=>{ if(!oneClickRunning) runOneClick(); };
  const dub=document.getElementById('oneClickStepDub');
  const syncDubKind=()=>{
    const wrap=document.getElementById('oneClickDubKindWrap');
    if(wrap) wrap.classList.toggle('disabled', !dub.checked);
    document.querySelectorAll('input[name="oneClickDubKind"]').forEach(r=>{ r.disabled=!dub.checked; });
  };
  if(dub){ dub.addEventListener('change', syncDubKind); syncDubKind(); }
}

/* ---- 一键生成前的确认框：先问清调不调大模型 ---- */
function normalizePlannerProvider(p){
  // 服务端已归一化，这里再兜底：旧版 "gemini" 没有单选框可对上，
  // 不归一化就会出现“没选中任何项、看起来切回默认”的假象。
  p=String(p||'').trim().toLowerCase();
  if(p==='gemini'||p==='gemini-key') return 'gemini-key';
  if(p==='adc') return 'adc';
  if(p==='openai') return 'openai';
  return 'gemini-key';
}
function plannerProviderLabel(cfg){
  if(!cfg) return '没连上本地服务';
  const p=normalizePlannerProvider(cfg.provider);
  const name=p==='openai'?'OpenAI 兼容接口':p==='adc'?'Google ADC':'Gemini API Key';
  const model=p==='openai'?(cfg.openai_model||'（没填模型名）'):(cfg.gemini_model||'');
  const src=cfg.source==='ui'?'界面保存的设置':cfg.source==='env'?'环境变量':'';
  return name+' · 模型 '+model+(src?'（'+src+'）':'');
}
async function fetchPlannerConfig(){
  try{ const r=await fetch('/api/planner-config'); if(r.ok) return await r.json(); }
  catch(e){}
  return null;
}
function askPlannerMode(hasExistingScenes){
  return new Promise(async resolve=>{
    const modal=$('#plannerConfirmModal'); if(!modal){ resolve('local'); return; }
    const cfg=await fetchPlannerConfig();
    const info=$('#plannerConfirmInfo');
    if(info){
      const configured=cfg&&cfg.configured;
      info.innerHTML='当前分镜模型：<b>'+escHtml(plannerProviderLabel(cfg))+'</b> · '
        +(configured?'已配置':'<b class="err-text">未配置</b>')
        +(configured?'':'（点“调用模型生成”会直接报错，请先去右栏“设置”里配好，或选本地规则）');
    }
    const warn=$('#plannerConfirmWarn');
    if(warn) warn.hidden=!(hasExistingScenes);
    const exBtn=$('#plannerUseExistingBtn');
    if(exBtn) exBtn.hidden=!hasExistingScenes;
    const done=v=>{ modal.hidden=true; document.removeEventListener('keydown',onKey); resolve(v); };
    const onKey=e=>{ if(e.key==='Escape') done(null); };
    document.addEventListener('keydown',onKey);
    $('#plannerUseModelBtn').onclick=()=>done('model');
    $('#plannerUseLocalBtn').onclick=()=>done('local');
    if(exBtn) exBtn.onclick=()=>done('existing');
    $('#plannerCancelBtn').onclick=()=>done(null);
    modal.onclick=e=>{ if(e.target===modal) done(null); };
    modal.hidden=false;
  });
}

/* ---- 排分镜运行中横幅：固定在分镜面板顶部，大转圈 + 进度条 + 已耗时 ----
   planVisuals 是唯一入口：直接点两个排分镜按钮和一键生成里的排分镜都走它，
   所以横幅和按钮置灰都在这里统一管，跑完（成功/失败/超时）一定收起来。 */
let scenesRunningTimer=null;
let oneClickActive=false; // 一句话生成跑全流程时为 true：排分镜横幅和分镜报错框不单独弹，进度和报错都由一句话面板统一管
function showScenesRunning(mode){
  const box=$('#scenesRunning'); if(!box) return;
  if(oneClickActive){
    // 一句话生成在跑：只置灰两个排分镜按钮，横幅不单独弹，免得和一句话进度条打架
    busyBtn($('#genScenesBtn'),'排分镜中…');
    busyBtn($('#genScenesLocalBtn'),'排分镜中…');
    return;
  }
  const t=$('#scenesRunningText');
  if(t) t.textContent=mode==='local'?'正在按本地规则排分镜，请稍候…':'正在排分镜，请稍候…';
  const e=$('#scenesRunningElapsed'); if(e) e.textContent='已耗时 0s';
  box.hidden=false;
  const startedAt=Date.now();
  if(scenesRunningTimer) clearInterval(scenesRunningTimer);
  scenesRunningTimer=setInterval(()=>{
    const el=$('#scenesRunningElapsed');
    if(el) el.textContent='已耗时 '+((Date.now()-startedAt)/1000).toFixed(0)+'s';
  },500);
  busyBtn($('#genScenesBtn'),'排分镜中…');
  busyBtn($('#genScenesLocalBtn'),'排分镜中…');
}
function hideScenesRunning(){
  if(oneClickActive) return; // 一句话生成在跑：横幅本来就没弹，按钮由一句话流程结束时统一恢复
  const box=$('#scenesRunning'); if(box) box.hidden=true;
  if(scenesRunningTimer){ clearInterval(scenesRunningTimer); scenesRunningTimer=null; }
  freeBtn($('#genScenesBtn'));
  freeBtn($('#genScenesLocalBtn'));
}
async function planVisuals(items,statusEl,mode){
  /* mode 必须显式传：'model' 调外部模型（失败就报错、不回落），
     'local' 只用本地规则（不发外部请求）。返回 {ok, mode}，调用方按 ok 决定
     是继续生成还是停下来给用户看报错。 */
  mode=(mode==='local')?'local':'model';
  if(!items.length) return {ok:false, mode, error:{reason:'文本是空的，排不了分镜。'}};
  showScenesRunning(mode);
  if(statusEl) statusEl.textContent=mode==='local'?'正在按本地规则排每段画面…':'正在调用分镜模型规划每段画面…';
  hidePlannerError();
  try{
    const r=await fetch('/api/plan-visuals',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mode, rounds:items.map(x=>({text:x.text,file:x.file,dur:x.dur,visual:x.visual,overridden:!!x.overridden}))}),
      signal:AbortSignal.timeout(130000)});
    const j=await r.json();
    if(!r.ok){
      const err={reason:j.reason||j.error||('HTTP '+r.status), error_code:j.error_code||'', next_steps:j.next_steps||[]};
      lastPlannerMsg=err.reason;
      if(statusEl) statusEl.textContent='分镜模型没调通，这次没生成：'+err.reason;
      showPlannerError(err);
      hideScenesRunning();
      return {ok:false, mode, error:err};
    }
    (j.scenes||[]).forEach((scene,i)=>{
      const item=items[(scene.index||i+1)-1]; if(!item) return;
      if(scene.visual&&scene.visual.nodes&&scene.visual.nodes.length) item.visual=scene.visual;
      if(scene.style&&!item.overridden){
        item.file=scene.style;
        const style=STYLES.find(x=>x.file===scene.style);
        if(style){item.styleName=style.name;item.autoStyleName=style.name;}
      }
      if(scene.visual){
        if(scene.visual.title) item.line=scene.visual.title;
        if(scene.visual.keyword) item.keyword=scene.visual.keyword;
        item.title=item.line||item.title;
      }
    });
    const fb=(j.scenes||[]).filter(x=>x.source==='fallback').length;
    const localN=(j.scenes||[]).filter(x=>x.source==='local').length;
    lastPlannerMsg=fb?('其中 '+fb+' 场模型没给出可用规格，用了本地规则。'):'';
    if(statusEl) statusEl.textContent=mode==='local'
      ?('已按本地规则排好 '+items.length+' 场画面（没调外部模型）。')
      :('已用 '+(j.provider==='gemini'?'Gemini ':'')+j.model+' 规划画面。'+lastPlannerMsg);
    hideScenesRunning();
    return {ok:true, mode};
  }catch(e){
    const err={reason:(e.name==='TimeoutError'||e.name==='AbortError')
      ?'分镜模型请求 30 秒没回应：网络慢或模型忙，稍后再试一次。':e.message,
      error_code:(e.name==='TimeoutError'||e.name==='AbortError')?'planner_timeout':'planner_network',
      next_steps:['等一会儿再点重试，模型可能只是一时忙；','检查本机网络，再点右栏「设置」→「测试分镜模型连接」确认模型能接通。']};
    lastPlannerMsg=err.reason;
    if(statusEl) statusEl.textContent='分镜模型没调通，这次没生成：'+err.reason;
    showPlannerError(err);
    hideScenesRunning();
    return {ok:false, mode, error:err};
  }
}
/* 一键生成的统一入口：先弹确认框问清调不调模型，再按选择走。
   返回 null 表示用户取消、或 model 失败（报错已展示），调用方直接停下，
   不开始渲染、不静默回落。 */
async function confirmAndPlan(items, statusEl){
  const hasExisting=applyScenesToItems(items);
  const choice=await askPlannerMode(hasExisting);
  if(!choice) return null;
  if(choice==='existing') return {ok:true, mode:'existing'};
  const res=await planVisuals(items,statusEl,choice);
  if(!res.ok) return null;
  return {ok:true, mode:choice};
}
async function startTextFilm(){
  const script=$('#narration').value;
  const rounds=parseShowcaseText(script);
  const st=$('#showcaseTextStatus');
  if(!rounds.length){ if(st) st.textContent='文本是空的：先输入一段文字，一段话就是一轮画面。'; $('#narration').focus(); return; }
  if(rounds.length>60){ if(st) st.textContent=`文本拆出了 ${rounds.length} 段，最多先做 60 段，请拆成两个项目。`; return; }
  pendingGenerateRetry=()=>startTextFilm();
  // 确认框 + 排分镜这段时间也算运行中：先把入口按钮置灰，取消/失败就恢复；
  // 走到 startJob 后由 setRunButtons 接管，跑完再恢复。
  const genBtn=$('#renderTextFilmBtn'), filmBtn=$('#runFilmBtn');
  busyBtn(genBtn,'生成中…'); busyBtn(filmBtn,'生成中…');
  const planned=await confirmAndPlan(rounds,st);
  if(!planned){ freeBtn(genBtn); freeBtn(filmBtn); return; }
  if(planned.mode==='existing'){ if(st) st.textContent='按你微调过的分镜表渲染，这次不调模型。'; }
  else { currentScenes=buildScenes(rounds); renderSceneCards(); }
  if(currentProject) await saveProject({script,showcaseSource:'text',showcaseStyleOverrides:{...state.showcaseStyleOverrides},showcaseSegLen:state.showcaseSegLen,showcaseMaxRounds:state.showcaseMaxRounds,mode:'showcase',scenes:currentScenes,filmParts:{...state.filmParts}});
  syncProjectCard();
  const total=textFilmTotal(rounds);
  startJob('text-film',{
    theme:state.theme, script, rounds, parts:{...state.filmParts}, music:{...state.music},
    title:rounds[0].keyword,
    subtitle:rounds[0].text.slice(0,34),
    endingLine1:'这就是',
    endingLine2:rounds[0].keyword,
  },'文本展示片 '+formatSeconds(total));
}
/* ---- 一键生成后微调：只重渲改过的场 / 全部重渲 ---- */
function updateRerenderPanel(){
  const panel=$('#rerenderPanel'); if(!panel) return;
  if(!lastGenerated){ panel.hidden=true; return; }
  panel.hidden=false;
  const changed=[...dirtyScenes].sort((a,b)=>a-b);
  const cb=$('#rerenderChangedBtn'), ab=$('#rerenderAllBtn'), hint=$('#rerenderHint');
  const label=changed.length===1?('只重渲改过的那场（第 '+changed[0]+' 场）')
    :changed.length>1?('只重渲改过的 '+changed.length+' 场（第 '+changed.join('、')+' 场）')
    :'只重渲改过的那场';
  if(cb){ cb.textContent=label; cb.disabled=!changed.length||paramsChanged; }
  if(ab) ab.disabled=false;
  if(hint){
    hint.textContent=!changed.length
      ? '生成后还没改过分镜/分段：改一场分镜表或一段分段，这里就能只重渲那一场，不用整片重来。'
      :paramsChanged
        ? '主题、配乐、可选部件或时长这类全局参数也改了，只重渲一场会让各场参数不一致，先点「全部重渲」。'
        : '已改 '+changed.length+' 场，只重渲它们会覆盖同名分段文件，其余场不动；要拼出新整片就点「全部重渲」。';
  }
}
function currentItemsForRerender(){
  if(state.mode==='narration'){
    const segs=collectSegs();
    applyScenesToItems(segs);
    return {mode:'narration', items:segs};
  }
  const rounds=parseShowcaseText();
  applyScenesToItems(rounds);
  return {mode:'showcase', items:rounds};
}
async function rerenderChanged(){
  const changed=[...dirtyScenes].sort((a,b)=>a-b);
  if(!changed.length||!lastGenerated) return;
  const built=currentItemsForRerender();
  if(!built.items.length) return;
  pendingRerender={kind:built.mode==='narration'?'narration-scenes':'text-film-scenes', indices:changed};
  const label='只重渲第 '+changed.join('、')+' 场';
  if(built.mode==='narration'){
    startJob('narration-scenes',{segments:built.items,indices:changed,theme:state.theme,impact:!!state.filmParts.impact},label);
  } else {
    startJob('text-film-scenes',{rounds:built.items,indices:changed,theme:state.theme,parts:{...state.filmParts}},label);
  }
}
function rerenderAllFilm(){
  const built=currentItemsForRerender();
  if(!built.items.length) return;
  pendingGenerateRetry=()=>rerenderAllFilm();
  if(built.mode==='narration'){
    if(currentProject) saveProject({segments:built.items,audio:narrAudio,scenes:currentScenes});
    startJob('narration',{segments:built.items,theme:state.theme,audio:narrAudio,impact:!!state.filmParts.impact},'口播片（全部重渲）');
  } else {
    const total=textFilmTotal(built.items);
    if(currentProject) saveProject({script:$('#narration').value,showcaseSource:'text',mode:'showcase',scenes:currentScenes,filmParts:{...state.filmParts}});
    startJob('text-film',{theme:state.theme,script:$('#narration').value,rounds:built.items,parts:{...state.filmParts},music:{...state.music},title:built.items[0].keyword,subtitle:built.items[0].text.slice(0,34),endingLine1:'这就是',endingLine2:built.items[0].keyword},'文本展示片（全部重渲） '+formatSeconds(total));
  }
}
function wireRerender(){
  const cb=$('#rerenderChangedBtn'); if(cb) cb.onclick=rerenderChanged;
  const ab=$('#rerenderAllBtn'); if(ab) ab.onclick=rerenderAllFilm;
  const retry=$('#plannerErrorRetryBtn');
  if(retry) retry.onclick=()=>{ busyBtn(retry,'重试中…'); hidePlannerError(); if(pendingGenerateRetry) pendingGenerateRetry(); };
  const gs=$('#plannerErrorSettingsBtn');
  if(gs) gs.onclick=()=>{ openPlannerSettings(); };
  const ss=$('#stepwiseScenesBtn');
  if(ss) ss.onclick=()=>{ if(currentProject) goProject(currentProject.id,'scenes'); else { const el=$('#scenesEditor'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); } };
  const sg=$('#stepwiseSegsBtn');
  if(sg) sg.onclick=()=>{
    if(currentProject){ goProject(currentProject.id,'segments'); return; }
    const el=state.mode==='narration'
      ? document.querySelector('.seg-table-wrap')
      : document.querySelector('#showcaseTextControls');
    if(el) el.scrollIntoView({behavior:'smooth',block:'center'});
  };
  const sp=$('#stepwiseParamsBtn');
  if(sp) sp.onclick=()=>{ if(currentProject){ goProject(currentProject.id,'render'); return; } showSideTab('render'); const el=document.querySelector('.side-col'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); };
}
function wireShowcaseText(){
  document.querySelectorAll('[data-showcase-source]').forEach(b=>{
    b.onclick=()=>{
      state.showcaseSource=b.dataset.showcaseSource==='template'?'template':'text';
      saveProjectSoon({showcaseSource:state.showcaseSource});
      syncProjectCard();
      renderShots();
    };
  });
  const rb=$('#renderTextFilmBtn'); if(rb) rb.onclick=startTextFilm;
  document.querySelectorAll('#filmParts [data-part]').forEach(cb=>{
    cb.onchange=()=>{ state.filmParts[cb.dataset.part]=cb.checked;
      markParamsChanged();
      saveProjectSoon({filmParts:{...state.filmParts}}); syncProjectCard(); renderShots(); };
  });
  const tsl=$('#textSegLen');
  if(tsl) tsl.onchange=()=>{
    state.showcaseSegLen=cleanShowcaseSegLen(tsl.value);
    tsl.value=String(state.showcaseSegLen);
    markParamsChanged();
    saveProjectSoon({showcaseSegLen:state.showcaseSegLen});
    syncProjectCard(); renderShots();
  };
  const tmr=$('#textMaxRounds');
  if(tmr){
    tmr.addEventListener('input',()=>{
      state.showcaseMaxRounds=cleanShowcaseMaxRounds(tmr.value);
      markParamsChanged();
      saveProjectSoon({showcaseMaxRounds:state.showcaseMaxRounds});
      syncProjectCard(); renderShots();
    });
    tmr.onchange=()=>{ tmr.value=String(state.showcaseMaxRounds); };
  }
}

/* ---- 口播模式：上传录音 + 分段配置 ---- */
let narrAudio=null, narrSegs=[];
function styleOptions(sel){
  return STYLES.map(x=>`<option value="${x.file}" ${x.file===sel?'selected':''}>${x.n} ${x.name}</option>`).join('');
}
function renderSegTable(){
  const body=$('#segBody'); if(!body) return;
  body.innerHTML=narrSegs.map((sg,i)=>`<tr data-i="${i}">
    <td><input class="seg-text" value="${escHtml(sg.text||'')}"></td>
    <td><select class="seg-style">${styleOptions(sg.file)}</select></td>
    <td><input class="seg-start" type="number" step="0.01" min="0" value="${(+sg.start||0).toFixed(2)}"></td>
    <td><input class="seg-dur" type="number" step="0.01" min="0.8" value="${(+sg.dur||3).toFixed(2)}"></td>
    <td><button type="button" class="seg-del danger">删</button></td>
  </tr>`).join('');
  body.querySelectorAll('.seg-del').forEach(b=>b.onclick=()=>{
    const i=+b.closest('tr').dataset.i;
    const txt=(narrSegs[i]&&narrSegs[i].text)||'';
    if(!confirm('删掉这一段口播？\n'+(txt?'“'+txt.slice(0,40)+'”':'')+'\n这段的文字、风格和时长都会删掉，删了就找不回来。')) return;
    narrSegs.splice(i,1); renderSegTable();
  });
  // 分段表里改文字/风格/开始/时长：只重渲时定位到这一段
  body.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',()=>{
    const tr=el.closest('tr'); if(!tr) return;
    markSceneDirty(+tr.dataset.i+1);
  }));
}
function collectSegs(){
  const body=$('#segBody'); if(!body) return [];
  return [...body.querySelectorAll('tr')].map((tr,i)=>{
    const text=tr.querySelector('.seg-text').value.trim();
    const old=narrSegs[i]||{};
    return {
      text,
      title:(old.text===text&&old.title)?old.title:text.slice(0,12),
      keyword:old.text===text?old.keyword:undefined,
      visual:(old.text===text&&old.visual)?old.visual:deriveVisual(text),
      file:tr.querySelector('.seg-style').value,
      start:+tr.querySelector('.seg-start').value||0,
      dur:Math.max(0.8,+tr.querySelector('.seg-dur').value||3),
    };
  });
}
async function loadSegConfig(){
  // 项目打开时分段配置以 project.json 为准，别让旧的 work/narration.json 盖掉它
  if(currentProject) return;
  try{
    const r=await fetch('/api/narration/config'); if(!r.ok) return;
    const j=await r.json();
    if(j.segments&&j.segments.length){ narrSegs=j.segments; narrAudio=j.audio||null; renderSegTable(); }
    if(narrAudio){ const st=$('#audioStatus'); if(st) st.textContent='已上传录音：'+narrAudio; }
  }catch(e){}
}
function wireNarration(){
  // 配音来源二选一：本地上传 / Fish 生成，按项目存，切换立即保存并切换面板
  document.querySelectorAll('input[name="dubSource"]').forEach(r=>{
    r.addEventListener('change',()=>{ if(currentProject) saveDubSource(r.value); else applyDubSource(); });
  });
  const la=$('#localAlignBtn'); if(la) la.onclick=alignSegsToTimestamps;
  const up=$('#uploadAudioBtn');
  if(up) up.onclick=async()=>{
    const f=$('#audioFile').files[0];
    if(!f){ const st=$('#audioStatus'); if(st) st.textContent='先选一个录音文件（wav / mp3 / m4a）。'; return; }
    const fd=new FormData(); fd.append('file',f);
    if(currentProject) fd.append('project_id', currentProject.id);
    const st=$('#audioStatus'); if(st) st.textContent='上传中…';
    busyBtn(up,'上传中…');
    try{
      const r=await fetch('/api/upload',{method:'POST',body:fd});
      const j=await r.json();
      if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
      narrAudio=j.path;
      if(st) st.textContent='已上传录音：'+j.path+'（'+(j.size/1024).toFixed(0)+' KB）';
      if(currentProject) saveProject({audio:narrAudio, dubSource:'local'});
      await buildLocalTimestamps(j.path);
    }catch(e){ if(st) st.textContent='上传失败：'+e.message; }
    finally{ freeBtn(up); }
  };
  const an=$('#analyzeBtn');
  if(an) an.onclick=async()=>{
    if(!narrAudio){ const st=$('#audioStatus'); if(st) st.textContent='先上传录音。'; return; }
    const st=$('#audioStatus'); if(st) st.textContent='正在按静音切句…';
    busyBtn(an,'切句中…');
    try{
      const r=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({audio:narrAudio})});
      const j=await r.json();
      if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
      narrSegs=j.speech.map((sp,i)=>({text:'',file:STYLES[i%STYLES.length].file,start:sp.start,dur:sp.dur}));
      renderSegTable();
      if(st) st.textContent=`录音 ${j.duration}s，切出 ${j.speech.length} 段说话；每段的文字和风格自己填。`;
    }catch(e){ if(st) st.textContent='切句失败：'+e.message; }
    finally{ freeBtn(an); }
  };
  // v1 口播里标注的分镜类型 -> v2 风格页（没有一对一的，就按最接近的落）
  const TYPE_TO_STYLE={big_card:'03-product-launch.html',comparison_split:'01-flat-science.html',flow_nodes:'04-whiteboard.html'};
  function genSegsFromText(){
    const shots=parseNarration();
    let t=0;
    let previousFile='';
    narrSegs=shots.map((sh,i)=>{ const file=pickStyleFile(sh.text,sh.type,i,previousFile); previousFile=file; const sg={text:sh.text,title:sh.keyword||sh.title||sh.text.slice(0,12),keyword:sh.keyword,visual:deriveVisual(sh.text,sh.title,sh.keyword),file,start:+t.toFixed(2),dur:+sh.dur.toFixed(2)}; t+=sh.dur; return sg; });
    renderSegTable();
    return narrSegs.length;
  }
  const gen=$('#genSegBtn');
  if(gen) gen.onclick=()=>{
    const n=genSegsFromText();
    const st=$('#audioStatus'); if(st) st.textContent=n?('已生成 '+n+' 段，检查一下风格和时长，没问题就点“一键生成口播片”。'):'脚本是空的，先写几句口播。';
  };
  const add=$('#addSegBtn');
  if(add) add.onclick=()=>{ narrSegs.push({text:'',file:state.style.file,start:0,dur:3}); renderSegTable(); };
  const save=$('#saveSegBtn');
  if(save) save.onclick=async()=>{
    narrSegs=collectSegs();
    const st=$('#audioStatus');
    busyBtn(save,'保存中…');
    try{
      if(currentProject){
        await saveProject({segments:narrSegs, audio:narrAudio});
        if(st) st.textContent='已保存到项目里，共 '+narrSegs.length+' 段。';
      } else {
        const r=await fetch('/api/narration/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({segments:narrSegs,audio:narrAudio})});
        const j=await r.json();
        if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
        if(st) st.textContent='已保存到 work/narration.json，共 '+narrSegs.length+' 段。';
      }
    }catch(e){ if(st) st.textContent='保存失败：'+e.message; }
    finally{ freeBtn(save); }
  };
  const rn=$('#renderNarrBtn');
  if(rn) rn.onclick=async()=>{
    narrSegs=collectSegs();
    // 分段表是空的就直接从脚本生成：写完脚本点这一个按钮就能出片
    if(!narrSegs.length) genSegsFromText();
    const st=$('#audioStatus');
    if(!narrSegs.length){ if(st) st.textContent='脚本是空的：先在上面写几句口播，一段话一个画面，空一行分段。'; return; }
    pendingGenerateRetry=()=>{ const b=$('#renderNarrBtn'); if(b) b.click(); };
    // 确认框 + 排分镜这段时间也算运行中：先置灰，取消/失败就恢复；
    // 走到 startJob 后由 setRunButtons 接管，跑完再恢复。
    busyBtn(rn,'生成中…');
    const planned=await confirmAndPlan(narrSegs,st);
    if(!planned){ freeBtn(rn); return; }
    if(planned.mode==='existing'){ if(st) st.textContent='按你微调过的分镜表渲染，这次不调模型。'; }
    else { currentScenes=buildScenes(narrSegs); renderSceneCards(); }
    if(currentProject) await saveProject({segments:narrSegs,audio:narrAudio,scenes:currentScenes});
    renderSegTable();
    startJob('narration',{segments:narrSegs,theme:state.theme,audio:narrAudio,impact:!!state.filmParts.impact},'口播片');
  };
  renderSegTable(); loadSegConfig(); applyDubSource();
}

/* ---- 口播模式：Fish Audio 配音（试听免费 / 正式付费） ---- */
const DEFAULT_FISH_VOICE='2384964f6e6e4ea2a23b6c66a285c15f';
let fishTimer=null, fishLast=null;  // {audio, timestamps, duration, segments, model, purpose}
let localLast=null;  // 本地上传录音：{audio, timestamps, duration, segments}，时间戳是按静音切出的说话段，不是逐字
/* 配音来源按项目存：local（自己录音上传）/ fish（Fish Audio 生成），默认 fish（老行为不变）。 */
function dubSourceValue(){
  // 打开了项目就以项目为准（别读 DOM，否则 HTML 默认选中的 Fish 会把已存的 local 盖掉）；
  // 没打开项目才读界面上选中的那个。
  if(currentProject && currentProject.dubSource) return currentProject.dubSource==='local'?'local':'fish';
  const checked=document.querySelector('input[name="dubSource"]:checked');
  return checked?checked.value:'fish';
}
function applyDubSource(src){
  // src 显式传进来时（用户刚点的单选）就按它来；不传才按项目/界面现有值
  src = src || dubSourceValue();
  document.querySelectorAll('input[name="dubSource"]').forEach(r=>{ r.checked=(r.value===src); });
  const lb=$('#localDubBlock'), fp=$('#fishPanel'), st=$('#dubSourceState');
  if(lb) lb.hidden=(src!=='local');
  if(fp) fp.hidden=(src!=='fish');
  if(st) st.textContent=(src==='local'?'本地上传录音':'Fish Audio 生成');
  if(currentProject) currentProject.dubSource=src;
}
async function saveDubSource(src){
  if(!currentProject) return;
  applyDubSource(src);
  try{ await saveProject({dubSource:src}); }catch(e){}
}
async function buildLocalTimestamps(audioPath){
  // 上传完本地录音就按静音切说话段，写成 timestamps.json 当主时钟
  const st=$('#audioStatus');
  try{
    const r=await fetch('/api/audio/timestamps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({audio:audioPath, project_id:currentProject?currentProject.id:undefined})});
    const j=await r.json();
    if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
    localLast={audio:audioPath, timestamps:j.timestamps, duration:j.duration, segments:j.segments};
    const player=$('#localAudioPlayer'); if(player) player.src=audioPath;
    const info=$('#localTsInfo');
    if(info) info.textContent='录音：'+audioPath+' · 总长 '+j.duration+'s · 按静音切出 '+j.segments+' 段说话（不是逐字时间戳，对齐按说话段走）。';
    const res=$('#localResult'); if(res) res.hidden=false;
    return true;
  }catch(e){ if(st) st.textContent='时间戳生成失败：'+e.message+'（录音已上传，仍可按静音自动分段）。'; return false; }
}
async function restoreLocalDub(){
  // 重开项目时，本地来源且 project.json 记了 source=local-upload，就把上次的时间戳找回来
  localLast=null;
  const res=$('#localResult'); if(res) res.hidden=true;
  if(!currentProject || (currentProject.dubSource||'fish')!=='local') return;
  const narr=currentProject.narration||{};
  if(narr.source!=='local-upload' || !currentProject.audio) return;
  const dir=currentProject.audio.slice(0, currentProject.audio.lastIndexOf('/'));
  try{
    const r=await fetch(dir+'/timestamps.json'); if(!r.ok) return;
    const j=await r.json();
    const segs=Array.isArray(j.segments)?j.segments:[];
    if(!segs.length) return;
    localLast={audio:currentProject.audio, timestamps:dir+'/timestamps.json', duration:+(j.duration||0), segments:segs.length};
    const player=$('#localAudioPlayer'); if(player) player.src=currentProject.audio;
    const info=$('#localTsInfo');
    if(info) info.textContent='录音：'+currentProject.audio+' · 总长 '+localLast.duration+'s · 按静音切出 '+segs.length+' 段说话（不是逐字时间戳，对齐按说话段走）。';
    if(res) res.hidden=false;
  }catch(e){}
}
function fishDubText(){
  // 分段表里有文字就按分段走（和画面一一对应），否则直接用脚本全文
  const segs=collectSegs();
  const fromSegs=segs.map(s=>s.text).filter(Boolean).join('\n');
  if(fromSegs.trim()) return fromSegs;
  return scriptBlocks().map(b=>parseScriptBlock(b).body).filter(Boolean).join('\n');
}
/* 音色是按项目的：存在当前项目 project.json 的 fishVoiceId 里，
   默认 18 技术教程男声；Key 是全局的，不在这里出现。 */
function fishVoiceValue(){
  const vid=$('#fishVoiceId');
  const v=vid?vid.value.trim():'';
  if(v) return v;
  if(currentProject && currentProject.fishVoiceId) return String(currentProject.fishVoiceId).trim();
  return DEFAULT_FISH_VOICE;
}
function applyFishVoiceToPanel(){
  const vid=$('#fishVoiceId');
  if(vid) vid.value=(currentProject && currentProject.fishVoiceId)||DEFAULT_FISH_VOICE;
  const vs=$('#fishVoiceState');
  if(vs) vs.textContent=currentProject?('当前项目音色，保存后存在本项目 project.json 里。'):('还没打开项目：先打开一个项目再选音色。');
}
async function loadFishConfig(){
  // 只看全局 Key 配没配（顶栏「模型设置」里配），不碰音色。
  const st=$('#fishKeyState'), chip=$('#fishConfigState'); if(!st) return;
  try{
    const r=await fetch('/api/fish-config'); const j=await r.json();
    st.childNodes[0].textContent=j.has_key?'全局 Fish Key：已配好。':(j.source==='helper'?'全局 Fish Key：未配，但本机已登记 Fish 连接，不用填 Key。':'全局 Fish Key：未配。');
    if(chip) chip.textContent=j.configured?('已接通 · '+(j.source==='helper'?'已登记的连接':j.source==='env'?'环境变量 Key':'已保存的 Key')):'未配置';
  }catch(e){ st.childNodes[0].textContent='配置加载失败：本地服务没连上？先在终端跑 '+START_CMD+' 再刷新。'; }
}
async function saveFishVoice(){
  const st=$('#fishStatus'), vs=$('#fishVoiceState');
  const v=fishVoiceValue();
  if(!currentProject){ if(st){ st.textContent='先打开一个项目再保存音色。'; st.className='hint err'; } return; }
  const btn=$('#saveFishVoiceBtn');
  busyBtn(btn,'保存中…');
  if(st){ st.textContent='保存音色中…'; st.className='hint'; }
  try{
    await saveProject({fishVoiceId:v});
    if(vs) vs.textContent='已保存到本项目：'+v;
    if(st){ st.textContent='音色已保存到本项目，下次打开这个项目还是这个音色。'; st.className='hint ok'; }
  }catch(e){ if(st){ st.textContent='保存音色失败：'+e.message; st.className='hint err'; } }
  finally{ freeBtn(btn); }
}
/* Fish 配音的 job 封装：配音面板的 runFishDub 和一句话生成共用。
   成功时更新 fishLast / narrAudio 并存进项目；失败抛 Error。
   onTick(job, secs) 每轮询一次调一次，给调用方更新进度用。 */
async function startFishDubJob(purpose, text, onTick){
  const params={purpose, text, reference_id:fishVoiceValue(), project_id:currentProject?currentProject.id:undefined};
  const startedAt=Date.now();
  const r=await fetch('/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'fish-tts',params})});
  const j=await r.json();
  if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
  const id=j.job_id;
  return new Promise((resolve,reject)=>{
    const timer=setInterval(async()=>{
      let jj;
      try{ const rr=await fetch('/api/jobs/'+id); jj=await rr.json(); }
      catch(e){ return; /* 轮询失败等下一次 */ }
      if(onTick) onTick(jj, (Date.now()-startedAt)/1000);
      if(jj.status==='done'||jj.status==='error'){
        clearInterval(timer);
        if(jj.status==='done'){
          fishLast=jj.result;
          narrAudio=jj.result.audio;
          if(currentProject) saveProject({audio:narrAudio, dubSource:'fish'});
          resolve(jj.result);
        } else {
          reject(new Error(jj.error||'配音失败'));
        }
      }
    }, 1500);
  });
}
async function runFishDub(purpose){
  const st=$('#fishStatus');
  const text=fishDubText();
  if(!text.trim()){ if(st){ st.textContent='配音文本是空的：先在上面写几句口播，一段话一个画面，空一行分段。'; st.className='hint err'; } return; }
  // Key 是全局的：先确认全局 Key 已配（或本机已登记 Fish 连接），没配就指去模型设置，不直接调接口
  try{
    const cr=await fetch('/api/fish-config'); const cj=await cr.json();
    if(!cj.configured){ if(st){ st.textContent='全局 Fish Key 还没配：点上面「去模型设置配 Key →」，在模型设置里粘贴 Fish Key 再保存（本机已登记 Fish 连接时可留空）。'; st.className='hint err'; } return; }
  }catch(e){ /* 服务不通就让下面接口报错，别在这里拦住 */ }
  if(purpose==='publish'){
    if(!confirm('正式配音用付费模型 s3-pro，会按 Fish Audio 的计费扣费（不是免费额度）。\n\n文本 '+text.length+' 字，确认要生成吗？')) return;
  }
  const draftBtn=$('#fishDraftBtn'), pubBtn=$('#fishPublishBtn');
  busyBtn(draftBtn,'试听生成中…'); busyBtn(pubBtn,'正式配音中…');
  if(st){ st.textContent=(purpose==='publish'?'正式配音（付费 s3-pro）':'试听配音（免费 s3-pro-free）')+'生成中…文本 '+text.length+' 字，配音要花一点时间，别关页面。'; st.className='hint'; }
  const res=$('#fishResult'); if(res) res.hidden=true;
  const startedAt=Date.now();
  try{
    const result=await startFishDubJob(purpose, text, (jj, secs)=>{
      if(st && jj.status==='running'){
        const last=(jj.log&&jj.log.length)?jj.log[jj.log.length-1]:'';
        st.textContent='配音生成中…已用 '+secs.toFixed(0)+'s'+(last?' · '+last:'');
      }
    });
    const secs=((Date.now()-startedAt)/1000).toFixed(0);
    if(st){ st.textContent='配音好了 · 用时 '+secs+'s · '+result.model+' · '+result.duration+'s · '+result.segments+' 段。'; st.className='hint ok'; }
    const player=$('#fishAudioPlayer'); if(player) player.src=result.audio;
    const rt=$('#fishResultText'); if(rt) rt.textContent='配音：'+result.audio+' · 总长 '+result.duration+'s · 逐字时间戳 '+result.segments+' 段（'+result.timestamps+'）。';
    if(res) res.hidden=false;
    const ast=$('#audioStatus'); if(ast) ast.textContent='已用 Fish 配音：'+result.audio+'（'+result.duration+'s），点“一键生成口播片”就混进去。';
  }catch(e){
    if(st){ st.textContent='配音失败：'+(e.message||'失败'); st.className='hint err'; }
  }finally{
    freeBtn(draftBtn); freeBtn(pubBtn);
  }
}
async function alignSegsToTimestamps(){
  // 对齐用的时间戳按当前配音来源走：Fish 是逐字时间戳，本地上传是按静音切出的说话段
  // 返回 true/false：配音面板的按钮忽略返回值，一句话生成按它决定是继续还是停下。
  const src=dubSourceValue();
  const last=(src==='local')?localLast:fishLast;
  const st=$('#fishStatus');
  if(!last){
    const msg=(src==='local')?'先上传一次本地录音，再按时间戳对齐。':'先生成一次配音，再按时间戳对齐。';
    if(st){ st.textContent=msg; st.className='hint err'; }
    const ast=$('#audioStatus'); if(ast && src==='local') ast.textContent=msg;
    return false;
  }
  const btn=(src==='local')?$('#localAlignBtn'):$('#fishAlignBtn');
  busyBtn(btn,'对齐中…');
  try{
    const r=await fetch(last.timestamps); const j=await r.json();
    const segs=Array.isArray(j.segments)?j.segments:[];
    const total=+(j.duration||(segs.length?segs[segs.length-1].end:0)||0);
    if(!total || !segs.length) throw new Error('时间戳文件里没有可用的时长。');
    narrSegs=collectSegs();
    if(!narrSegs.length) throw new Error('分段表是空的：先点“按脚本自动分段”生成分段表。');
    const oldTotal=narrSegs.reduce((a,s)=>a+(+s.dur||0),0)||1;
    let t=0;
    narrSegs=narrSegs.map(sg=>{
      const dur=Math.max(0.8, (+sg.dur||0)/oldTotal*total);
      const out=Object.assign({}, sg, {start:+t.toFixed(2), dur:+dur.toFixed(2)});
      t+=dur; return out;
    });
    renderSegTable();
    narrAudio=last.audio;
    if(currentProject) await saveProject({segments:narrSegs, audio:narrAudio});
    const okMsg='已按时间戳对齐：配音总长 '+total.toFixed(1)+'s，'+narrSegs.length+' 段时长等比更新、开始时间顺延；配音已设为本项目录音。';
    if(st){ st.textContent=okMsg; st.className='hint ok'; }
    const ast=$('#audioStatus'); if(ast) ast.textContent=okMsg;
    return true;
  }catch(e){
    const errMsg='对齐失败：'+e.message;
    if(st){ st.textContent=errMsg; st.className='hint err'; }
    const ast=$('#audioStatus'); if(ast) ast.textContent=errMsg;
    return false;
  }
  finally{ freeBtn(btn); }
}
function wireFishDub(){
  const sv=$('#saveFishVoiceBtn'); if(sv) sv.onclick=saveFishVoice;
  const vid=$('#fishVoiceId');
  if(vid) vid.addEventListener('change',()=>{ if(currentProject) saveProjectSoon({fishVoiceId:vid.value.trim()||DEFAULT_FISH_VOICE}); });
  const ks=$('#fishKeySettingsBtn'); if(ks) ks.onclick=()=>openPlannerSettings();
  const d=$('#fishDraftBtn'); if(d) d.onclick=()=>runFishDub('draft');
  const p=$('#fishPublishBtn'); if(p) p.onclick=()=>runFishDub('publish');
  const a=$('#fishAlignBtn'); if(a) a.onclick=alignSegsToTimestamps;
  applyFishVoiceToPanel();
  loadFishConfig();
}

document.querySelectorAll('.panel-head').forEach(h=>{
  const chev=document.createElement('span'); chev.className='chev'; chev.textContent='▾';
  h.prepend(chev);
  h.addEventListener('click',e=>{
    if(e.target.closest('a,button,input,select,textarea')) return;
    h.parentElement.classList.toggle('collapsed');
  });
});
applyTheme(THEMES[0]); renderThemes(); renderStyles(); setTimeout(fitPreview,0); setTimeout(fitPreview,300); renderChords(); renderShots(); renderQA(); updateCard(); updateCmd(); setMode('showcase');

/* ---- 项目：一个项目 = 一个文件夹，静帧/分段/成片/录音分格子存 ---- */
let currentProject=null, projects=[];
let saveTimer=null;
function saveProject(patch){
  if(!currentProject) return Promise.resolve();
  Object.assign(currentProject, patch||{});
  // 注意：这个 body 是手拼的，project.json 每加一个字段，这里和 collectProjectState 都要同步加，
  // 否则改了值也存不进去。时长（segLen/segCount）是全局的，不存在项目里。
  return fetch('/api/projects/'+currentProject.id,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:currentProject.name, theme:currentProject.theme, font:currentProject.font,
      aspect:currentProject.aspect,
      fps:currentProject.fps, mode:currentProject.mode,
      showcaseSource:currentProject.showcaseSource||'text',
      showcaseStyleOverrides:cleanShowcaseStyleOverrides(currentProject.showcaseStyleOverrides),
      showcaseSegLen:cleanShowcaseSegLen(currentProject.showcaseSegLen),
      showcaseMaxRounds:cleanShowcaseMaxRounds(currentProject.showcaseMaxRounds),
      script:currentProject.script||'',
      card:currentProject.card,
      segments:currentProject.segments, audio:currentProject.audio, scenes:currentProject.scenes||currentScenes, music:cleanMusic(currentProject.music||state.music), filmParts:currentProject.filmParts||state.filmParts,
      fishVoiceId:currentProject.fishVoiceId||DEFAULT_FISH_VOICE, dubSource:(currentProject.dubSource==='local')?'local':'fish'})}).catch(()=>{});
}
function saveProjectSoon(patch){ if(currentProject) Object.assign(currentProject, patch||{}); clearTimeout(saveTimer); saveTimer=setTimeout(()=>saveProject(), 800); }
function syncProjectCard(){
  if(!currentProject) return;
  const found=projects.find(x=>x.id===currentProject.id);
  if(found) Object.assign(found,currentProject);
}
function collectProjectState(){
  return {theme:state.theme, aspect:state.aspect, fps:state.fps, mode:state.mode,
    showcaseSource:state.showcaseSource, showcaseStyleOverrides:{...state.showcaseStyleOverrides}, showcaseSegLen:state.showcaseSegLen, showcaseMaxRounds:state.showcaseMaxRounds, script:$('#narration').value,
    card:{line:$('#cardLine').value, keyword:$('#cardKeyword').value, layout:$('#cardLayout').value, index:$('#cardIndex').value},
    segments:collectSegs(), audio:narrAudio, scenes:currentScenes, music:{...state.music}, filmParts:{...state.filmParts},
    fishVoiceId:fishVoiceValue(), dubSource:dubSourceValue()};
}
async function loadProjects(){
  const home=$('#projectHome');
  try{
    const r=await fetch('/api/projects'); const j=await r.json();
    projects=j.projects||[];
  }catch(e){ projects=[]; }
  renderProjectList();
  // 打开 Studio 默认进主页，不自动打开上一个项目；用户手动点项目卡片/最近项目才进入项目。
  // 但地址栏如果已经是 #/project/<id>（刷新、分享链接），路由优先，直接回到那个项目。
  localStorage.removeItem('avt-project');
  applyRoute();
}
function projectModeLabel(p){ return p.mode==='narration'?'口播片':'展示片'; }
function projectSegCount(p){
  if(p.mode==='narration'){
    const segs=Array.isArray(p.segments)?p.segments:[];
    if(segs.length) return segs.length;
    try{ return parseNarration(p.script||'').length; }catch(e){ return 0; }
  }
  if(p.showcaseSource!=='template' && p.script){
    try{ return parseShowcaseText(p.script, {}, {segLen:p.showcaseSegLen, maxRounds:p.showcaseMaxRounds}).length; }catch(e){ return 0; }
  }
  return Math.min(11,Math.max(1,+p.segCount||state.segCount||11));
}
function renderProjectList(){
  const list=$('#projectList'); if(!list) return;
  const empty=$('#emptyState'); if(empty) empty.hidden=projects.length>0;
  if(!projects.length){ list.innerHTML=''; return; }
  list.innerHTML=projects.map(x=>{
    const dur=projectDurationInfo(x).replace(/^(展示片|口播片|固定模板)/,'').replace(/ · \d+ 段文本$/,'');
    const n=projectSegCount(x);
    return `<article class="project-card" data-id="${escHtml(x.id)}" role="button" tabindex="0" title="打开这个项目">
    <b class="pc-title">${escHtml(x.name)}</b>
    <span class="pc-meta">${projectModeLabel(x)} · ${escHtml(dur)} · ${n} 段</span>
    <span class="pc-meta">创建于 ${escHtml(x.created)}</span>
    <span class="pc-meta">静帧 ${x.counts?.stills||0} · 分段 ${x.counts?.segments||0} · 成片 ${x.counts?.film||0}</span>
    <button class="primary pc-open" type="button">打开 →</button></article>`;
  }).join('');
  // 卡片点击用事件委托（只绑一次，渲染后不丢）：点标题、正文、“打开 →”都能打开
  if(!list.dataset.delegated){
    list.dataset.delegated='1';
    list.addEventListener('click',ev=>{
      const card=ev.target.closest('.project-card');
      if(card&&card.dataset.id) goProject(card.dataset.id);
    });
    list.addEventListener('keydown',ev=>{
      if(ev.key!=='Enter'&&ev.key!==' ') return;
      const card=ev.target.closest('.project-card');
      if(card&&card.dataset.id){ ev.preventDefault(); goProject(card.dataset.id); }
    });
  }
  renderRecentMenu();
}
/* ---- 最近项目：顶栏全局入口，下拉列最近 5 个，点一下走现有 openProject ----
   排序按 updated（服务端给的 project.json 修改时间）倒序，取 5 个；
   没有 updated 的老数据回落到 created。模式切换不动，这里只负责打开。 */
function recentProjects(){
  return [...projects]
    .sort((a,b)=>String(b.updated||b.created||'').localeCompare(String(a.updated||a.created||'')))
    .slice(0,5);
}
function renderRecentMenu(){
  const list=$('#recentList'); if(!list) return;
  const items=recentProjects();
  if(!items.length){
    list.innerHTML='<div class="recent-empty">暂无项目，先新建一个<div><button id="recentEmptyCreateBtn" type="button">＋ 新建项目</button></div></div>';
    const b=$('#recentEmptyCreateBtn');
    if(b) b.onclick=()=>{ closeRecentMenu(); focusNewProject(); };
    return;
  }
  list.innerHTML=items.map(x=>{
    const when=x.updated||x.created||'';
    const whenLabel=x.updated?('更新于 '+when):('创建于 '+when);
    const isCurrent=currentProject&&currentProject.id===x.id;
    return '<button class="recent-item'+(isCurrent?' current':'')+'" type="button" role="menuitem" data-id="'+escHtml(x.id)+'">'
      +'<span class="recent-item-name">'+escHtml(x.name)+'</span>'
      +(isCurrent?'<span class="recent-item-now">当前项目</span>':'')
      +'<span class="recent-item-meta">'+projectModeLabel(x)+' · '+escHtml(whenLabel)+'</span></button>';
  }).join('');
  list.querySelectorAll('.recent-item').forEach(btn=>btn.onclick=()=>{
    closeRecentMenu();
    goProject(btn.dataset.id);
  });
}
function isRecentMenuOpen(){
  const m=$('#recentMenu'); return m&&!m.hidden;
}
function openRecentMenu(){
  renderRecentMenu();
  const m=$('#recentMenu'), b=$('#recentProjectsBtn');
  if(m) m.hidden=false;
  if(b) b.setAttribute('aria-expanded','true');
  // 点开时顺手从服务端刷一次，不依赖进页面那次缓存；列表没变就不重绘，免得打断点击
  const sig=()=>recentProjects().map(x=>x.id+'|'+(x.updated||x.created||'')).join(',');
  const before=sig();
  fetch('/api/projects').then(r=>r.json()).then(j=>{
    projects=j.projects||[];
    if(isRecentMenuOpen() && sig()!==before) renderRecentMenu();
  }).catch(()=>{});
}
function closeRecentMenu(){
  const m=$('#recentMenu'), b=$('#recentProjectsBtn');
  if(m) m.hidden=true;
  if(b) b.setAttribute('aria-expanded','false');
}
function toggleRecentMenu(){
  if(isRecentMenuOpen()) closeRecentMenu(); else openRecentMenu();
}
/* ---- 上手引导：主界面顶部步骤条 + 主页三步卡直达 ---- */
function updateScriptHeroCount(){
  const el=$('#scriptHeroCount'); if(!el) return;
  const v=($('#narration').value||'').replace(/\s/g,'');
  el.textContent=v.length+' 字';
}
function updateStepBar(){
  const bar=$('#stepBar'); if(!bar) return;
  const hasProject=!!currentProject;
  const hasScript=(($('#narration').value||'').trim().length>0);
  const current=!hasProject?1:(!hasScript?2:3);
  bar.querySelectorAll('.step').forEach((el,i)=>{
    const n=i+1;
    el.classList.toggle('done', n<current);
    el.classList.toggle('current', n===current);
  });
  const t=$('#stepBarText');
  if(t) t.textContent=current===1?'当前：第 1 步，先建个项目':current===2?'当前：第 2 步，把脚本粘进来':'当前：第 3 步，点“一键生成”出片';
}
async function focusNewProject(){
  await goHome();
  const row=$('#projectCreateRow');
  const i=$('#newProjectName');
  if(row){ row.scrollIntoView({behavior:'smooth',block:'center'}); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }
  if(i){ i.focus(); i.select(); }
}
async function createSampleProject(){
  const btn=$('#sampleProjectBtn'); busyBtn(btn,'创建中…');
  try{
    const existing=projects.find(x=>x.name==='示例-RAG讲解');
    if(existing){ await goProject(existing.id); }
    else { await createProject('示例-RAG讲解'); }
    // 示例用展示片模式：脚本就是内置的两段 RAG 文字，打开直接点“一键生成展示片”
    await saveProject({mode:'showcase'});
    setMode('showcase', true);
  }catch(e){
    const pp=$('#projectPath'); if(pp) pp.textContent='示例项目没建起来：'+e.message+'（先确认本地服务连上了）';
  }finally{ freeBtn(btn); }
}
function showHome(){
  syncProjectCard();
  currentProject=null;
  lastGenerated=null; dirtyScenes=new Set(); paramsChanged=false;
  updateRerenderPanel();
  renderProjectList();
  document.body.classList.add('no-project');
  const home=$('#projectHome'); if(home) home.hidden=false;
  const pp=$('#projectPath'); if(pp) pp.textContent='';
  const nt=$('#projectNameText'); if(nt) nt.textContent='项目';
  updateStepBar();
}
async function openProject(id){
  // 路由内部调用：成功返回 true；id 不存在返回 false（由 applyRoute 决定回主页并提示）。
  syncProjectCard();
  try{
    const r=await fetch('/api/projects/'+id); if(!r.ok) throw new Error('HTTP '+r.status);
    currentProject=await r.json();
  }catch(e){ currentProject=null; return false; }
  document.body.classList.remove('no-project');
  const home=$('#projectHome'); if(home) home.hidden=true;
  const pp=$('#projectPath'); if(pp) pp.textContent='创建于 '+currentProject.created;
  const nt=$('#projectNameText'); if(nt) nt.textContent=currentProject.name;
  // 把项目的设置铺回界面
  state.theme=currentProject.theme||'coral-noir';
  state.font=currentProject.font||'default';
  const fs=$('#fontSelect'); if(fs) fs.value=state.font;
  applyTheme(THEMES.find(t=>t.id===state.theme)||THEMES[0]); renderThemes();
  state.aspect=currentProject.aspect||'16:9';
  const asp=$('#aspect'); if(asp) asp.value=state.aspect;
  $('#stage').classList.toggle('vertical', state.aspect==='9:16');
  state.fps=currentProject.fps||30;
  const fpsEl=$('#fps'); if(fpsEl) fpsEl.value=String(state.fps);
  // 时长是全局的，不从项目里读：只有全局还没存过时，才把这个项目的旧值搬过去当初始值
  if(!localStorage.getItem('avt-film') && (currentProject.segLen || currentProject.segCount)){
    state.segLen=Math.min(6,Math.max(2,+currentProject.segLen||3));
    state.segCount=Math.min(11,Math.max(1,+currentProject.segCount||11));
    saveFilm();
  }
  const sl=$('#segLen'); if(sl) sl.value=String(state.segLen);
  const sc=$('#segCount'); if(sc) sc.value=String(state.segCount);
  const card=currentProject.card||{};
  if($('#cardLine')) $('#cardLine').value=card.line||'想做';
  if($('#cardKeyword')) $('#cardKeyword').value=card.keyword||'产品发布会';
  if($('#cardLayout')) $('#cardLayout').value=card.layout||'A';
  if($('#cardIndex')) $('#cardIndex').value=card.index||'03';
  narrAudio=currentProject.audio||null;
  const st=$('#audioStatus'); if(st) st.textContent=narrAudio?('已上传录音：'+narrAudio):'';
  narrSegs=(currentProject.segments||[]).map(sg=>({...sg}));
  renderSegTable();
  currentScenes=Array.isArray(currentProject.scenes)?currentProject.scenes:[];
  renderSceneCards();
  const scSt=$('#scenesStatus'); if(scSt) scSt.textContent=currentScenes.length?('已载入这期的分镜表（scenes.json），共 '+currentScenes.length+' 场，下面可以逐场微调。'):'还没排分镜。点“让大模型排分镜”，它会按你的文本/口播定好每一场画什么，存到项目文件夹的分镜表（scenes.json）里。';
  state.music=cleanMusic(currentProject.music);
  currentProject.music={...state.music};
  syncMusicControls();
  state.showcaseSource=currentProject.showcaseSource==='template'?'template':'text';
  state.showcaseStyleOverrides=cleanShowcaseStyleOverrides(currentProject.showcaseStyleOverrides);
  state.filmParts={opening:false,card:false,review:false,flash:false,ending:false,impact:false,...(currentProject.filmParts||{})};
  document.querySelectorAll('#filmParts [data-part]').forEach(cb=>cb.checked=!!state.filmParts[cb.dataset.part]);
  state.showcaseSegLen=cleanShowcaseSegLen(currentProject.showcaseSegLen);
  state.showcaseMaxRounds=cleanShowcaseMaxRounds(currentProject.showcaseMaxRounds);
  const tsl=$('#textSegLen'); if(tsl) tsl.value=String(state.showcaseSegLen);
  const tmr=$('#textMaxRounds'); if(tmr) tmr.value=String(state.showcaseMaxRounds);
  const savedScript=currentProject.script || narrSegs.map(sg=>sg.text||'').filter(Boolean).join('\n\n') || DEFAULT_SCRIPT;
  $('#narration').value=savedScript;
  // 音色按项目：打开项目就把这个项目的音色铺到配音面板，没存过就用默认 18 技术教程男声
  currentProject.fishVoiceId=(currentProject.fishVoiceId||'').trim()||DEFAULT_FISH_VOICE;
  applyFishVoiceToPanel();
  loadFishConfig();
  // 配音来源按项目恢复：本地来源就把上次上传的录音和说话段时间戳找回来
  currentProject.dubSource=(currentProject.dubSource==='local')?'local':'fish';
  applyDubSource();
  restoreLocalDub();
  currentProject.script=savedScript;
  currentProject.showcaseSource=state.showcaseSource;
  currentProject.showcaseStyleOverrides={...state.showcaseStyleOverrides};
  currentProject.showcaseSegLen=state.showcaseSegLen;
  currentProject.showcaseMaxRounds=state.showcaseMaxRounds;
  setMode(currentProject.mode||'showcase');
  updateScriptHeroCount();
  loadStyle(); updateCard(); updateCmd(); fitPreview();
  lastGenerated=null; dirtyScenes=new Set(); paramsChanged=false;
  loadLastGenerated(); updateRerenderPanel();
  loadAssets(); updateStepBar();
  return true;
}
async function createProject(name){
  const r=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name||''})});
  const j=await r.json();
  if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
  projects.unshift(j); renderProjectList();
  await goProject(j.id);
  return j;
}
/* ---- Hash 路由：#/home 主页，#/project/<id> 项目页，#/project/<id>/<面板> 项目内面板 ----
   路由是唯一入口：顶栏主页、项目卡片、最近项目、分步按钮都只改地址栏 hash，
   视图切换由 applyRoute() 在 hashchange（前进/后退）或程序导航时统一做。
   无 hash 或 #/home 进主页；有 #/project/<id> 才进项目；id 无效回主页并提示。
   后端不动：项目数据仍走 /api/projects，路由只决定打开哪个项目、滚到哪个面板。
   刷新后仍在同一项目页：因为首屏 loadProjects() 跑完就按当前 hash 走 applyRoute()。 */
const ROUTE_PANELS={
  script:()=>{ const el=$('#scriptHero'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },
  scenes:()=>{ const el=$('#scenesEditor'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },
  segments:()=>{ const el=state.mode==='narration'?document.querySelector('.seg-table-wrap'):document.querySelector('#showcaseTextControls'); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); },
  design:()=>{ showSideTab('design'); const el=document.querySelector('.side-col'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },
  music:()=>{ showSideTab('music'); const el=document.querySelector('.side-col'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },
  render:()=>{ showSideTab('render'); const el=document.querySelector('.side-col'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },
  qa:()=>{ showSideTab('qa'); const el=document.querySelector('.side-col'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },
};
function parseHash(){
  const raw=(location.hash||'').replace(/^#\/?/,'');
  if(!raw||raw==='home') return {view:'home'};
  const m=raw.match(/^project\/([^\/]+)(?:\/([^\/]+))?$/);
  if(!m) return {view:'home',bad:true};
  let id=m[1]; try{ id=decodeURIComponent(id); }catch(e){}
  return {view:'project',id,panel:m[2]||''};
}
function routeHashFor(id,panel){
  return '#/project/'+encodeURIComponent(id)+(panel?'/'+panel:'');
}
let routeToastTimer=null;
function showRouteToast(msg){
  const t=$('#routeToast'); if(!t) return;
  t.textContent=msg; t.hidden=false;
  clearTimeout(routeToastTimer);
  routeToastTimer=setTimeout(()=>{ t.hidden=true; },5000);
}
async function flushPendingSave(){
  if(!currentProject) return;
  clearTimeout(saveTimer);
  try{ await saveProject(); }catch(e){}
}
function applyPanel(panel){
  if(!panel) return;
  const fn=ROUTE_PANELS[panel];
  if(fn) setTimeout(fn,80); // 等项目界面铺完再滚动/切签页
}
let routeSeq=0;
async function applyRoute(){
  const mySeq=++routeSeq;
  const r=parseHash();
  const ghb=$('#globalHomeBtn'); if(ghb) ghb.classList.toggle('active',r.view==='home');
  if(r.view==='home'){
    if(currentProject) await flushPendingSave();
    if(mySeq!==routeSeq) return;
    showHome();
    if(r.bad){
      history.replaceState(null,'','#/home');
      showRouteToast('这个链接打不开，已回到主页。');
    }
    return;
  }
  if(currentProject&&currentProject.id===r.id){ applyPanel(r.panel); return; }
  if(currentProject) await flushPendingSave();
  if(mySeq!==routeSeq) return;
  const ok=await openProject(r.id);
  if(mySeq!==routeSeq) return; // 已被更新的路由取代，别碰界面
  if(!ok){
    history.replaceState(null,'','#/home');
    showHome();
    showRouteToast('项目不存在或已被删除，已回到主页。');
    return;
  }
  applyPanel(r.panel);
}
function navigateTo(hash){
  // pushState 只改地址栏、不触发 hashchange（前进/后退才触发），视图由 applyRoute() 直接切；
  // 这样程序导航不会和 hashchange 处理重复跑，刷新和前进/后退仍走同一条 applyRoute。
  if(location.hash===hash) return applyRoute();
  history.pushState(null,'',hash);
  return applyRoute();
}
function goHome(){ return navigateTo('#/home'); }
function goProject(id,panel){ return navigateTo(routeHashFor(id,panel)); }
window.addEventListener('hashchange',()=>{ applyRoute(); });
async function loadAssets(){
  const sum=$('#assetsSummary');
  if(!currentProject){ if(sum) sum.textContent=''; return; }
  try{
    const r=await fetch('/api/projects/'+currentProject.id+'/assets'); const a=await r.json();
    renderAssets(a);
    renderFinalFilm(a);
    if(sum) sum.textContent=`静帧 ${a.stills.length} · 视频 ${(a.segments.length)+(a.film.length)} · 音频 ${(a.audio||[]).length} · 其他 ${(a.other||[]).length}`;
  }catch(e){}
}
function fmtDur(s){
  if(s==null||isNaN(s)) return '';
  s=Math.round(s); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
function fmtMB(b){ return (b/1048576).toFixed(1)+' MB'; }
/* 成片卡片：项目页最上面，取 film 里最新生成的那一个，带播放器、时长、生成时间、下载/打开 */
function renderFinalFilm(a){
  const body=$('#finalFilmBody'), meta=$('#finalFilmMeta'), acts=$('#finalFilmActions');
  if(!body) return;
  const films=(a.film||[]).slice().sort((x,y)=>String(y.mtime).localeCompare(String(x.mtime)));
  const f=films[0];
  if(!f){
    meta.textContent='';
    body.innerHTML='<p class="assets-empty">还没有成片，点下面「一键生成」或右侧渲染面板里的「渲整片」，渲完的整片直接出现在这里。</p>';
    if(acts) acts.hidden=true;
    return;
  }
  const dur=fmtDur(f.duration);
  meta.textContent=(dur?dur+' · ':'')+fmtMB(f.size)+' · 生成于 '+f.mtime;
  body.innerHTML=`<video controls preload="metadata" src="${f.path}"></video><p class="final-film-name">${f.name}</p>`;
  const dl=$('#finalFilmDownload'), op=$('#finalFilmOpen');
  if(dl){ dl.href=f.path; dl.setAttribute('download', f.name); }
  if(op) op.href=f.path;
  if(acts) acts.hidden=false;
}
function renderAssets(a){
  const grid=$('#assetsGrid');
  if(!grid) return;
  const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const items=[];
  (a.stills||[]).forEach(f=>items.push({kind:'image',label:'图片',f}));
  (a.segments||[]).forEach(f=>items.push({kind:'video',label:'分段',f}));
  (a.film||[]).forEach(f=>items.push({kind:'video',label:'成片',f}));
  (a.audio||[]).forEach(f=>items.push({kind:'audio',label:'音频',f}));
  (a.other||[]).forEach(f=>items.push({kind:'other',label:'其他',f}));
  const shown=items.filter(it=>state.assetFilter==='all'||it.kind===state.assetFilter);
  if(!shown.length){
    const empty={all:'还没有资产，渲出来的静帧、成片、配音都会出现在这里。',video:'还没有视频，点“渲整片”或“一键生成口播片”。',image:'还没有静帧，点“先出 5 张静帧看看效果”。',audio:'还没有音频，配音生成或上传录音后出现在这里。',other:'没有其他文件。'}[state.assetFilter];
    grid.innerHTML=`<p class="assets-empty">${empty}</p>`;
    return;
  }
  grid.innerHTML=shown.map(it=>{
    const f=it.f, dur=fmtDur(f.duration);
    const meta=[it.label, dur, fmtMB(f.size), f.mtime].filter(Boolean).join(' · ');
    let media='';
    if(it.kind==='image') media=`<a href="${f.path}" target="_blank" rel="noopener"><img src="${f.path}" alt="${esc(f.name)}"></a>`;
    else if(it.kind==='video') media=`<video controls preload="metadata" src="${f.path}"></video>`;
    else if(it.kind==='audio') media=`<audio controls preload="metadata" src="${f.path}"></audio>`;
    else media=`<a class="asset-file" href="${f.path}" target="_blank" rel="noopener">📄 ${esc(f.name)}</a>`;
    return `<div class="asset"><span class="asset-kind">${it.label}</span>${media}<span>${esc(f.name)} · ${meta}</span></div>`;
  }).join('');
}
function showSideTab(name){
  document.querySelectorAll('.side-tabs .tab, .side-more .tab').forEach(x=>x.classList.toggle('active', x.dataset.sideTab===name));
  document.querySelectorAll('.side-pane').forEach(p=>{ p.hidden=p.dataset.pane!==name; });
  // 质检还在“更多”折叠里：切过去时把折叠打开，否则看不到当前是哪个签页
  const more=document.querySelector('.side-more');
  if(more && name==='qa') more.open=true;
}
/* 模型设置是全局的：顶栏右侧「⚙ 模型设置」、底部状态栏「模型设置 →」、
   分镜报错框里的「去设置里检查」都打开同一个全局弹窗，不跟项目走，
   在项目主页也能直接打开，不用先打开某个项目。 */
function openPlannerSettings(){
  const m=$('#modelSettingsModal'); if(!m) return;
  m.hidden=false; loadPlannerConfig();
  const first=m.querySelector('input[name="plannerProvider"]:checked')||m.querySelector('button');
  if(first) first.focus();
}
function closePlannerSettings(){
  const m=$('#modelSettingsModal'); if(m) m.hidden=true;
}
window.openPlannerSettings=openPlannerSettings;
function wireProjects(){
  document.querySelectorAll('.side-tabs .tab, .side-more .tab').forEach(t=>t.onclick=()=>{
    // 在项目里切签页也走路由：地址栏变成 #/project/<id>/render 这类子路径，刷新/前进/后退都回到这个签页
    if(currentProject) goProject(currentProject.id, t.dataset.sideTab);
    else showSideTab(t.dataset.sideTab);
  });
  const spl=$('#statusPlannerLink'); if(spl) spl.onclick=e=>{ e.preventDefault(); openPlannerSettings(); };
  const gms=$('#globalModelSettingsBtn'); if(gms) gms.onclick=()=>openPlannerSettings();
  const rpb=$('#recentProjectsBtn'); if(rpb) rpb.onclick=()=>toggleRecentMenu();
  document.addEventListener('click',e=>{ if(isRecentMenuOpen() && !e.target.closest('#recentWrap')) closeRecentMenu(); });
  const cms=$('#closeModelSettingsBtn'); if(cms) cms.onclick=()=>closePlannerSettings();
  const msm=$('#modelSettingsModal'); if(msm) msm.addEventListener('click',e=>{ if(e.target===msm) closePlannerSettings(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'){ closePlannerSettings(); closeRecentMenu(); } });
  document.querySelectorAll('#tlToggle .tl-btn').forEach(b=>b.onclick=()=>{
    state.tlSpan=b.dataset.tl;
    document.querySelectorAll('#tlToggle .tl-btn').forEach(x=>x.classList.toggle('active', x===b));
    renderTimeline();
  });
  const fs=$('#fontSelect');
  if(fs) fs.onchange=()=>{ state.font=fs.value; loadStyle(); updateCard(); updateCmd(); markParamsChanged(); saveProjectSoon({font:state.font}); };
  document.querySelectorAll('#assetsPanel .filter-btn').forEach(t=>t.onclick=()=>{
    state.assetFilter=t.dataset.filter;
    document.querySelectorAll('#assetsPanel .filter-btn').forEach(x=>x.classList.toggle('active', x===t));
    loadAssets();
  });
  const fgr=$('#finalFilmGoRender'); if(fgr) fgr.onclick=()=>{
    if(currentProject) goProject(currentProject.id,'render');
    else showSideTab('render');
  };
  const hb=$('#projectHomeBtn'); if(hb) hb.onclick=()=>goHome();
  const ghb=$('#globalHomeBtn'); if(ghb) ghb.onclick=()=>goHome();
  const mk=async()=>{
    const input=$('#newProjectName');
    const name=input?input.value.trim():'';
    const btn=$('#createProjectBtn');
    busyBtn(btn,'创建中…');
    try{ await createProject(name); if(input) input.value=''; }
    catch(e){ const st=$('#projectPath'); if(st) st.textContent='新建失败：'+e.message; }
    finally{ freeBtn(btn); }
  };
  const cb=$('#createProjectBtn'); if(cb) cb.onclick=mk;
  const ni=$('#newProjectName'); if(ni) ni.addEventListener('keydown',ev=>{ if(ev.key==='Enter'){ ev.preventDefault(); mk(); } });
  const nb=$('#newProjectBtn'); if(nb) nb.onclick=focusNewProject;
  const eb=$('#emptyCreateBtn'); if(eb) eb.onclick=focusNewProject;
  const db=$('#demoTryBtn'); if(db) db.onclick=focusNewProject;
  const sb=$('#sampleProjectBtn'); if(sb) sb.onclick=createSampleProject;
  const fsb=$('#fillSampleScriptBtn'); if(fsb) fsb.onclick=()=>{
    const ta=$('#narration'); if(!ta) return;
    ta.value=DEFAULT_SCRIPT; ta.dispatchEvent(new Event('input',{bubbles:true}));
    saveProjectSoon({script:ta.value}); updateStepBar(); updateScriptHeroCount();
    ta.focus();
  };
  const hg=$('#heroGenerateBtn'); if(hg) hg.onclick=()=>{
    const btn=state.mode==='narration'?$('#renderNarrBtn'):$('#renderTextFilmBtn');
    if(btn){ btn.scrollIntoView({behavior:'smooth',block:'center'}); btn.click(); }
  };
  const ta0=$('#narration'); if(ta0) ta0.addEventListener('input', updateScriptHeroCount);

}

/* ---- 设置：分镜模型三选一（Gemini API Key / Google ADC / OpenAI 兼容） ---- */
function plannerProvider(){
  const r=document.querySelector('input[name="plannerProvider"]:checked');
  return r?r.value:'gemini-key';
}
function syncPlannerFields(){
  const p=plannerProvider();
  const g=$('#geminiKeyFields'), o=$('#openaiFields'), a=$('#adcHint');
  if(g) g.hidden=p!=='gemini-key'&&p!=='adc';
  if(o) o.hidden=p!=='openai';
  if(a) a.hidden=p!=='adc';
}
async function loadPlannerConfig(){
  const st=$('#plannerConfigStatus'); if(!st) return;
  // 先给一句加载中：没拿到配置前弹窗是 HTML 默认态（Gemini 栏可见、
  // 没选中项），不写这句用户会以为“又切回默认了”。
  st.textContent='正在加载已保存的配置…'; st.className='';
  try{
    const r=await fetch('/api/planner-config'); const j=await r.json();
    const p=normalizePlannerProvider(j.provider);
    const radio=document.querySelector(`input[name="plannerProvider"][value="${p}"]`);
    if(radio) radio.checked=true;
    if($('#geminiModel')) $('#geminiModel').value=j.gemini_model||'gemini-4-hydrogen';
    if($('#openaiModel')) $('#openaiModel').value=j.openai_model||'';
    if($('#openaiBaseUrl')) $('#openaiBaseUrl').value=j.openai_base_url||'https://api.openai.com/v1';
    if($('#geminiKeyState')) $('#geminiKeyState').textContent=j.gemini_api_key_set?'已保存过 Key（留空表示不改）。':'还没保存 Key。';
    if($('#openaiKeyState')) $('#openaiKeyState').textContent=j.openai_api_key_set?'已保存过 Key（留空表示不改）。':'还没保存 Key（本地模型可留空）。';
    // Fish Key 也是全局的，和 Gemini Key 在同一个弹窗里配
    try{
      const fr=await fetch('/api/fish-config'); const fj=await fr.json();
      if($('#fishApiKeyState')) $('#fishApiKeyState').textContent=fj.has_key?'已保存过 Fish Key（留空表示不改）。':(fj.source==='helper'?'还没保存 Fish Key，但本机已登记 Fish 连接，不用填也能配音。':'还没保存 Fish Key。');
    }catch(e){ if($('#fishApiKeyState')) $('#fishApiKeyState').textContent='Fish Key 状态加载失败。'; }
    syncPlannerFields();
    st.textContent=j.configured?('当前：'+(p==='openai'?'OpenAI 兼容接口':p==='adc'?'Google ADC':'Gemini API Key')+' · 模型 '+(p==='openai'?j.openai_model:j.gemini_model)+' · 已接通配置。'):('未接通：'+(j.error||'还没配置分镜模型。'));
    st.className=j.configured?'ok':'err';
  }catch(e){ st.textContent='配置加载失败：本地服务没连上？先在终端跑 '+START_CMD+' 再刷新。'; st.className='err'; }
}
async function savePlannerConfig(){
  const st=$('#plannerConfigStatus');
  const p=plannerProvider();
  const body={provider:p,
    gemini_model:$('#geminiModel')?$('#geminiModel').value.trim():'',
    gemini_api_key:$('#geminiApiKey')?$('#geminiApiKey').value.trim():'',
    openai_model:$('#openaiModel')?$('#openaiModel').value.trim():'',
    openai_base_url:$('#openaiBaseUrl')?$('#openaiBaseUrl').value.trim():'',
    openai_api_key:$('#openaiApiKey')?$('#openaiApiKey').value.trim():''};
  if(p==='openai'&&!body.openai_model){ if(st){st.textContent='OpenAI 兼容接口要填模型名。';st.className='err';} return; }
  const btn=$('#savePlannerBtn');
  busyBtn(btn,'保存中…');
  if(st){ st.textContent='保存中…'; st.className=''; }
  try{
    const r=await fetch('/api/planner-config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json();
    if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
    // Fish Key 和分镜 Key 用同一个「保存设置」按钮一起保存（留空表示不改已保存的 Key）
    const fr=await fetch('/api/fish-config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fish_api_key:$('#fishApiKey')?$('#fishApiKey').value.trim():''})});
    const fj=await fr.json();
    if(!fr.ok) throw new Error(fj.error||('HTTP '+fr.status));
    if($('#geminiApiKey')) $('#geminiApiKey').value='';
    if($('#openaiApiKey')) $('#openaiApiKey').value='';
    if($('#fishApiKey')) $('#fishApiKey').value='';
    await loadPlannerConfig();
    loadFishConfig();
    if(st){ st.textContent='已保存，立即生效。'+(j.configured?'':'（还差一步：'+(j.error||'按上面提示补齐')+'）'); st.className=j.configured?'ok':'err'; }
  }catch(e){ if(st){ st.textContent='保存失败：'+e.message; st.className='err'; } }
  finally{ freeBtn(btn); }
}
async function testPlannerConfig(){
  const st=$('#plannerConfigStatus');
  const btn=$('#testPlannerBtn');
  if(btn){ btn.disabled=true; btn.textContent='测试分镜模型连接中…'; }
  if(st){ st.textContent='正在调一次分镜模型验证…（很小的一次调用，30 秒内没回应就停）'; st.className=''; }
  try{
    const r=await fetch('/api/planner-test',{method:'POST',signal:AbortSignal.timeout(35000)});
    const j=await r.json();
    if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
    if(st){ st.textContent='分镜模型接通成功：'+(j.provider==='gemini'?'Gemini':'OpenAI 兼容接口')+' · '+j.model+' · 测试返回 '+j.total_scenes+' 场，其中模型规划 '+j.model_scenes+' 场。'; st.className='ok'; }
  }catch(e){
    if(st){ st.textContent='分镜模型接通失败：'+(e.name==='TimeoutError'||e.name==='AbortError'?'分镜模型测试 30 秒没回应：网络慢或模型忙，稍后再试一次。':e.message); st.className='err'; }
  }finally{
    if(btn){ btn.disabled=false; btn.textContent='测试分镜模型连接'; }
  }
}
async function testFishConfig(){
  const st=$('#fishTestStatus');
  const btn=$('#testFishBtn');
  if(btn){ btn.disabled=true; btn.textContent='测试 Fish 配音连接中…'; }
  if(st){ st.textContent='正在做一次很短的 Fish 试配音验证…（4 个字，免费额度，120 秒内没回应就停）'; st.className=''; }
  try{
    const r=await fetch('/api/fish-test',{method:'POST',signal:AbortSignal.timeout(125000)});
    const j=await r.json();
    if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
    const via=j.source==='helper'?'本地已登记的 Fish 连接':'Fish Key 直连';
    const dur=(typeof j.duration==='number'&&j.duration>0)?(' · 试配音 '+j.duration.toFixed(1)+' 秒'):'';
    const segs=(typeof j.segments==='number')?(' · 逐字时间戳 '+j.segments+' 段'):'';
    if(st){ st.textContent='Fish 配音接通成功：'+via+' · 模型 '+j.model+dur+segs+'。'; st.className='ok'; }
  }catch(e){
    if(st){ st.textContent='Fish 配音接通失败：'+(e.name==='TimeoutError'||e.name==='AbortError'?'Fish 配音测试 120 秒没回应：网络慢或 Fish 忙，稍后再试一次。':e.message); st.className='err'; }
  }finally{
    if(btn){ btn.disabled=false; btn.textContent='测试 Fish 配音连接'; }
  }
}
function wireSettings(){
  document.querySelectorAll('input[name="plannerProvider"]').forEach(r=>r.addEventListener('change',syncPlannerFields));
  const s=$('#savePlannerBtn'); if(s) s.onclick=savePlannerConfig;
  const t=$('#testPlannerBtn'); if(t) t.onclick=testPlannerConfig;
  const tf2=$('#testFishBtn'); if(tf2) tf2.onclick=testFishConfig;
  const tg=$('#toggleGeminiKey'); if(tg) tg.onclick=()=>{ const i=$('#geminiApiKey'); if(!i) return; i.type=i.type==='password'?'text':'password'; tg.textContent=i.type==='password'?'显示':'隐藏'; };
  const tf=$('#toggleFishKey'); if(tf) tf.onclick=()=>{ const i=$('#fishApiKey'); if(!i) return; i.type=i.type==='password'?'text':'password'; tf.textContent=i.type==='password'?'显示':'隐藏'; };
  const to=$('#toggleOpenaiKey'); if(to) to.onclick=()=>{ const i=$('#openaiApiKey'); if(!i) return; i.type=i.type==='password'?'text':'password'; to.textContent=i.type==='password'?'显示':'隐藏'; };
  loadPlannerConfig();
}

checkServer(); wireRunButtons(); wireShowcaseText(); wireNarration(); wireFishDub(); wireRerender(); wireScriptGen(); wireOneClick();
wireProjects(); wireScenesEditor(); loadProjects(); wireSettings();


