// Reuse the centre of the static 1000-unit bezel texture as a sprite atlas.
// The annulus never samples this region. All sprites have transparent gutters.
export function ringAtlas(root: HTMLElement) {
  const source = root.querySelector<SVGSVGElement>(":scope > svg.bezel");
  if (!source) throw Error("No bezel");
  const atlas = source.cloneNode(true) as SVGSVGElement;
  const pointer = atlas.querySelector(".bearing");
  if (!pointer) throw Error("No bearing");
  pointer.remove();
  pointer.removeAttribute("style");
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  group.setAttribute("stroke", "#f6dd76");
  atlas.append(group);
  function pack(el: Element, x: number, y: number) {
    el.setAttribute("transform", `translate(${x} ${y})`);
    group.append(el);
  }
  // Scanner box (380,-8,64,208) -> (360,400); pointer -> (450,400).
  for (const path of root.querySelectorAll(".scanner path"))
    pack(path.cloneNode(true) as Element, -20, 408);
  pack(pointer, 54, 420);
  const orbit = root.querySelector(".orbit path");
  if (!orbit) throw Error("No orbit");
  pack(orbit.cloneNode(true) as Element, 110, 424);
  for (const [index, length] of [10, 4].entries()) {
    const tick = document.createElementNS(group.namespaceURI, "path");
    tick.setAttribute("d", `M600 ${420 + index * 20}h${length}`);
    tick.setAttribute("stroke", "#f8cf50");
    tick.setAttribute("stroke-width", "1.5");
    tick.setAttribute("opacity", index ? ".2" : ".5");
    group.append(tick);
  }
  return atlas;
}

// 128 strips cover the thin static annulus. A second instanced draw samples
// the centre atlas for the pointer, 60 ticks, scanner and three markers.
export const ringVertex = `
uniform int mode;
uniform vec4 angles;
uniform float sweep;
out float opacity;
void main() {
  opacity=1.;
  if(mode==0){
    vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    uv = vec2(corner.x, 1.0 - corner.y);
    gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
    return;
  }
  vec2 p;
  if(mode==1){
    float a=float(gl_VertexID/2)*6.28318530718/128.;
    p=vec2(cos(a),sin(a))*((gl_VertexID&1)==0?390.:500.);
    uv=p*.001+.5;
  }else{
    int i=gl_InstanceID;
    vec2 c=vec2(gl_VertexID&1, gl_VertexID>>1);
    vec2 atlas;
    vec4 box;
    float a;
    if(i==0){
      box=vec4(396,-20,42,40);atlas=vec2(450,400);a=angles.w;
    }else if(i<=60){
      box=vec4(398,-5,18,10);
      atlas=vec2(596,(i-1)%5==0?415.:435.);
      a=angles.x+radians(float(i-1)*6.);
    }else if(i==61){
      box=vec4(380,-8,64,208);atlas=vec2(360,400);
      a=angles.y;opacity=sweep;
    }else{
      box=vec4(410,-24,48,48);atlas=vec2(520,400);
      a=angles.z+radians(i==62?-53.:(i==63?8.:202.));
    }
    uv=(atlas+c*box.zw)*.001;
    p=mat2(cos(a),sin(a),-sin(a),cos(a))*(box.xy+c*box.zw);
  }
  gl_Position=vec4(p*vec2(.002,-.002),0.,1.);
}`;

export function bearingEase(x: number) {
  let t = x;
  for (let i = 0; i < 5; i++)
    t -= (((0.76 * t - 0.3) * t + 0.54) * t - x) / (2.28 * t * t - 0.6 * t + 0.54);
  return ((0.94 * t - 2.1) * t + 2.16) * t;
}
