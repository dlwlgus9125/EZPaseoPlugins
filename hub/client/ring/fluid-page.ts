/**
 * 비서 링의 물결 띠를 그리는 페이지(승인 시안 docs/ux/mockups/fluid-ring 1안).
 * Paseo의 HtmlFrame 안에서만 돈다. 이 페이지는 그리기만 하고, 크기·색·상태 값은 모두 메시지로 받는다.
 * 바깥 자원·저장소·네트워크를 쓰지 않는다. Hermes는 함수의 원문을 남기지 않으므로 글(문자열)로 둔다.
 */

export type Rgb = readonly [red: number, green: number, blue: number];
/** 화면이 페이지로 보내는 유일한 메시지. 색은 0~1이다. */
export interface FluidRingFrame {
  type: "set";
  /** 그림 한 변(px). 링 상자보다 크다(물보라 자리). */
  size: number;
  /** false면 멈춘 그림 하나만 그린다. */
  run: boolean;
  fps: number;
  dark: boolean;
  /** 주황 구간의 수(0~4). */
  marks: number;
  /** e 출렁임, speed 흐름, pack 한쪽에 몰려 도는 물마루, brk 끊김, level 밝기. */
  look: { e: number; speed: number; pack: number; brk: number; level: number };
  colors: { mid: Rgb; hot: Rgb; deep: Rgb; warn: Rgb; warnHot: Rgb };
}
/** ready: 그릴 수 있음. lost: 그래픽 자원을 잠시 잃음(되찾으면 다시 ready). failed: 이 기기에서 그릴 수 없음. */
export type FluidRingReply = "ready" | "lost" | "failed";
export function fluidRingReply(message: unknown): FluidRingReply | null {
  const type = (message as { type?: unknown } | null)?.type;
  return type === "ready" || type === "lost" || type === "failed" ? type : null;
}

// 두 셰이더가 함께 쓰는 부분. 끊긴 자리 셋은 폭이 달라 규칙적인 무늬로 보이지 않는다.
const COMMON = `precision highp float;
const float PI=3.14159265359;
const float TAU=6.28318530718;
uniform float uPh[10];
uniform float uE,uPack,uPackA,uBrk,uPulse;
uniform vec4 uMk;
float ad(float x,float y){return abs(mod(x-y+PI,TAU)-PI);}
float bump(float x,float c,float w){float d=ad(x,c)/w;return exp(-d*d);}
float marks(float th,float w){return uMk.x*bump(th,-0.98,w)+uMk.y*bump(th,-0.60,w)+uMk.z*bump(th,-0.22,w)+uMk.w*bump(th,0.16,w);}
float gap(float th){return max(max(1.-smoothstep(.10,.30,ad(th,.92)),1.-smoothstep(.05,.20,ad(th,2.70))),1.-smoothstep(.13,.36,ad(th,4.75)));}
`;

