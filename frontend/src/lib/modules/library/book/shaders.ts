/**
 * What the graphics card runs to draw the book: the night, the bent page, the dither.
 * Taken over from the approved prototype (docs/library-book/prototype.html). They work
 * with brightness, 0..1; only the last one makes colours. `R` is the canvas in CSS
 * pixels, `mid` the middle of the book, `cell` a dither cell, `o` how far the book is open.
 */

/** Covers the whole canvas. */
export const FULL = `in vec2 a;
void main(){gl_Position=vec4(a*2.-1.,0.,1.);}`;

/** The night landscape: stars, the moon, five ranges of hills, and a castle on the second. */
export const NIGHT = `uniform vec2 R;
uniform float mid,cell,t,o;
uniform vec3 mouse;
out vec4 c;
float r1(float n){
  return fract(sin(n*127.1)*43758.5453);
}
float r2(vec2 p){
  return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
}
float nz(float x,float q){
  float i=floor(x),f=x-i;
  f=f*f*(3.-2.*f);
  return mix(r1(i+q),r1(i+1.+q),f);
}
float fb(float x,float q){
  return nz(x,q)*.55+nz(x*2.1,q+31.)*.27+nz(x*4.7,q+77.)*.13+nz(x*11.,q+99.)*.05;
}
float tower(vec2 p,float cx,float w,float h){
  float d=abs(p.x-cx);
  if(d<w*.5&&p.y<h&&p.y>-60.){
    if(p.y>h-8.&&mod(floor((p.x-cx+w*.5)/6.),2.)>.5)return -1.;
    return .24+.24*smoothstep(-.1,.5,(p.x-cx)/w);
  }
  if(h>140.&&p.y>=h&&d<(h+w*.95-p.y)*.42)return p.x>cx?.45:.13;
  return -1.;
}
void main(){
  vec2 p=vec2(gl_FragCoord.x,R.y/cell-gl_FragCoord.y)*cell;
  float X=p.x-mid,k=mid/1280.;
  vec2 q=vec2(X/k,p.y/k);
  float zoom=mix(1.,1.16,o);
  q.x/=zoom;
  q.y=(q.y-300.)/zoom+300.+o*70.;
  float L=0.;
  vec2 g=floor(p/30.);
  for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){
    vec2 n=g+vec2(i,j);
    float r=r2(n);
    if(r>.93){
      vec2 s=(n+.2+.6*vec2(r2(n+7.),r2(n+13.)))*30.;
      L=max(L,(.24+.2*sin(t*(.6+r2(n+3.))+r*90.))*1.4*exp(-dot(p-s,p-s)/7.));
    }
  }
  L*=1.-smoothstep(300.,460.,q.y);
  vec2 m=vec2(905.,175.);
  float d=length(q-m);
  float quiet=1.-.85*(1.-smoothstep(620.,900.,abs(q.x)));
  L=max(L,(.27*exp(-max(0.,d-64.)/110.)+.2*smoothstep(120.,430.,q.y))*mix(1.,quiet,1.-o));
  if(d<64.)L=.48-.15*exp(-dot(q-m-vec2(-18.,10.),q-m-vec2(-18.,10.))/420.)-.12*exp(-dot(q-m-vec2(22.,-20.),q-m-vec2(22.,-20.))/220.)-.1*smoothstep(24.,64.,length(q-m-vec2(14.,-10.)));
  float base[5]=float[5](395.,520.,690.,900.,1130.);
  for(int i=0;i<5;i++){
    float f=float(i),sc=620.-90.*f,y=base[i]-(150.+14.*f)*(fb((q.x+3000.)/sc+f*7.3,f*37.+11.)-.45);
    if(i==1){
      float by=base[1]-164.*(fb((3000.-905.)/530.+7.3,48.)-.45)+16.;
      vec2 e=vec2(q.x+905.,by-q.y);
      float s=-1.;
      s=max(s,tower(e,-104.,40.,150.));
      s=max(s,tower(e,-62.,46.,96.));
      s=max(s,tower(e,42.,44.,120.));
      s=max(s,tower(e,120.,28.,84.));
      float s2=max(tower(e,-12.,58.,205.),tower(e,84.,40.,168.));
      if(s2>=0.)s=s2;
      if(s>=0.)L=s;
    }
    if(q.y>y){
      float a=clamp((q.y-y)/(200.+34.*f),0.,1.);
      L=mix(.03-.006*f,.33-.05*f,a*a);
    }
  }
  L+=mouse.z*.05*exp(-dot(p-mouse.xy,p-mouse.xy)/40000.);
  c=vec4(vec3(L*mix(1.,.72,o)),1.);
}`;

