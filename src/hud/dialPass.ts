import { frames, surveyPhase } from "../hud/frames";
import { bearingEase, ringAtlas, ringVertex } from "./ring";

// Optional WebGL2 pass for the three transparent layers inside the dial.
// All coordinates use the CSS artwork's local space, before stage projection.
const vertex = `#version 300 es
out vec2 uv;
${ringVertex}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
in float opacity;
uniform highp int mode;
uniform vec3 face;
uniform sampler2D terrain;
uniform vec3 survey;
uniform vec3 reflection;
uniform float diameter;
out vec4 color;

vec4 premultiply(vec3 rgb, float a) {
  return vec4(rgb * a, a);
}
void main() {
  if(mode!=0){color=texture(terrain,uv)*opacity;return;}
  vec2 p = (uv - 0.5)*face.z-face.xy;
  float r = length(p);
  float edge = max(fwidth(r), 0.00001);
  vec2 mapUV = (p - survey.xy) / survey.z + 0.5;
  vec4 contours = texture(terrain, mapUV) * 0.15;
  if (r > 0.5 + edge) {
    color = vec4(0.0);
    return;
  }

  // The reflection's original CSS box is 150% of the face, angled at 118°.
  vec2 q = (p - reflection.xy) / 1.5;
  float t = 0.5 + dot(q, vec2(0.88294759, 0.46947156)) / 1.35241915;
  vec4 warm = premultiply(vec3(255., 242., 216.) / 255., 16. / 255.);
  vec4 cool = premultiply(vec3(241., 246., 255.) / 255., 22. / 255.);
  vec4 light = mix(warm, cool, clamp((t - 0.43) / 0.01, 0., 1.));
  light *= clamp(min((t - 0.30) / 0.13, (0.62 - t) / 0.18), 0., 1.);
  light *= reflection.z * step(max(abs(q.x), abs(q.y)), 0.5);
  color = light + contours * (1.0 - light.a);

  // 34px radial pattern, clipped by the 4% inset of the original pseudo-element.
  vec2 cell = mod(p * diameter + 17.0, 34.0) - 17.0;
  float dots = 0.2 * 0.36 * clamp((1.6 - length(cell)) / 0.6, 0., 1.);
  dots *= 1.0 - smoothstep(0.46 - edge * 0.5, 0.46 + edge * 0.5, r);
  color = mix(color, vec4(1.0), dots);
  color *= 1.0 - smoothstep(0.5 - edge * 0.5, 0.5 + edge * 0.5, r);
}`;

// A canvas owns one program. Reuse it while rebuilding resolution-dependent
// textures and release it when the context is lost or the canvas is retired.
const transfers = new WeakMap<HTMLCanvasElement, OffscreenCanvas>();
const programs = new WeakMap<WebGL2RenderingContext, WebGLProgram>();
export function retire(canvas: HTMLCanvasElement) {
  const gl = (transfers.get(canvas) ?? canvas).getContext("webgl2");
  const program = gl && programs.get(gl);
  if (gl && program) {
    gl.deleteProgram(program);
    programs.delete(gl);
  }
}

function pipeline(
  gl: WebGL2RenderingContext,
  image: HTMLImageElement,
  diameter: number,
  atlas?: HTMLImageElement,
) {
  const previous = programs.get(gl);
  const program = previous ?? gl.createProgram();
  const texture = gl.createTexture();
  const ring = atlas ? gl.createTexture() : null;
  function dispose() {
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL program binding.
    gl.useProgram(null);
    gl.deleteTexture(texture);
    gl.deleteTexture(ring);
  }
  try {
    if (!previous) {
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const shader = gl.createShader(type);
        if (!shader) throw Error("Shader unavailable");
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program) ?? "Dial shader failed");
      programs.set(gl, program);
    }
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL API, not a React hook.
    gl.useProgram(program);
    for (const [target, source] of [
      [texture, image],
      [ring, atlas],
    ] as const) {
      if (!source) continue;
      if (!target) throw Error("Missing texture");
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
    const mode = gl.getUniformLocation(program, "mode"),
      face = gl.getUniformLocation(program, "face");
    const angles = gl.getUniformLocation(program, "angles"),
      sweep = gl.getUniformLocation(program, "sweep");
    let angle = frames.state.bearing,
      from = angle,
      to = angle,
      started = 0;
    gl.uniform1f(gl.getUniformLocation(program, "diameter"), diameter);
    const survey = gl.getUniformLocation(program, "survey");
    const reflection = gl.getUniformLocation(program, "reflection");
    // The basic pass owns its context. Its face and texture stay bound until disposal.
    if (!ring) {
      gl.uniform1i(mode, 0);
      gl.uniform3f(face, 0, 0, 1);
    }
    let lastX = NaN,
      lastY = NaN,
      lastEnabled = false;
    if (gl.getError() !== gl.NO_ERROR) throw Error("Dial texture unavailable");
    return {
      dispose,
      draw(ms: number, phase: number, x: number, y: number, enabled: boolean) {
        gl.uniform3f(survey, phase * 0.03 - 0.01, 0.01 - phase * 0.03, 1.04 + phase * 0.02);
        if (x !== lastX || y !== lastY || enabled !== lastEnabled) {
          gl.uniform3f(reflection, x / diameter, y / diameter, Number(enabled));
          lastX = x;
          lastY = y;
          lastEnabled = enabled;
        }
        const state = frames.state;
        if (ring) {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.uniform1i(mode, 0);
          gl.uniform3f(face, state.faceX / diameter, state.faceY / diameter, 1000 / diameter);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (!ring) return;
        if (to !== state.bearing) {
          from = angle;
          to = state.bearing;
          started = state.time;
        }
        angle =
          from + (to - from) * bearingEase(Math.min(1, Math.max(0, (state.time - started) / 300)));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindTexture(gl.TEXTURE_2D, ring);
        gl.uniform1i(mode, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 258);
        gl.uniform1i(mode, 2);
        const turn = Math.PI * 2,
          p = (ms % 7000) / 7000;
        gl.uniform4f(
          angles,
          (-turn * (ms % 180000)) / 180000,
          (turn * (ms % 14000)) / 14000,
          (turn * (ms % 82000)) / 82000,
          (angle * Math.PI) / 180,
        );
        gl.uniform1f(
          sweep,
          Math.max(
            0,
            Math.min(1, Math.min((p - 0.18) / 0.16, (0.55 - p) / 0.21) * state.intensity),
          ),
        );
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 65);
        gl.disable(gl.BLEND);
      },
    };
  } catch (error) {
    dispose();
    programs.delete(gl);
    gl.deleteProgram(program);
    throw error;
  }
}

