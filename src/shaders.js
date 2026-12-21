import * as THREE from 'three';

export const NL = 40; // シェーダーに渡す近傍ライト数
// すべての自前マテリアルで共有するuniform
export const U = {
  uMirror: { value: true },
  uTime: { value: 0 }, uDay: { value: 0 }, uNeon: { value: 1 }, uRain: { value: 0.7 }, uWet: { value: 1 },
  uFogColor: { value: new THREE.Color(0.05, 0.05, 0.08) }, uFogDensity: { value: 0.006 },
  uAmb: { value: new THREE.Color(0.05, 0.05, 0.08) }, uSkyCol: { value: new THREE.Color(0.1, 0.1, 0.15) },
  uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() }, uSunCol: { value: new THREE.Color(0, 0, 0) },
  uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -999, 0, 1)) },
  uLC: { value: Array.from({ length: NL }, () => new THREE.Vector4()) },
  uLD: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -1, 0, -2)) },
  uLightMap: { value: null }, uR: { value: 900 }, uWinLit: { value: 0.6 },
};

export const COMMON = /* glsl */`
uniform float uTime, uDay, uNeon, uRain, uWet, uFogDensity, uR, uWinLit;
uniform vec3 uFogColor, uAmb, uSkyCol, uSunDir, uSunCol;
uniform vec4 uLP[${NL}]; uniform vec4 uLC[${NL}]; uniform vec4 uLD[${NL}];
uniform sampler2D uLightMap;
float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 lightMap(vec2 xz){ return texture2D(uLightMap,(xz+uR)/(2.*uR)).rgb*uNeon; }
// 近傍ライト：拡散（動的ライトのみ）＋鏡面（全部）
void cityLights(vec3 p, vec3 n, vec3 v, float rough, inout vec3 dif, inout vec3 spe){
  float shin = mix(400., 12., rough);
  for(int i=0;i<${NL};i++){
    vec4 lp=uLP[i]; vec3 d=lp.xyz-p; float d2=dot(d,d); float r=lp.w; if(d2<=0. || d2>r*r) continue;
    float dist=sqrt(d2); vec3 l=d/dist; float att=pow(1.-dist/r,2.)/(1.+d2*.04);
    vec4 ld=uLD[i]; float spot=1.; if(ld.w>-1.5){ spot=smoothstep(ld.w,ld.w+.12,dot(-l,ld.xyz)); }
    vec3 c=uLC[i].rgb*att*spot;
    dif+=c*max(dot(n,l),0.)*uLC[i].w;
    vec3 halfDir=l+v; vec3 h=halfDir*inversesqrt(max(dot(halfDir,halfDir),1e-12)); spe+=c*pow(max(dot(n,h),0.),shin)*(shin*.01+.15);
  }
}
vec3 fogIt(vec3 col, vec3 wp){
  float d=length(wp-cameraPosition); float f=1.-exp(-d*d*uFogDensity*uFogDensity);
  f*=mix(1.,.7,smoothstep(20.,120.,wp.y));
  return mix(col,uFogColor,clamp(f,0.,1.));
}
vec3 envCity(vec3 r){ // 車体などの映り込み用の疑似環境
  float y=r.y; vec3 sky=mix(uFogColor*1.4,uSkyCol,smoothstep(0.,.6,y));
  float a=atan(r.z,r.x); float band=smoothstep(-.25,0.,-abs(y-.06));
  float cell=floor(a*9.); vec3 neon=.5+.5*cos(6.2831*(h11(cell)+vec3(0.,.33,.67)));
  float on=step(.45,h11(cell+7.))*smoothstep(-.4,.0,-abs(fract(a*9.)-.5));
  vec3 c=sky+neon*on*band*2.*uNeon+vec3(1.,.7,.4)*band*.25*uNeon;
  return mix(c, uFogColor*.5, step(y,-.02));
}
`;