/**
 * One page, from the gutter (a.x 0) to its outer edge (1), turned by the angle `th`:
 * 0 lies on the right, half a circle lies on the left. In between it bends.
 */
export const PAGE_SHAPE = `in vec2 a;
uniform vec2 R;
uniform float mid,half_,top,h,th,z0;
out vec2 s;
out float ca,X_;
void main(){
  float C=1.1*sin(th)+.0008,A=th-C*.35,u=a.x,f=A+C*u;
  float X=(sin(f)-sin(A))/C,Z=(cos(A)-cos(f))/C;
  ca=cos(f);
  s=vec2(u,a.y);
  X_=X;
  float arch=(38.*abs(X)-85.*sin(3.14159*min(1.,abs(X))))*(1.-smoothstep(0.,.09,a.y))*mix(.35,1.,abs(cos(th)))*half_/1060.;
  float y=top+a.y*h+arch-Z*half_*.09,P=1.+Z*.13,cy=R.y*.55;
  vec2 p=vec2(mid+X*half_*P,cy+(y-cy)*P);
  gl_Position=vec4(p.x/R.x*2.-1.,1.-p.y/R.y*2.,-Z*.4-z0,1.);
}`;

/**
 * The paper: page A on its front, B on its back, with the shadows of the gutter, the
 * edge and the page above it. `words` says for each side whether the words are drawn
 * too. `mode` 1 is the stack of page edges behind.
 */
export const PAGE_LIGHT = `in vec2 s;
in float ca,X_;
uniform sampler2D A,B;
uniform int mode;
uniform vec2 words;
uniform float shX,shA;
uniform vec3 mouse;
uniform vec2 R;
uniform float cell;
out vec4 c;
float ink(vec2 page,float w){
  return mix(page.r,page.g,w);
}
void main(){
  float u=s.x,L;
  if(mode==1){
    L=(mod(floor(u*170.),2.)<.5?.30:.10)*(s.y<.004?.3:1.);
    c=vec4(vec3(L),1.);
    return;
  }
  bool front=ca>=0.;
  L=front?ink(texture(A,vec2(u,s.y)).rg,words.x):ink(texture(B,vec2(1.-u,s.y)).rg,words.y);
  float d=(1.-.62*exp(-u*u/.0045))*(1.-.22*smoothstep(.9,1.,u))*(1.-.5*smoothstep(.985,1.,u))*(1.-.35*(1.-smoothstep(0.,.05,s.y)));
  d*=mix(.45,1.,smoothstep(0.,.85,abs(ca)));
  if(!front)d*=.985;
  d*=1.-shA*.6*exp(-abs(X_-shX)*3.2)*step(0.,sign(shX)*X_);
  vec2 p=vec2(gl_FragCoord.x,R.y/cell-gl_FragCoord.y)*cell;
  d=min(1.,d+mouse.z*.18*exp(-dot(p-mouse.xy,p-mouse.xy)/50000.));
  if(L<.51)L*=d;
  else L=d>.6?L:.49*d;
  c=vec4(vec3(L),1.);
}`;

/** From brightness to the three tones, by the shared 8×8 pattern M: dark D, lapis I, gold G. */
export const DITHER = `uniform sampler2D S,M;
uniform vec3 D,I,G;
out vec4 c;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  float t=(texelFetch(M,p&7,0).r*255.+.5)/64.,L=texelFetch(S,p,0).r;
  c=vec4(L<.5?(2.*L>t?I:D):(2.*(L-.5)>t?G:I),1.);
}`;
