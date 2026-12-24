struct Scene { mvp:mat4x4f, rotation:mat4x4f, factor:vec4f, options:vec4f };
@group(0) @binding(0) var<uniform> s:Scene;
@group(0) @binding(1) var smp:sampler;
@group(0) @binding(2) var studio:texture_2d<f32>;
@group(0) @binding(3) var albedo:texture_2d<f32>;
@group(0) @binding(4) var metalRough:texture_2d<f32>;
@group(0) @binding(5) var normalTex:texture_2d<f32>;
struct Out { @builtin(position) pos:vec4f, @location(0) normal:vec3f, @location(1) uv:vec2f, @location(2) tint:vec3f };
@vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) tint:vec3f)->Out{
  var o:Out;
  o.pos=s.mvp*vec4f(p,1.);
  o.pos.z=(o.pos.z+o.pos.w)*.5;
  o.normal=(s.rotation*vec4f(n,0.)).xyz;
  o.uv=uv;o.tint=tint;
  return o;
}
@fragment fn fs(i:Out)->@location(0) vec4f{
  var n=normalize(i.normal);
  if(s.options.z>1.5){return vec4f(.34,.72,1.,1.);}
  if(s.options.z>.5){return vec4f((135.+vec3f(0.,8.,16.)+97.*textureSampleLevel(studio,smp,n.xy*.498+.5,0.).a)/255.,1.);}
  let texel=textureSampleLevel(albedo,smp,i.uv,0.);
  if(texel.a*s.factor.a<.45){discard;}
  let base=s.factor.rgb*pow(texel.rgb,vec3f(2.2));
  let mr=textureSampleLevel(metalRough,smp,i.uv,0.).rgb;
  let metal=mr.b*s.options.x;
  let rough=max(.05,mr.g*s.options.y);
  let tn=textureSampleLevel(normalTex,smp,i.uv,0.).xyz*2.-1.;
  let T=normalize(cross(select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(n.y)>.99),n));
  if(s.options.w>.5){n=normalize(tn.x*T+tn.y*cross(n,T)+tn.z*n);}
  let light=textureSampleLevel(studio,smp,n.xy*.498+.5,0.);
  let F0=mix(vec3f(.045),base,metal);
  let F=F0+(1.-F0)*pow(max(0.,1.-abs(n.z)),5.);
  let ambient=base*(1.-metal*(1.-.76*rough))*light.a;
  let reflection=12.*light.rgb*light.rgb*(1.-rough*.87)+.38*rough;
  let L=normalize(vec3f(-.52,.68,.45));
  let V=vec3f(0.,0.,1.);
  let H=normalize(V+L);
  let nl=max(0.,dot(n,L));let nv=max(0.,dot(n,V));let nh=max(0.,dot(n,H));
  let a2=pow(rough,4.);let d=nh*nh*(a2-1.)+1.;let k=pow(rough+1.,2.)*.125;
  let ggx=a2/(3.141593*d*d)*nl/(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k));
  let c=i.tint*(ambient+reflection*F+.16*min(ggx,10.)*F0);
  return vec4f(sqrt(clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),vec3f(0.),vec3f(1.))),1.);
}
