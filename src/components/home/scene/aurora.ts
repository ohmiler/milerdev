// The aurora behind the Home hero (ADR 0031): one full-screen triangle and a fragment shader, in plain WebGL.
// A small three.js scene would add about 135 KB of script for the same picture.

const VERTEX = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';

const FRAGMENT = `precision highp float;
uniform vec2 uSize; uniform float uTime; uniform vec2 uPointer; uniform float uNear; uniform vec3 uGround;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float asp = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 m = vec2(uPointer.x * asp, uPointer.y);
  float t = uTime;
  vec2 away = p - m;
  float near = exp(-dot(away, away) * 5.5) * uNear;
  vec2 w = vec2(fbm(p * 1.3 + vec2(t * 0.09, -t * 0.05)), fbm(p * 1.3 + vec2(-t * 0.06, t * 0.08) + 7.0)) - 0.5;
  vec2 q = uv + w * vec2(0.20, 0.26) + vec2(away.x / asp, away.y) * near * 0.30;
  vec3 green = vec3(0.30, 0.90, 0.26), cyan = vec3(0.03, 0.90, 0.93), blue = vec3(0.00, 0.33, 1.00);
  vec3 col = vec3(0.0);
  // Three ribbons of light that sweep from the lower left and climb to the right.
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float y = 0.03 + f * 0.055 + 1.12 * pow(q.x - 0.30, 2.0) + (0.035 + 0.012 * f) * sin(q.x * (6.0 + f * 1.7) - t * (0.42 + 0.11 * f) + f * 2.1);
    float d = q.y - y;
    float core = exp(-pow(d / (0.042 + 0.010 * f), 2.0));
    float halo = exp(-pow(d / 0.17, 2.0));
    vec3 c = mix(blue, cyan, smoothstep(0.42, 1.05, q.x) * 0.62 + 0.10 * f);
    col += c * (core * (0.62 - 0.13 * f) + halo * 0.30);
  }
  // The curtain that hangs from the top: green on its left, cyan on its right.
  float cx = 0.47 + 0.05 * sin(t * 0.16);
  float side = q.x - cx;
  float folds = 0.55 + 0.75 * fbm(vec2(q.x * 7.0 + t * 0.10, q.y * 0.9 - t * 0.16));
  float curtain = exp(-pow(side / 0.13, 2.0)) * smoothstep(0.22, 1.05, q.y) * folds;
  col += mix(green, cyan, smoothstep(-0.09, 0.07, side)) * curtain * 0.80;
  // The light behind the right shoulder.
  vec2 r = (q - vec2(1.0, 0.66)) * vec2(1.35, 1.0);
  col += mix(cyan, blue, smoothstep(0.0, 0.42, length(r))) * exp(-dot(r, r) * 13.0) * 1.05;
  // The light that follows the pointer.
  col += mix(cyan, green, vn(p * 2.0 + t * 0.2)) * near * 0.26;
  col = 1.0 - exp(-col * 1.25);
  col += (h21(gl_FragCoord.xy + fract(t)) - 0.5) * 0.022;
  // Never darker than the page around it, so the hero has no edge against the navigation.
  gl_FragColor = vec4(max(col, uGround), 1.0);
}`;

export type AuroraFrame = {
  time: number;
  /** The pointer from 0 to 1 across the hero, from its top left. */
  x: number;
  y: number;
  /** 0 when the pointer is away, 1 when it is over the hero. */
  near: number;
};

export type Aurora = {
  /** False while the browser is still compiling the shader. */
  ready: () => boolean;
  resize: (width: number, height: number) => void;
  draw: (frame: AuroraFrame) => void;
  dispose: () => void;
};

/** The light is soft, so about half the pixels look the same and cost a quarter. */
const SCALE = 0.55;
const MAX_WIDTH = 900;

/**
 * Returns null where the browser has no WebGL or would draw it on the processor; the drifting lights behind
 * the canvas stay in view there.
 */
export function createAurora(canvas: HTMLCanvasElement, ground: [number, number, number]): Aurora | null {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl || gl.isContextLost()) return null;

  const parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const program = gl.createProgram();
  const shaders = ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const).map(([type, source]) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);

  let state: 'compiling' | 'ready' | 'failed' = 'compiling';
  let buffer: WebGLBuffer | null = null;
  const uniforms: Record<string, WebGLUniformLocation | null> = {};

  const finish = () => {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      state = 'failed';
      return;
    }
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['uSize', 'uTime', 'uPointer', 'uNear', 'uGround']) uniforms[name] = gl.getUniformLocation(program, name);
    gl.uniform3f(uniforms.uGround, ...ground);
    state = 'ready';
  };

  return {
    ready() {
      // Asking for the link status too early makes the page wait for the compiler.
      if (state === 'compiling' && (!parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) finish();
      return state === 'ready';
    },
    resize(width, height) {
      const scale = Math.min(SCALE, MAX_WIDTH / Math.max(1, width));
      canvas.width = Math.max(2, Math.round(width * scale));
      canvas.height = Math.max(2, Math.round(height * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw({ time, x, y, near }) {
      gl.uniform2f(uniforms.uSize, canvas.width, canvas.height);
      gl.uniform1f(uniforms.uTime, time + 4);
      gl.uniform2f(uniforms.uPointer, x, 1 - y);
      gl.uniform1f(uniforms.uNear, near);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      for (const shader of shaders) gl.deleteShader(shader);
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
    },
  };
}