// 가는 관의 겉면에 점을 고르게 놓고, 관을 비틀고 출렁이게 한다. 점이 겹치는 가장자리와 접힌 자리가 저절로 밝아진다.
// a = (둘레 자리, 관 둘레 자리, 띠 번호, 난수). 띠 0 큰 띠, 1 안쪽 가는 띠, 2 옅은 막, 3 물보라.
// th에 더하는 값은 물마루에 점이 몰리게 하고(게르스트너 물결), 물보라는 출렁임이 셀수록 멀리 난다. 끊긴 끝은 흩어지며 아래로 처진다.
// 셰이더 글에는 설명을 넣지 않는다. 옛 기기는 ASCII 밖의 글자를 거절할 수 있다.
const RIBBON_VERTEX = `${COMMON}attribute vec4 a;
uniform float uPt,uGain,uLine,uLevel;
uniform vec3 uMid,uHot,uWarn,uWarnHot;
varying vec4 vC;
void main(){
 float id=a.z,rnd=a.w,th=a.x*TAU,ph=a.y*TAU;
 float s=id*1.9;
 float env=.30+.70*(.5+.5*sin(th-uPh[0]+s))*(.62+.38*sin(2.*th+uPh[1]-s));
 float pk=bump(th,uPackA,.95)+.50*bump(th,uPackA-1.7,.75);
 float e=uE*mix(env,.20+1.15*pk,uPack);
 th+=e*(.095*cos(5.*th+uPh[4]+s*3.1)+.055*cos(8.*th-uPh[5]+s*.9));
 float dr=.38*sin(2.*th+uPh[2]+s*1.7)+.34*sin(3.*th-uPh[3]+s*2.3)+.27*sin(5.*th+uPh[4]+s*3.1)+.19*sin(8.*th-uPh[5]+s*.9)+.10*sin(13.*th+uPh[6]+s*2.7);
 float tw=e*(1.75*sin(2.*th-uPh[7]+s*2.1)+1.45*sin(5.*th+uPh[8]+s*.7)+.95*sin(9.*th-uPh[9]+s*3.3));
 float R=.775,w=.066,al=1.,thin=.24;
 if(id>.5&&id<1.5){R=.672;w=.020;al=.85;thin=.30;}
 float amp=.112;
 if(id>1.5&&id<2.5){R=.782;w=.080;al=.26+.34*e;thin=.40;amp=.185;}
 float m=marks(th,.135);
 w*=1.+.40*e*sin(3.*th+uPh[7]+s)+.10*m;
 float r=R+amp*e*dr*(1.-.7*min(m,1.))+m*(id>.5&&id<1.5?.012:.050+.012*uPulse);
 float cp=cos(ph),sp=sin(ph),ct=cos(tw),st=sin(tw);
 float off=w*(cp*ct-thin*sp*st);
 float z=cp*st+thin*sp*ct;
 if(id>2.5){
  float drift=uPh[2]*(.25+.5*rnd)+a.y*9.;
  float k=fract(a.y*7.3+rnd*3.1);
  off=.050+(.03+.19*max(uE,.8*m))*k*k+.012*sin(drift*2.+rnd*40.);
  z=0.;al=(.35+2.6*min(1.,e*1.5)+1.6*m)*(1.-k*.75)*(.55+.45*sin(drift*3.+rnd*60.));
 }
 float g=uBrk*gap(th);
 r+=off;
 vec2 pos=r*vec2(sin(th),cos(th));
 float lo=1.-uLine;
 pos+=lo*g*vec2((fract(rnd*17.)-.5)*1.5,(fract(rnd*31.)-.62)*1.6)*.17;
 al*=1.-smoothstep(.93,1.,length(pos));
 al*=mix(1.-smoothstep(.0,.45,g),pow(max(1.-g,0.),1.6),lo)*(1.-.985*smoothstep(.86,1.,g));
 gl_Position=vec4(pos,0.,1.);
 gl_PointSize=uPt*(.78+.55*rnd)*(id>2.5?.95:1.);
 float hot=clamp(.16+.34*z+(rnd>.965?.55:0.),0.,1.);
 float mm=clamp(m*1.5,0.,1.);
 vec3 c=mix(mix(uMid,uHot,hot),mix(uWarn,uWarnHot,hot),mm);
 float b=al*uLevel*(.74+.26*z)*(1.+.55*mm);
 vC=vec4(c,b*uGain*(uLine>.5?1.:(.78+.46*rnd)));
}`;
const RIBBON_FRAGMENT = `precision highp float;
uniform float uLine;
varying vec4 vC;
void main(){
 float a=vC.a;
 if(uLine<.5){vec2 q=gl_PointCoord*2.-1.;a*=1.-smoothstep(.45,1.,dot(q,q));}
 a=clamp(a,0.,1.);
 gl_FragColor=vec4(vC.rgb*a,a);
}`;

// 띠 둘레의 옅은 빛과 가운데의 물빛 바닥. 1e-5는 한가운데에서 atan(0,0)을 피한다.
const GLOW_VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const GLOW_FRAGMENT = `${COMMON}uniform vec2 uRes;
uniform vec3 uMid,uDeep,uWarn;
uniform float uDark,uLevel;
void main(){
 vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y+1e-5;
 float r=length(p),th=atan(p.x,p.y);
 float g=1.-uBrk*gap(th)*.8;
 float d=(r-.765)/.135;
 float h=exp(-d*d)*(.17+.13*uE)*g*uLevel;
 float well=(1.-smoothstep(.16,.66,r))*.55;
 float mr=(r-.80)/.12,m=clamp(marks(th,.17)*1.2,0.,1.)*exp(-mr*mr);
 float edge=1.-smoothstep(.93,1.,r);
 vec3 c=mix(uMid,uWarn,m);
 float a1=(h+m*.20)*edge*(uDark>.5?1.:.55);
 float a2=well*(uDark>.5?.62:.34);
 float a=a1+a2*(1.-a1);
 gl_FragColor=vec4(c*a1+uDeep*a2*(1.-a1),a);
}`;