// ---------------- 濡れた路面 ----------------
export function groundMaterial(maskTex, reflTex, texMat, paint = false) {
  const uniforms = { ...U, uMask: { value: maskTex }, uRefl: { value: reflTex }, uTexMat: { value: texMat } };
  if (paint) uniforms.uPaintColors = { value: new Float32Array([.85, .85, .82, .9, .62, .12]) };
  return new THREE.ShaderMaterial({
    uniforms,
    defines: paint ? { PAINT: 1 } : {},
    vertexShader: /* glsl */`
      uniform mat4 uTexMat; varying vec3 vW; varying vec4 vRP;
      #ifdef PAINT
      attribute float aPaint; uniform vec3 uPaintColors[2]; varying vec3 vCol;
      #endif
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vRP=uTexMat*vec4(w.x,0.,w.z,1.);
        #ifdef PAINT
        vCol=aPaint < .5 ? uPaintColors[0] : uPaintColors[1];
        #endif
        gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: COMMON + /* glsl */`
      uniform bool uMirror; uniform sampler2D uMask, uRefl; varying vec3 vW; varying vec4 vRP;
      #ifdef PAINT
      varying vec3 vCol;
      #endif
      vec2 ripples(vec2 p, float t){
        vec2 acc=vec2(0.);
        for(int l=0;l<2;l++){
          vec2 q=p*(l==0?3.2:5.1)+float(l)*5.3; vec2 c=floor(q);
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
            vec2 cc=c+vec2(i,j); float h=h12(cc); vec2 cen=cc+vec2(h12(cc+3.1),h12(cc+7.7));
            float tt=fract(t*(.9+h*.5)+h*7.); vec2 d=q-cen; float r=length(d)+1e-4;
            float rr=r-tt*.55; float amp=(1.-tt)*(1.-tt)*exp(-rr*rr*260.);
            acc+=d/r*sin(rr*55.)*amp*.6;
          }
        }
        return acc;
      }
      void main(){
        vec2 muv=(vW.xz+uR)/(2.*uR); vec2 m=texture2D(uMask,muv).rg;
        float road=smoothstep(.3,.7,m.r); float side=smoothstep(.05,.35,m.g)*(1.-road);
        float n2=vnoise(vW.xz*2.7), n1=fbm(vW.xz*.25);
        vec3 asphalt=vec3(.05,.052,.058)*(.75+.5*n2)*(.85+.3*n1);
        vec2 tc=vW.xz/vec2(.6,.6); vec2 tf=fract(tc); float grout=1.-step(.05,tf.x)*step(.05,tf.y);
        vec3 tile=vec3(.12,.115,.11)*(.8+.35*h12(floor(tc)))*(1.-.5*grout);
        vec3 dirt=vec3(.055,.06,.05)*(.6+.8*n1);
        vec3 alb=mix(mix(dirt,tile,side),asphalt,road);
        float puddle=smoothstep(.52,.66,fbm(vW.xz*.09+vec2(3.,9.)))*mix(.5,1.,road);
        #ifdef PAINT
          alb=vCol*(.75+.25*n2); puddle*=.4;
        #endif
        float wet=uWet; puddle*=wet;
        // Weather eases toward zero. Below one 16-bit rain step no drops are visible.
        vec2 rp=vec2(0.);
        if(uRain>=1./65535.) rp=ripples(vW.xz,uTime)*uRain*(.4+.6*puddle);
        vec3 N=normalize(vec3(rp.x*.7+(n2-.5)*.05*(1.-puddle)*wet, 1., rp.y*.7+(vnoise(vW.zx*2.7)-.5)*.05*(1.-puddle)*wet));
        vec3 V=normalize(cameraPosition-vW);
        float rough=mix(.75, mix(.28,.03,puddle), wet);
        // 反射：雨の路面らしく縦ににじませる
        vec2 ruv=vRP.xy/vRP.w + N.xz*vec2(.05,.12)*(.3+rough);
        // 雨夜は既存の舗装ノイズで反射を縦に崩す。水たまりの芯は残す。
        float sheen=wet*(1.-uDay)*uRain;
        float grain=sheen*(1.-.75*puddle);
        ruv.y+=(n2-.5)*grain*.095;
        float spread=.0015+rough*.014+grain*.012;
        vec2 stepUV=vec2(.05,1.)*spread;
        // Symmetric Gaussian, exp(-.18*k*k). The weights and divisor are constant.
        const float w1=.8352702114, w2=.4867522560, w3=.1978986991;
        vec3 refl=vec3(0.);
        if(uMirror){
        refl=texture2D(uRefl,ruv).rgb;
        refl+=(texture2D(uRefl,ruv-stepUV).rgb+texture2D(uRefl,ruv+stepUV).rgb)*w1;
        refl+=(texture2D(uRefl,ruv-2.*stepUV).rgb+texture2D(uRefl,ruv+2.*stepUV).rgb)*w2;
        refl+=(texture2D(uRefl,ruv-3.*stepUV).rgb+texture2D(uRefl,ruv+3.*stepUV).rgb)*w3;
        refl/=1.+2.*(w1+w2+w3);
        }
        float fres=.04+.96*pow(1.-max(dot(N,V),0.),5.);
        float ra=wet*mix(.1,.9,puddle)*mix(.5,1.,fres);
        // 路面標示のコントラストを保ち、濡れた舗装に空の青みを足す。
        #ifndef PAINT
          ra+=sheen*(.22-.12*puddle)*(.65+.7*n2);
          alb+=vec3(.012,.045,.10)*sheen;
        #endif
        if(!uMirror) ra=0.;
        alb*=mix(1.,.5,wet);
        vec3 dif=uAmb*1.6+lightMap(vW.xz)+uSunCol*max(uSunDir.y,0.)*.9; vec3 spe=vec3(0.);
        #ifdef PAINT
        dif+=vec3(.05,.05,.06)*(1.-uDay);
        #endif
        vec3 dif0=dif; cityLights(vW+vec3(0.,.02,0.),N,V,rough,dif,spe); dif=dif0+(dif-dif0)*mix(1.,.45,wet);
        vec3 col=alb*dif+refl*ra+spe*mix(.3,1.,wet);
        gl_FragColor=vec4(fogIt(col,vW),1.);
      }`,
  });
}

// ---------------- 建物（窓・店先の明かり） ----------------
export function buildingMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: /* glsl */`
      attribute vec2 aB; attribute vec3 color; varying vec3 vW, vN, vCol; varying vec2 vUv; varying vec2 vB;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vUv=uv; vB=aB; vCol=color; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec3 vW, vN, vCol; varying vec2 vUv; varying vec2 vB;
      void main(){
        vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
        float seed=vB.x, top=vB.y;
        vec3 wall=vCol*(.85+.3*vnoise(vUv*vec2(.5,.8)+seed*30.));
        vec3 emi=vec3(0.); float rough=.85; vec3 albedo=wall; float glass=0.;
        if(N.y>.5){ // 屋上
          albedo=vCol*.55*(.8+.4*vnoise(vW.xz*.4));
        } else {
          float fh=mix(3.1,3.9,h11(seed*7.)); float cw=mix(1.8,3.4,h11(seed*13.));
          float curtain=step(.78,h11(seed*3.)); // ガラス張り
          vec2 cell=vec2(vUv.x/cw, (vUv.y-.3)/fh); vec2 id=floor(cell); vec2 f=fract(cell);
          float ww=mix(.62,.9,curtain), wh=mix(.5,.82,curtain);
          float win=step(abs(f.x-.5),ww*.5)*step(abs(f.y-.55),wh*.5);
          win*=step(4.6,vUv.y)*step(vUv.y,top-1.2);
          if(win>0.){
            glass=1.;
            albedo=mix(vec3(.02,.025,.035),uSkyCol*.4,.5);
            float hv=h12(id+seed*91.);
            if(hv<=uWinLit*mix(.7,1.2,h11(seed*5.))){
              vec3 wc=hv<.15?vec3(.75,.9,1.):hv<.5?vec3(1.,.78,.5):vec3(1.,.9,.75);
              if(h12(id*1.7+seed)>.94) wc=.5+.5*cos(6.28*(h11(seed+id.y)+vec3(0.,.33,.67)));
              // 天井側の照明と窓枠。遠景では細い桟を消してちらつきを抑える。
              vec2 pane=(f-vec2(.5,.55))/vec2(ww,wh)+.5;
              float detail=1.-smoothstep(45.,125.,distance(cameraPosition,vW));
              float frame=smoothstep(.01,.065,abs(pane.x-.5));
              float interior=mix(.38,1.55,smoothstep(.12,.94,pane.y));
              interior*=mix(1.,.16+.84*frame,detail);
              float blind=.55+.45*step(.35,fract(f.y*mix(1.,7.,step(.6,hv))));
              emi=wc*blind*(.35+.9*h12(id+3.)*h12(id+7.))*mix(1.,.12,uDay);
              emi*=mix(1.,interior,detail*(1.-uDay));
            }
          }
          // 1階：店先（区画ごとにショーウィンドウ・看板帯・シャッター）
          if(vUv.y<4.3 && vUv.y>.25){
            float bw=mix(4.,7.,h11(seed*23.)); float bay=floor(vUv.x/bw); float sx=fract(vUv.x/bw);
            float hb=h11(bay*1.37+seed*17.);
            float open=step(.3,hb);
            float pane=step(.07,sx)*step(sx,.93)*step(.35,vUv.y)*step(vUv.y,3.0);
            float mull=1.-step(.47,abs(fract(sx*mix(2.,4.,h11(bay+seed)))-.5))*.0; // 縦桟
            mull=step(.03,abs(fract(sx*3.)-.5)-.0)*1.;
            vec3 sc=hb<.45?vec3(1.,.82,.6):hb<.75?vec3(.85,.92,1.):vec3(1.,.7,.85);
            float shelf=.8+.2*step(.3,fract(vUv.y*1.6+hb*3.));
            float ceil=.55+.45*smoothstep(1.,2.9,vUv.y);
            float shelfLine=1.-.55*step(.88,fract(vUv.y*2.1+hb))*step(vUv.y,2.4);
            float goods=.7+.3*vnoise(vec2(vUv.x*9.,floor(vUv.y*2.1)*3.1)+seed*5.);
            float silh=(1.-.65*step(.8,vnoise(vec2(vUv.x*3.1+uTime*.05*hb,3.)+seed*5.))*step(vUv.y,1.75)*step(.4,vUv.y))*shelfLine*goods;
            float inner=(.18+.32*h11(bay*9.+seed))*shelf*ceil*silh*mull;
            vec3 glow=sc*inner*pane*open*mix(1.,.35,uDay);
            // 看板帯
            float band=step(3.25,vUv.y)*step(vUv.y,4.05)*step(.04,sx)*step(sx,.96)*open*step(.35,h11(bay*5.1+seed));
            vec3 bc=.5+.5*cos(6.283*(h11(bay*3.3+seed*2.)+vec3(0.,.33,.67)));
            glow+=bc*band*.55*mix(1.,.3,uDay);
            emi+=glow;
            albedo=mix(albedo,vec3(.02,.022,.026),pane*open); glass=max(glass,pane*open*.8);
            albedo=mix(albedo,vec3(.16,.16,.17)*(.75+.25*step(.5,fract(vUv.y*7.))),pane*(1.-open));
          }
          // 雨だれ
          float streak=vnoise(vec2(vUv.x*3.,vUv.y*.08+seed*9.)); albedo*=1.-.25*uWet*smoothstep(.55,.8,streak);
          rough=mix(.85,.12,glass);
        }
        // 足元の街明かり（ライトマップ）が壁を下から照らす
        vec3 lm=lightMap(vW.xz+N.xz*3.)*exp(-vW.y/7.)*.85;
        vec3 dif=uAmb*(.6+.4*N.y)+lm+uSunCol*max(dot(N,uSunDir),0.); vec3 spe=vec3(0.);
        cityLights(vW,N,V,rough,dif,spe);
        vec3 env=vec3(0.);
        if(glass>0.){
          vec3 R=reflect(-V,N);
          env=envCity(R)*glass*(.04+.5*pow(1.-max(dot(N,V),0.),4.));
          env+=uSkyCol*glass*(.17+.34*max(R.y,0.))*uRain*(1.-uDay);
        }
        vec3 col=albedo*dif+emi+spe*(.3+glass)+env;
        gl_FragColor=vec4(fogIt(col,vW),1.);
      }`,
  });
}

// ---------------- ネオン看板（インスタンス箱、正面に文字） ----------------
export function signMaterial(atlasH, atlasV) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uAH: { value: atlasH }, uAV: { value: atlasV } },
    vertexShader: /* glsl */`
      attribute vec4 aS; // x:デザイン番号 y:縦(1)/横(0) z:点滅種 w:明るさ
      attribute vec3 aCol; varying vec3 vW, vN, vCol; varying vec2 vUv; varying vec4 vS; varying vec3 vLocal;
      void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix*instanceMatrix)*normal); vUv=uv; vS=aS; vCol=aCol; vLocal=normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D uAH, uAV; varying vec3 vW, vN, vCol; varying vec2 vUv; varying vec4 vS; varying vec3 vLocal;
      void main(){
        float idx=vS.x; vec3 c;
        float blink=1.;
        if(vS.z>.66) blink=step(.25,fract(uTime*.9+vS.z*13.));
        else if(vS.z>.5) blink=.75+.25*sin(uTime*6.+vS.z*40.);
        float fl=step(.02,h11(floor(uTime*12.)+vS.z*100.)); // まれにちらつく
        if(abs(vLocal.z)>.5){
          vec2 uv=vUv;
          vec4 t;
          if(vS.y>.5){ vec2 cell=vec2(mod(idx,16.),floor(idx/16.)); t=texture2D(uAV,(cell+uv)/vec2(16.,4.)); }
          else { vec2 cell=vec2(mod(idx,4.),floor(idx/4.)); t=texture2D(uAH,(cell+uv)/vec2(4.,16.)); }
          // 彩度の高い看板だけを既存のブルームに載せ、白文字の白飛びを抑える。
          float chroma=max(max(t.r,t.g),t.b)-min(min(t.r,t.g),t.b);
          c=t.rgb*t.rgb*vS.w*(3.2+5.6*chroma*uRain*(1.-uDay));
        } else c=vCol*.35*vS.w+vec3(.02);
        c*=blink*fl*mix(1.,.08,uDay)*uNeon+vec3(.03)*uDay;
        gl_FragColor=vec4(fogIt(c,vW),1.);
      }`,
  });
}

// ---------------- 大型ビジョン ----------------
export function screenMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uTex: { value: tex } },
    vertexShader: /* glsl */`attribute float aId; varying vec2 vUv; varying vec3 vW, vLocal; varying float vId;
      void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vUv=uv; vLocal=normal; vId=aId; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: COMMON + /* glsl */`uniform sampler2D uTex; varying vec2 vUv; varying vec3 vW, vLocal; varying float vId;
      void main(){
        vec3 c=vec3(.02);
        if(vLocal.z>.5){
          float t=uTime*.12+vId*.37; float scene=floor(mod(t,6.)); float ft=fract(t);
          vec2 uv=vUv;
          vec3 a=texture2D(uTex,vec2((uv.x+scene)/6.,uv.y)).rgb;
          // 映像っぽい動き：横スクロールとワイプ
          float wipe=smoothstep(.0,.06,ft)*smoothstep(-1.,-.94,-ft);
          vec3 g=.5+.5*cos(6.28*(uv.x*.5+uTime*.2+vId+vec3(0.,.33,.67)));
          c=mix(g*.4,a,wipe);
          vec2 px=fract(uv*vec2(160.,90.)); c*=.75+.25*step(.2,px.x)*step(.2,px.y); // 画素の格子
          c*=2.4*mix(1.,.45,uDay);
        }
        gl_FragColor=vec4(fogIt(c,vW),1.);
      }`,
  });
}

