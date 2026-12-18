"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

interface LiquidMeshCanvasProps {
    pointerX: number; // 0..1 normalized
    pointerY: number; // 0..1 normalized
    typingPulse: number; // increments on every password keystroke
    isPasswordFocused: boolean;
    showPassword: boolean;
}

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// WebGL 1.0 (GLSL ES 1.00) strictly compliant Liquid Mesh Shader (tested for ANGLE D3D11 on Windows).
// IMPORTANT: every smoothstep(edge0, edge1, x) strictly satisfies edge0 < edge1.
const FRAGMENT_SHADER = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_pointer;
uniform float u_energy;
uniform float u_reveal;

void main() {
    vec2 uv = v_uv;
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
    vec2 ptr = vec2((u_pointer.x - 0.5) * aspect, (0.5 - u_pointer.y));

    float dist = length(p - ptr);
    float cursorInfluence = exp(-dist * 2.8);

    // Concentric liquid ripple when typing password or moving cursor
    float wavePhase = dist * 18.0 - u_time * 5.5;
    float typingRipple = sin(wavePhase) * exp(-dist * 2.6) * u_energy * 0.14;

    // Smooth fluid domain warping using layered trigonometric silk waves
    vec2 q = p * 2.4;
    q += (p - ptr) * (-0.38 * cursorInfluence) + typingRipple;

    float t = u_time * 0.55;
    for (int i = 1; i < 5; i++) {
        float fi = float(i);
        q.x += (0.42 / fi) * sin(fi * 2.3 * q.y + t * 1.15 + fi * 1.4);
        q.y += (0.42 / fi) * cos(fi * 2.1 * q.x - t * 0.95 + fi * 2.1);
    }

    float ribbon1 = 0.5 + 0.5 * sin(q.x * 1.6 + q.y * 1.3 + t * 0.7);
    float ribbon2 = 0.5 + 0.5 * cos(q.x * 1.2 - q.y * 1.8 - t * 0.5);
    float silk = smoothstep(0.15, 0.88, ribbon1 * 0.65 + ribbon2 * 0.45);

    // Sober Corporate Palette: Deep Midnight Navy, Sapphire Blue, Sober Cyan, Dark Royal Violet
    vec3 deepNavy   = vec3(0.024, 0.055, 0.145); // #060e25
    vec3 royalBlue  = vec3(0.086, 0.245, 0.635); // #163ea2
    vec3 darkViolet = vec3(0.245, 0.082, 0.495); // #3e157e
    vec3 soberCyan  = vec3(0.035, 0.615, 0.765); // #099dc3
    vec3 glowCyan   = vec3(0.220, 0.820, 0.940); // highlight on liquid crests

    vec3 col = mix(deepNavy, darkViolet, smoothstep(0.10, 0.90, ribbon2));
    col = mix(col, royalBlue, silk * 0.85);

    float cyanBand = smoothstep(0.42, 0.95, ribbon1 * ribbon2 * 1.65 + cursorInfluence * 0.35 + u_energy * 0.30);
    col = mix(col, soberCyan, cyanBand * 0.82);

    // Specular liquid crest highlight
    float specular = pow(clamp(ribbon1 * ribbon2 * 1.45, 0.0, 1.0), 3.0);
    col += glowCyan * specular * (0.28 + u_energy * 0.45 + cursorInfluence * 0.30);

    // Warm cyan-amber directional glow on the left border when "Ver contraseña" is active
    float leftBeam = exp(-uv.x * 3.0) * (1.0 - smoothstep(0.0, 0.65, abs(uv.y - 0.5)));
    col += vec3(0.10, 0.45, 0.62) * leftBeam * u_reveal * 0.65;

    // Strictly valid vignette (edge0 < edge1)
    float radial = length((uv - 0.5) * vec2(1.15, 1.05));
    float vig = 1.0 - smoothstep(0.25, 1.15, radial);
    col *= mix(0.70, 1.06, vig);

    gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        if (process.env.NODE_ENV !== "production") {
            console.warn("[LiquidMeshCanvas] Shader compile error:", gl.getShaderInfoLog(shader));
        }
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

export default function LiquidMeshCanvas({
    pointerX,
    pointerY,
    typingPulse,
    isPasswordFocused,
    showPassword,
}: LiquidMeshCanvasProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [paused, setPaused] = useState(false);
    const [webglReady, setWebglReady] = useState(false);
    const pausedRef = useRef(false);

    const targetRef = useRef({
        x: 0.5,
        y: 0.5,
        energy: 0.15,
        reveal: 0,
    });

    useEffect(() => {
        pausedRef.current = paused;
    }, [paused]);

    useEffect(() => {
        targetRef.current.x = pointerX;
        targetRef.current.y = pointerY;
    }, [pointerX, pointerY]);

    useEffect(() => {
        if (typingPulse > 0) {
            targetRef.current.energy = Math.min(1.5, targetRef.current.energy + 0.55);
        }
    }, [typingPulse]);

    useEffect(() => {
        targetRef.current.reveal = showPassword ? 1 : isPasswordFocused ? 0.35 : 0;
    }, [showPassword, isPasswordFocused]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
        if (!gl) {
            setWebglReady(false);
            return;
        }

        const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
        const prog = gl.createProgram();

        if (!vs || !fs || !prog) {
            setWebglReady(false);
            return;
        }

        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);

        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            setWebglReady(false);
            return;
        }

        setWebglReady(true);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW
        );

        const posLoc = gl.getAttribLocation(prog, "a_position");
        const timeLoc = gl.getUniformLocation(prog, "u_time");
        const resLoc = gl.getUniformLocation(prog, "u_resolution");
        const ptrLoc = gl.getUniformLocation(prog, "u_pointer");
        const energyLoc = gl.getUniformLocation(prog, "u_energy");
        const revealLoc = gl.getUniformLocation(prog, "u_reveal");

        const resize = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2) * 0.8;
            const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
            const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
                gl.viewport(0, 0, w, h);
            }
        };

        resize();
        window.addEventListener("resize", resize);

        const cur = { x: 0.5, y: 0.5, energy: 0.15, reveal: 0 };
        let elapsed = 0;
        let lastTs = performance.now();
        let rafId = 0;

        const renderFrame = (now: number) => {
            const dt = Math.min(0.05, (now - lastTs) / 1000);
            lastTs = now;

            resize();

            if (!pausedRef.current) {
                elapsed += dt * (1.0 + cur.energy * 1.1);
                cur.x += (targetRef.current.x - cur.x) * 0.07;
                cur.y += (targetRef.current.y - cur.y) * 0.07;
                targetRef.current.energy *= Math.pow(0.25, dt);
                cur.energy += (targetRef.current.energy - cur.energy) * 0.15;
                cur.reveal += (targetRef.current.reveal - cur.reveal) * 0.10;
            }

            gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            gl.uniform1f(timeLoc, elapsed);
            gl.uniform2f(resLoc, canvas.width, canvas.height);
            gl.uniform2f(ptrLoc, cur.x, cur.y);
            gl.uniform1f(energyLoc, cur.energy);
            gl.uniform1f(revealLoc, cur.reveal);

            gl.drawArrays(gl.TRIANGLES, 0, 6);
            rafId = requestAnimationFrame(renderFrame);
        };

        rafId = requestAnimationFrame(renderFrame);

        return () => {
            cancelAnimationFrame(rafId);
            window.removeEventListener("resize", resize);
            gl.deleteBuffer(buf);
            gl.deleteProgram(prog);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
        };
    }, []);

    return (
        <>
            {/* Capa de respaldo animada CSS (siempre garantiza fluidez visual aunque WebGL tarde o esté desactivado) */}
            <div aria-hidden="true" className="absolute inset-0 animate-liquid-fallback" />

            <canvas
                ref={canvasRef}
                aria-hidden="true"
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                    webglReady ? "opacity-100" : "opacity-0"
                }`}
            />

            {/* Control accesible de pausa/reanudación (WCAG 2.2.2) */}
            <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="absolute bottom-5 right-5 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/45 hover:bg-slate-950/65 text-slate-200/90 hover:text-white border border-white/15 backdrop-blur-md text-[11px] font-medium transition cursor-pointer"
            >
                {paused ? (
                    <>
                        <Play className="w-3 h-3" aria-hidden="true" />
                        Reanudar fondo
                    </>
                ) : (
                    <>
                        <Pause className="w-3 h-3" aria-hidden="true" />
                        Pausar fondo
                    </>
                )}
            </button>
        </>
    );
}
