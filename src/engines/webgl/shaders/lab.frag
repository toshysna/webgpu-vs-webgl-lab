#version 300 es
precision highp float;
layout(std140) uniform Scene {mat4 mvp; mat4 rotation; vec4 factor; vec4 options;};
uniform sampler2D studio,albedo,metalRough,normalTex;
in vec3 N;
in vec2 uv;
in vec3 tint;
out vec4 outColor;
void main(){
  vec3 n=normalize(N);
  if(options.z>1.5){outColor=vec4(.34,.72,1.,1.);return;}
  if(options.z>.5){outColor=vec4((135.+vec3(0.,8.,16.)+97.*texture(studio,n.xy*.498+.5).a)/255.,1.);return;}
  vec4 texel=texture(albedo,uv);
  if(texel.a*factor.a<.45)discard;
  vec3 base=factor.rgb*pow(texel.rgb,vec3(2.2));
  vec3 mr=texture(metalRough,uv).rgb;
  float metal=mr.b*options.x, rough=max(.05,mr.g*options.y);
  vec3 tn=texture(normalTex,uv).xyz*2.-1.;
  vec3 T=normalize(cross(abs(n.y)>.99?vec3(1.,0.,0.):vec3(0.,1.,0.),n));
  if(options.w>.5)n=normalize(tn.x*T+tn.y*cross(n,T)+tn.z*n);
  vec4 light=texture(studio,n.xy*.498+.5);
  vec3 F0=mix(vec3(.045),base,metal);
  vec3 F=F0+(1.-F0)*pow(max(0.,1.-abs(n.z)),5.);
  vec3 ambient=base*(1.-metal*(1.-.76*rough))*light.a;
  vec3 reflection=12.*light.rgb*light.rgb*(1.-rough*.87)+.38*rough;
  // Direct GGX / Smith, rendu v7
  vec3 L=normalize(vec3(-.52,.68,.45)),V=vec3(0.,0.,1.),H=normalize(V+L);
  float nl=max(0.,dot(n,L)),nv=max(0.,dot(n,V)),nh=max(0.,dot(n,H));
  float a2=pow(rough,4.),d=nh*nh*(a2-1.)+1.,k=pow(rough+1.,2.)*.125;
  float ggx=a2/(3.141593*d*d)*nl/(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k));
  vec3 c=tint*(ambient+reflection*F+.16*min(ggx,10.)*F0);
  c=sqrt(clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.));
  outColor=vec4(c,1.);
}