// ---------------- 車（インスタンス） ----------------
export function carMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uCarLight: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float part; attribute vec3 aCol; attribute vec2 aSt; // ブレーキ、ウインカー位相
      varying vec3 vW, vN, vCol; varying float vPart; varying vec2 vSt; varying vec3 vL;
      void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix*instanceMatrix)*normal); vCol=aCol; vPart=part; vSt=aSt; vL=position; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: COMMON + /* glsl */`
      uniform float uCarLight;
      varying vec3 vW, vN, vCol; varying float vPart; varying vec2 vSt; varying vec3 vL;
      void main(){
        vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
        int p=int(vPart+.5); vec3 alb=vCol; float rough=.25, metal=0., coat=1.; vec3 emi=vec3(0.);
        // タクシーの行灯は拡散板。バスの行先表示（同じ部品番号）は従来どおり。
        if(p==7 && vL.y<2.){
          vec3 signColor=vec3(1.,.74,.26)*(.14+1.02*uCarLight)+uAmb*.22;
          gl_FragColor=vec4(fogIt(signColor,vW),1.);
          return;
        }
        if(p==1){ alb=vec3(.01,.012,.016); rough=.05; coat=1.4; }
        else if(p==9){
          // 路線バスの側窓。既存の9.2mの面を8区画に分け、遠景では桟を薄くする。
          float bay=(vL.z+4.9)/1.15;
          vec2 edge=vec2(.5-abs(fract(bay)-.5),.475-abs(vL.y-2.15));
          vec2 aa=max(fwidth(vec2(bay,vL.y))*.5,vec2(.003));
          vec2 pane=smoothstep(vec2(.04)-aa,vec2(.04)+aa,edge);
          float glass=mix(.87,pane.x*pane.y,1.-smoothstep(.08,.35,aa.x));
          float height=smoothstep(1.7,2.6,vL.y);
          alb=vec3(.02,.028,.045);
          rough=mix(.78,.12,glass);
          coat=mix(.05,.85,glass);
          emi=glass*(vec3(.014,.033,.07)+vec3(.12,.105,.075)*height*height*uCarLight);
        }
        else if(p==2){ alb=vec3(.02); rough=.8; coat=.1; }
        else if(p==3){ alb=vec3(.3); rough=.2; coat=.6; }
        else if(p==4){ alb=vec3(.8); emi=vec3(1.,.95,.85)*mix(.2,2.2,uCarLight); }
        else if(p==5){ alb=vec3(.3,0.,0.); emi=vec3(1.,.04,.02)*(mix(.1,.75,uCarLight)+vSt.x*1.3); }
        else if(p==6){ alb=vec3(.85,.85,.8); rough=.65; coat=.15; emi=vec3(.25,.25,.22)*uCarLight; }
        else if(p==7){ alb=vec3(.9,.8,.4); emi=vec3(1.,.75,.3)*1.8*uCarLight; }
        else if(p==8){ alb=vec3(1.,.5,0.); emi=vec3(1.,.45,0.)*3.*step(.5,fract(uTime*1.5+vSt.y))*step(.01,vSt.y); }
        vec3 dif=uAmb*(.5+.5*N.y)+lightMap(vW.xz)*.8+uSunCol*max(dot(N,uSunDir),0.); vec3 spe=vec3(0.);
        cityLights(vW,N,V,rough,dif,spe);
        vec3 R=reflect(-V,N); float fres=.04+.96*pow(1.-max(dot(N,V),0.),5.);
        vec3 env=envCity(R)*mix(.08,1.,fres)*coat*(1.-rough*.8);
        vec3 col=alb*dif*(1.-fres*.5)+env+spe*coat+emi;
        // プレートは反射材。色比と暗所の視認性を保ち、強い照射でも発光させない。
        if(p==6){
          float peak=max(col.r,max(col.g,col.b));
          float excess=max(peak-.4,0.);
          col*= (.4+.58*excess/(.58+excess))/max(.4,peak);
        }
        // 雨粒
        float drop=step(.93,h12(floor(vL.xz*vec2(30.)+floor(vL.y*30.))))*uWet*step(.3,N.y);
        col+=drop*env*.6;
        gl_FragColor=vec4(fogIt(col,vW),1.);
      }`,
  });
}

