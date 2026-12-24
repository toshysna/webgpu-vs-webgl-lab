#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv0;
layout(location=3) in vec3 color;
layout(std140) uniform Scene {mat4 mvp; mat4 rotation; vec4 factor; vec4 options;};
out vec3 N;
out vec2 uv;
out vec3 tint;
void main(){
  gl_Position=mvp*vec4(position,1.);
  N=mat3(rotation)*normal; uv=uv0; tint=color;
}