// Rasterize the existing inline SVG once at display resolution. There is no
// per-frame DOM snapshot, readPixels, texture upload or offscreen framebuffer.
async function contours(svg: SVGSVGElement, size: number) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("width", String(size));
  copy.setAttribute("height", String(size));
  copy.setAttribute("color", getComputedStyle(svg).color);
  const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" });
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export function mountDial(
  face: HTMLElement,
  canvas: HTMLCanvasElement,
  scale: number,
  signal: AbortSignal,
  full: boolean,
  transfer: boolean,
) {
  const hud = face.closest<HTMLElement>(".hud");
  const terrain = face.querySelector<SVGSVGElement>(".terrain");
  const glint = face.querySelector<HTMLElement>(".glint");
  if (!hud || !terrain || !glint || signal.aborted) return;
  const diameter = face.clientWidth;
  const host = full ? face.parentElement : face;
  if (!host) return;
  const size = Math.ceil((full ? 1000 : diameter) * scale);
  if (transfer && !transfers.has(canvas)) {
    if (!canvas.transferControlToOffscreen) return;
    transfers.set(canvas, canvas.transferControlToOffscreen());
  }
  const surface = transfers.get(canvas) ?? canvas;
  const gl = surface.getContext("webgl2", { antialias: false, depth: false, stencil: false });
  if (!gl || !size || size > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return;
  const cached = programs.get(gl);
  if (cached && !gl.isProgram(cached)) programs.delete(gl);
  surface.width = surface.height = size;
  if (gl.drawingBufferWidth !== size || gl.drawingBufferHeight !== size) return;
  host.append(canvas);

  let frame = 0;
  let pass: ReturnType<typeof pipeline> | undefined;
  const reset = () => {
    frames.cancel(frame);
    if (host.dataset.renderer) {
      const pose = frames.state;
      pose.glActive = false;
      glint.style.translate =
        pose.lightX || pose.lightY ? `${pose.lightX.toFixed(3)}px ${pose.lightY.toFixed(3)}px` : "";
    }
    delete host.dataset.renderer;
    delete host.dataset.surface;
    pass?.dispose();
    pass = undefined;
  };
  let survey = terrain.getAnimations()[0];
  const draw = () => {
    if (!pass || document.hidden) return;
    const { lightX, lightY } = frames.state;
    const ms = Number(survey?.currentTime ?? 0);
    pass.draw(ms, surveyPhase(ms), lightX, lightY, hud.dataset.reflections === "true");
    if (!host.dataset.renderer) {
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return reset();
      frames.state.glActive = true;
      host.dataset.surface = transfer ? "transfer" : "direct";
      host.dataset.renderer = full ? "webgl2-full" : "webgl2";
    }
    frame = frames.request(draw, "render");
  };
  const image = Promise.all([
    contours(terrain, Math.ceil(diameter * scale)),
    full ? contours(ringAtlas(host), size) : undefined,
  ]);
  const start = async () => {
    try {
      const [source, atlas] = await image;
      if (signal.aborted || gl.isContextLost() || pass) return;
      gl.viewport(0, 0, size, size);
      pass = pipeline(gl, source, diameter, atlas);
      draw();
    } catch (error) {
      if (signal.aborted) return;
      reset();
      console.warn("Keeping CSS dial", error);
    }
  };
  surface.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      programs.delete(gl);
      reset();
    },
    { signal },
  );
  surface.addEventListener("webglcontextrestored", start, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      frames.cancel(frame);
      if (!document.hidden)
        frame = frames.request(() => {
          survey = terrain.getAnimations()[0];
          draw();
        }, "render");
    },
    { signal },
  );
  signal.addEventListener(
    "abort",
    () => {
      reset();
      canvas.remove();
    },
    { once: true },
  );
  void start();
}