// ---------------- 歩行者（インスタンス＋頂点アニメ） ----------------
export function pedMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: /* glsl */`
      attribute vec3 aJ; // x:部位 y:関節(0なし 1左脚 2右脚 3左腕 4右腕) z:関節の高さ
      attribute vec4 aP; // x:位相 y:振り幅 z:傘 w:表示
      attribute vec3 aC1; attribute vec3 aC2;
      varying vec3 vW, vN, vCol; varying float vPart;
      void main(){
        vec3 p=position; vec3 n=normal; int j=int(aJ.y+.5);
        float s=sin(aP.x)*aP.y;
        float ang=0.;
        if(j==1) ang=s; else if(j==2) ang=-s; else if(j==3) ang=-s*.8; else if(j==4) ang=s*.8;
        if(j==4 && aP.z>.5) ang=-1.1; // 傘を持つ腕
        if(j>0){ float c=cos(ang), si=sin(ang); p.y-=aJ.z; p=vec3(p.x, p.y*c-p.z*si, p.y*si+p.z*c); p.y+=aJ.z; n=vec3(n.x,n.y*c-n.z*si,n.y*si+n.z*c); }
        int part=int(aJ.x+.5);
        float vis=aP.w; if((part==5||part==6) && aP.z<.5) vis=0.;
        p.y+=abs(cos(aP.x))*aP.y*.08;
        vec4 w=modelMatrix*instanceMatrix*vec4(p*vis,1.);
        vW=w.xyz; vN=normalize(mat3(modelMatrix*instanceMatrix)*n); vPart=aJ.x;
        vec3 col=vec3(.5);
        if(part==0) col=vec3(.75,.58,.47); else if(part==1) col=aC1; else if(part==2) col=aC1.bgr*.3+vec3(.03); else if(part==3) col=vec3(.04); else if(part==4) col=vec3(.03,.025,.02); else if(part==5) col=aC2; else if(part==6) col=vec3(.1); else if(part==7) col=aC2.gbr*.5;
        vCol=col;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec3 vW, vN, vCol; varying float vPart;
      void main(){
        vec3 N=normalize(vN), V=normalize(cameraPosition-vW); int part=int(vPart+.5);
        vec3 dif=uAmb*(.6+.4*N.y)+lightMap(vW.xz)*1.1+uSunCol*max(dot(N,uSunDir),0.); vec3 spe=vec3(0.);
        float rough=part==5?.15:.7; cityLights(vW,N,V,rough,dif,spe);
        vec3 col=vCol*dif+spe*.4;
        if(part==5){ // ビニール傘は街明かりを透かす
          float clear=step(.85,vCol.r)*step(.85,vCol.g);
          col=mix(col,col*.5+lightMap(vW.xz)*.35*vec3(.9,.95,1.)+envCity(reflect(-V,N))*.15,clear);
        }
        col+=pow(1.-max(dot(N,V),0.),3.)*uSkyCol*.3; // 輪郭の光
        gl_FragColor=vec4(fogIt(col,vW),1.);
      }`,
  });
}