const SCRIPT = `(function(){
'use strict';
var TAU=Math.PI*2,canvas=document.getElementById('ring'),gl=null,ribbon,glow,quad,dots,lines,dotCount=0,ranges=[];
// 물결마다의 속도(라디안/초). 위상은 여기서 쌓고 한 바퀴로 접어, 오래 켜 두어도 정밀도가 떨어지지 않는다.
var OMEGA=[0.36,0.23,0.52,0.71,1.08,1.47,2.05,0.44,0.83,1.26];
var phase=OMEGA.map(function(w,i){return (i*1.37)%TAU;}),packAt=0.6,clock=0;
var wanted=null,now=null,px=0,raf=0,last=0,again=0;
// 화면이 듣기 시작하기 전에 보낸 말은 사라진다. 답(set)이 오거나 이 페이지가 내려갈 때까지 몇 번 더 알린다.
function tell(type){
 var left=6,wait=100;clearTimeout(again);
 (function post(){window.parent.postMessage({type:type},'*');if(--left){again=setTimeout(post,wait);wait*=2;}})();
}

function shader(type,source){
 var made=gl.createShader(type);gl.shaderSource(made,source);gl.compileShader(made);
 if(!gl.getShaderParameter(made,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error(gl.getShaderInfoLog(made)||'shader');
 return made;
}
function program(vertex,fragment){
 var made=gl.createProgram(),at={};
 gl.attachShader(made,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(made,shader(gl.FRAGMENT_SHADER,fragment));
 gl.bindAttribLocation(made,0,'a');gl.linkProgram(made);
 if(!gl.getProgramParameter(made,gl.LINK_STATUS)&&!gl.isContextLost())throw new Error(gl.getProgramInfoLog(made)||'link');
 for(var i=0,n=gl.getProgramParameter(made,gl.ACTIVE_UNIFORMS)||0;i<n;i++){
  var name=gl.getActiveUniform(made,i).name.replace('[0]','');at[name]=gl.getUniformLocation(made,name);
 }
 return {made:made,at:at};
}
function buffer(values){var made=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,made);gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);return made;}

function open(){
 gl=gl||canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
 if(!gl)throw new Error('webgl');
 ribbon=program(SOURCE.ribbonVertex,SOURCE.ribbonFragment);glow=program(SOURCE.glowVertex,SOURCE.glowFragment);
 quad=buffer(new Float32Array([-1,-1,3,-1,-1,3]));px=0;
 gl.enableVertexAttribArray(0);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);
}
// 점과 선을 놓는다. 화면이 촘촘할수록 점을 늘린다. 씨앗이 고정된 난수라 멈춘 그림이 늘 같다.
function lay(size){
 px=size;canvas.width=canvas.height=px;gl.viewport(0,0,px,px);
 var seed=20261224,around=Math.max(480,Math.min(1000,Math.round(px*1.6))),points=[],path=[];
 function random(){seed=(seed*16807)%2147483647;return (seed-1)/2147483646;}
 [[around,34],[Math.round(around*0.8),12],[Math.round(around*0.62),24]].forEach(function(band,id){
  for(var i=0;i<band[0];i++)for(var j=0;j<band[1];j++)
   points.push((i+(j%2)*0.5+(random()-0.5)*0.16)/band[0],(j+(random()-0.5)*0.16)/band[1],id,random());
 });
 for(var k=0;k<1500;k++)points.push(random(),random(),3,random());
 ranges=[];
 [[0,0],[0,0.5],[1,0],[1,0.5]].forEach(function(line){
  ranges.push(path.length/4);
  for(var i=0;i<=520;i++)path.push(i/520,line[1],line[0],0.5);
 });
 if(dots)gl.deleteBuffer(dots);if(lines)gl.deleteBuffer(lines);
 dots=buffer(new Float32Array(points));lines=buffer(new Float32Array(path));dotCount=points.length/4;
}

// 지금 값(now)이 받은 값(wanted)을 뒤따른다. 상태가 바뀌면 색과 물결이 이어지며 변한다.
function goal(){
 var l=wanted.look,c=wanted.colors,n=wanted.marks;
 return {e:[l.e],speed:[l.speed],pack:[l.pack],brk:[l.brk],level:[l.level],mid:c.mid.slice(),hot:c.hot.slice(),deep:c.deep.slice(),
  mk:[n>0?1:0,n>1?1:0,n>2?1:0,n>3?1:0]};
}
function advance(dt){
 var to=goal(),k=1-Math.exp(-dt/0.38);
 Object.keys(to).forEach(function(key){for(var i=0;i<to[key].length;i++)now[key][i]+=(to[key][i]-now[key][i])*k;});
 clock+=dt;packAt=(packAt+dt*now.speed[0]*0.95)%TAU;
 for(var i=0;i<phase.length;i++)phase[i]=(phase[i]+dt*now.speed[0]*OMEGA[i])%TAU;
}
function use(which){
 var at=which.at,c=wanted.colors;gl.useProgram(which.made);
 gl.uniform1fv(at.uPh,phase);gl.uniform1f(at.uE,now.e[0]);gl.uniform1f(at.uPack,now.pack[0]);gl.uniform1f(at.uPackA,packAt);
 gl.uniform1f(at.uBrk,now.brk[0]);gl.uniform1f(at.uPulse,Math.sin(clock*2.6));gl.uniform4fv(at.uMk,now.mk);gl.uniform1f(at.uLevel,now.level[0]);
 gl.uniform3fv(at.uMid,now.mid);gl.uniform3fv(at.uWarn,c.warn);
 if(which===ribbon){gl.uniform3fv(at.uHot,now.hot);gl.uniform3fv(at.uWarnHot,c.warnHot);}
 else{gl.uniform3fv(at.uDeep,now.deep);gl.uniform1f(at.uDark,wanted.dark?1:0);gl.uniform2f(at.uRes,px,px);}
}
function draw(){
 var dark=wanted.dark,at=ribbon.at,point=Math.max(1.25,px/330);
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 use(glow);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,3);
 if(dark)gl.blendFunc(gl.ONE,gl.ONE);
 // 점이 겹치는 정도에 맞춰 점 하나의 진하기를 정한다. 화면 배율이 달라도 띠의 밝기가 같다.
 var cover=dotCount*0.62*point*point*0.6/(TAU*0.775*0.13*px*px/4);
 use(ribbon);gl.uniform1f(at.uPt,point);gl.uniform1f(at.uLine,0);gl.uniform1f(at.uGain,Math.min(0.9,(dark?0.36:0.40)/cover));
 gl.bindBuffer(gl.ARRAY_BUFFER,dots);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);gl.drawArrays(gl.POINTS,0,dotCount);
 gl.uniform1f(at.uLine,1);gl.uniform1f(at.uGain,dark?0.42:0.50);
 gl.bindBuffer(gl.ARRAY_BUFFER,lines);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
 ranges.forEach(function(from){gl.drawArrays(gl.LINE_STRIP,from,521);});
}

function frame(t){
 raf=requestAnimationFrame(frame);
 // 화면 주사율이 달라도 정한 횟수를 넘지 않는다. 2ms는 주사 간격이 조금씩 어긋나는 몫이다.
 if(last&&t-last<1000/wanted.fps-2)return;
 var dt=last?Math.min(0.05,(t-last)/1000):0.016;last=t;
 advance(dt);draw();
}
function halt(){if(raf)cancelAnimationFrame(raf);raf=0;}
function apply(){
 var size=Math.round(wanted.size*Math.max(2,Math.min(3,window.devicePixelRatio||1)));
 if(size!==px)lay(size);
 if(!now||!wanted.run)now=goal();
 if(!wanted.run)halt();
 else if(!raf){last=0;raf=requestAnimationFrame(frame);}
 draw();
 canvas.style.transition=wanted.run?'opacity .3s':'none';canvas.style.opacity=1;
}

window.addEventListener('message',function(event){
 var next=event.data;
 if(event.source!==window.parent||!next||next.type!=='set')return;
 clearTimeout(again);wanted=next;if(gl&&!gl.isContextLost())apply();
});
window.addEventListener('resize',function(){if(wanted&&gl&&!gl.isContextLost())apply();});
// 그래픽 자원은 되찾을 수 있다. 다만 다른 그림들과 자리를 뺏고 뺏기는 중이면(1분 안에 세 번) 물러난다.
var losses=[];
canvas.addEventListener('webglcontextlost',function(event){
 var at=Date.now();losses=losses.filter(function(t){return at-t<60000;}).concat(at);
 halt();dots=lines=null;canvas.style.transition='none';canvas.style.opacity=0;
 if(losses.length<3){event.preventDefault();tell('lost');}else tell('failed');
});
function start(){
 // 여는 도중 그래픽 자원을 잃었으면 실패가 아니다. 되찾으면(webglcontextrestored) 다시 연다.
 try{open();}catch(error){if(!gl||!gl.isContextLost())tell('failed');return;}
 if(gl.isContextLost())return;
 if(wanted)apply();
 tell('ready');
}
canvas.addEventListener('webglcontextrestored',start);
start();
})();`;

/** HtmlFrame의 html. 크기가 바뀌어도 같은 글이라 페이지를 다시 읽지 않는다. */
export const FLUID_RING_PAGE = `<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}canvas{display:block;width:100%;height:100%;opacity:0}</style>
<canvas id="ring"></canvas>
<script>var SOURCE=${JSON.stringify({ ribbonVertex: RIBBON_VERTEX, ribbonFragment: RIBBON_FRAGMENT, glowVertex: GLOW_VERTEX, glowFragment: GLOW_FRAGMENT })};
${SCRIPT}</script>`;