// ---------------- 雨 ----------------
export function rainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform vec3 uCam, uVel; attribute vec4 aR; varying float vAlong; varying vec3 vTint;
      uniform float uTime, uRain, uNeon, uDay; uniform sampler2D uLightMap; uniform float uR;
      void main(){
        float B=36.; float speed=16.+aR.w*6.;
        vec3 o=aR.xyz*B; o.y=aR.y*30.;
        vec3 pos=o; pos.y-=uTime*speed; pos.x+=uTime*1.2;
        pos=mod(pos-uCam+vec3(B*.5,10.,B*.5),vec3(B,30.,B))+uCam-vec3(B*.5,10.,B*.5);
        float len=.55+.3*aR.w;
        vec3 dir=normalize(vec3(1.2,-speed,0.)-uVel*.5);
        vec3 toCam=normalize(cameraPosition-pos); vec3 side=normalize(cross(dir,toCam));
        vec3 p=pos+dir*position.y*len+side*position.x*.012;
        float d=length(p-cameraPosition);
        float vA=step(aR.w,uRain)*smoothstep(-36.,-6.,-d)*smoothstep(1.8,4.,d);
        // The light map changes slowly across a drop. Interpolate its lit endpoints.
        vec3 lm=texture2D(uLightMap,(p.xz+uR)/(2.*uR)).rgb*uNeon;
        vTint=(vec3(.55,.6,.7)*(.3+.25*uDay)+lm*.9*(1.-uDay*.8))*vA*.4;
        vAlong=position.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */`
      varying float vAlong; varying vec3 vTint;
      void main(){
        // Slightly brighter towards the falling tip, still averaging .20.
        float t=vAlong;
        float fade=.04+.96*t*(1.-t)*(.5+t);
        vec3 c=vTint*fade;
        gl_FragColor=vec4(c,1.);
      }`,
  });
}

// ---------------- 空 ----------------
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U }, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`,
    fragmentShader: COMMON + /* glsl */`varying vec3 vD;
      void main(){ vec3 d=normalize(vD); float y=d.y;
        vec3 hor=uFogColor; vec3 top=uSkyCol*.6;
        vec3 c=mix(hor,top,smoothstep(0.,.5,y));
        float cl=fbm(d.xz/(y+.15)*2.+uTime*.01); // 雲：街の明かりで下から照らされる
        c+=vec3(.55,.3,.35)*cl*cl*.25*uNeon*(1.-uDay)*smoothstep(0.,.3,y)+vec3(.5)*cl*.35*uDay*smoothstep(0.,.3,y);
        vec3 sd=normalize(uSunDir); float sun=pow(max(dot(d,sd),0.),400.)*(1.-uRain*.8);
        c+=uSunCol*sun*4.;
        gl_FragColor=vec4(c,1.); }`,
  });
}
