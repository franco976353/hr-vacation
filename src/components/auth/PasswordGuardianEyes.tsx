"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";

interface PasswordGuardianEyesProps {
    pointerX: number; // 0..1
    pointerY: number; // 0..1
    isEmailFocused: boolean;
    emailLength: number;
    isPasswordFocused: boolean;
    passwordLength: number;
    typingPulse: number;
    showPassword: boolean;
    compact?: boolean;
}

/**
 * Núcleo interactivo "Guardian Eyes" en Glassmorphism (sin desmontar el DOM al tipear
 * para conservar todas las transiciones fluidas de párpados, cejas y pupilas):
 * 1. Reposo / Email: levitación suave, parpadeo natural y mirada viva siguiendo cursor o lectura del email.
 * 2. Escribiendo contraseña (oculta): párpados se cierran con suavidad + rebote elástico y ondas por cada tecla.
 * 3. Ver contraseña activo (showPassword=true): párpados se abren, el visor se inclina hacia el formulario
 *    y ambas pupilas miran directamente al campo de contraseña escaneando lo escrito.
 * 4. Ocultar contraseña (showPassword=false): las pupilas regresan y los ojos se cierran con confirmación privada.
 */
export default function PasswordGuardianEyes({
    pointerX,
    pointerY,
    isEmailFocused,
    emailLength,
    isPasswordFocused,
    passwordLength,
    typingPulse,
    showPassword,
    compact = false,
}: PasswordGuardianEyesProps) {
    const [blinking, setBlinking] = useState(false);
    const [justClosedPrivacy, setJustClosedPrivacy] = useState(false);
    const [typingBeat, setTypingBeat] = useState(false);
    const [idleLook, setIdleLook] = useState({ x: 0, y: 0 });

    // Detectar cuando el usuario oculta la contraseña para animar el cierre protector de ojos
    const prevShowRef = useState(() => ({ value: showPassword }))[0];
    useEffect(() => {
        if (prevShowRef.value && !showPassword) {
            setJustClosedPrivacy(true);
            const t = setTimeout(() => setJustClosedPrivacy(false), 1600);
            prevShowRef.value = showPassword;
            return () => clearTimeout(t);
        }
        if (showPassword) {
            setJustClosedPrivacy(false);
        }
        prevShowRef.value = showPassword;
    }, [showPassword, prevShowRef]);

    // Pulso elástico en cada tecla presionada dentro de contraseña (sin desmontar el componente)
    useEffect(() => {
        if (typingPulse === 0) return;
        setTypingBeat(true);
        const t = setTimeout(() => setTypingBeat(false), 140);
        return () => clearTimeout(t);
    }, [typingPulse]);

    // Parpadeo natural y micro-movimiento ocular autónomo en estado reposo
    useEffect(() => {
        const blinkTimer = setInterval(() => {
            setBlinking(true);
            setTimeout(() => setBlinking(false), 160);
        }, 3600);

        const glanceTimer = setInterval(() => {
            setIdleLook({
                x: (Math.random() - 0.5) * 7,
                y: (Math.random() - 0.5) * 4,
            });
        }, 2600);

        return () => {
            clearInterval(blinkTimer);
            clearInterval(glanceTimer);
        };
    }, []);

    const eyesClosed = !showPassword && (isPasswordFocused || justClosedPrivacy);

    // Dirección de mirada de las pupilas
    const cursorMoved = Math.abs(pointerX - 0.5) > 0.01 || Math.abs(pointerY - 0.5) > 0.01;
    let pupilX = cursorMoved ? (pointerX - 0.5) * 18 : idleLook.x;
    let pupilY = cursorMoved ? (pointerY - 0.5) * 12 : idleLook.y;

    if (showPassword) {
        // Mirar directamente hacia el panel izquierdo donde está el campo de contraseña
        const scanOffset = Math.min(passwordLength, 22) * 0.25 - 2.5;
        if (compact) {
            pupilX = scanOffset * 1.4;
            pupilY = 8;
        } else {
            pupilX = -14 + scanOffset * 0.45;
            pupilY = 2 + (typingBeat ? -1.5 : 0.5);
        }
    } else if (isEmailFocused) {
        const readShift = Math.min(emailLength, 26) * 0.28 - 3.5;
        pupilX = compact ? readShift : -10 + readShift * 0.4;
        pupilY = compact ? 6 : -2.5;
    }

    // Estado textual e icono vivo
    let statusText = "Guardián activo · Conexión cifrada";
    let StatusIcon = ShieldCheck;
    let statusBadgeStyle = "bg-cyan-400/15 text-cyan-100 border-cyan-300/35";

    if (showPassword) {
        statusText = "Contraseña visible · Mirando el panel";
        StatusIcon = Eye;
        statusBadgeStyle = "bg-amber-400/20 text-amber-100 border-amber-300/45";
    } else if (isPasswordFocused) {
        statusText =
            passwordLength > 0
                ? `Escribiendo contraseña · Ojos cerrados (${passwordLength})`
                : "Campo de contraseña · Ojos cerrados";
        StatusIcon = EyeOff;
        statusBadgeStyle = "bg-emerald-400/20 text-emerald-100 border-emerald-300/40";
    } else if (justClosedPrivacy) {
        statusText = "Contraseña oculta · Ojos cerrados";
        StatusIcon = Lock;
        statusBadgeStyle = "bg-emerald-400/20 text-emerald-100 border-emerald-300/40";
    }

    const cadenceBars = [0, 1, 2, 3, 4];

    if (compact) {
        return (
            <div className="relative overflow-hidden rounded-2xl p-4 mb-5 animate-liquid-fallback text-white border border-slate-900/15 shadow-md">
                <div className="flex items-center justify-between gap-3">
                    <div
                        className="relative flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white/12 border border-white/25 backdrop-blur-md transition-transform duration-150"
                        style={{
                            transform: typingBeat ? "translateY(2px) scale(0.97)" : "translateY(0) scale(1)",
                        }}
                    >
                        {[0, 1].map((eyeIdx) => (
                            <div
                                key={eyeIdx}
                                className="relative w-8 h-8 rounded-full bg-slate-950/85 border border-cyan-300/40 flex items-center justify-center overflow-hidden"
                            >
                                <div
                                    className="transition-all duration-200 ease-out flex items-center justify-center"
                                    style={{
                                        opacity: eyesClosed || blinking ? 0 : 1,
                                        transform: `translate(${pupilX}px, ${pupilY}px) scale(${
                                            showPassword ? 1.15 : 1
                                        })`,
                                    }}
                                >
                                    <div className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-blue-500 via-cyan-300 to-white flex items-center justify-center">
                                        <div className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                                    </div>
                                </div>

                                <div
                                    aria-hidden="true"
                                    className="absolute inset-0 bg-slate-950 transition-transform duration-250 ease-out flex items-center justify-center"
                                    style={{
                                        transform:
                                            eyesClosed || blinking ? "translateY(0%)" : "translateY(-105%)",
                                    }}
                                >
                                    <svg viewBox="0 0 32 32" className="w-6 h-6">
                                        <path
                                            d="M 5 15 Q 16 23 27 15"
                                            fill="none"
                                            stroke="#67e8f9"
                                            strokeWidth="2.5"
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="flex-1 min-w-0">
                        <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${statusBadgeStyle}`}
                        >
                            <StatusIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{statusText}</span>
                        </span>
                    </div>
                </div>
            </div>
        );
    }

    // Inclinación expresiva del visor: se asoma hacia la izquierda cuando "Ver contraseña" está activo,
    // y hace un rebote suave con cada tecla escrita
    const visorTransform = showPassword
        ? `translateX(-10px) translateY(${typingBeat ? "3px" : "0px"}) rotate(-3deg) scale(${typingBeat ? 0.985 : 1.02})`
        : typingBeat
          ? "translateY(4px) scale(0.975)"
          : "translateX(0px) translateY(0px) rotate(0deg) scale(1)";

    return (
        <div className="relative z-10 flex flex-col items-center text-center max-w-md mx-auto px-6 select-none">
            {/* Haz de mirada hacia el panel izquierdo cuando "Ver contraseña" está activo */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-32 top-8 w-56 h-36 rounded-full bg-gradient-to-r from-amber-300/25 via-cyan-300/15 to-transparent blur-2xl transition-opacity duration-300"
                style={{ opacity: showPassword ? 1 : 0 }}
            />

            {/* Contenedor con levitación continua suave */}
            <div className="animate-guardian-float relative mb-8 flex items-center justify-center">
                {/* Onda expansiva en cada tecla de contraseña */}
                {typingPulse > 0 && (
                    <span
                        key={typingPulse}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[2.4rem] border-2 border-cyan-300/55 animate-guardian-ripple"
                    />
                )}

                <div
                    className={`relative px-10 py-8 rounded-[2.4rem] bg-white/[0.12] backdrop-blur-2xl border border-white/30 shadow-[0_24px_60px_rgba(4,9,26,0.55),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-200 ease-out ${
                        showPassword
                            ? "ring-2 ring-amber-300/55"
                            : eyesClosed
                              ? "ring-2 ring-emerald-300/40"
                              : ""
                    }`}
                    style={{ transform: visorTransform }}
                >
                    {/* Cejas animadas */}
                    <div className="flex items-center justify-center gap-10 mb-2.5">
                        {[0, 1].map((idx) => (
                            <span
                                key={idx}
                                aria-hidden="true"
                                className="block w-12 h-1.5 rounded-full bg-cyan-100/85 transition-all duration-300 ease-out"
                                style={{
                                    transform: showPassword
                                        ? `translateY(-4px) rotate(${idx === 0 ? "-8deg" : "8deg"})`
                                        : eyesClosed
                                          ? `translateY(3px) rotate(${idx === 0 ? "7deg" : "-7deg"})`
                                          : `translateY(${typingBeat ? "1px" : "0px"})`,
                                }}
                            />
                        ))}
                    </div>

                    {/* Par de Ojos Expresivos */}
                    <div className="flex items-center justify-center gap-6">
                        {[0, 1].map((eyeIdx) => (
                            <div
                                key={eyeIdx}
                                className="relative w-[4.5rem] h-[4.5rem] rounded-full bg-slate-950/85 border border-white/25 shadow-[inset_0_5px_16px_rgba(0,0,0,0.85),0_0_28px_rgba(6,182,212,0.22)] flex items-center justify-center overflow-hidden"
                            >
                                {/* Iris + Pupila + Brillo especular */}
                                <div
                                    className="transition-transform duration-200 ease-out flex items-center justify-center"
                                    style={{
                                        transform: `translate(${pupilX}px, ${pupilY}px) scale(${
                                            showPassword ? 1.16 : 1
                                        })`,
                                    }}
                                >
                                    <div
                                        className={`w-9 h-9 rounded-full flex items-center justify-center relative transition-colors duration-300 ${
                                            showPassword
                                                ? "bg-gradient-to-tr from-amber-500 via-cyan-300 to-white shadow-[0_0_22px_rgba(251,191,36,0.65)]"
                                                : "bg-gradient-to-tr from-blue-600 via-cyan-400 to-cyan-100 shadow-[0_0_22px_rgba(34,211,238,0.75)]"
                                        }`}
                                    >
                                        <div className="w-4 h-4 rounded-full bg-slate-950" />
                                        <span className="absolute top-1.5 right-2 w-2.5 h-2.5 rounded-full bg-white" />
                                    </div>
                                </div>

                                {/* Párpado móvil con transición suave de cierre/apertura */}
                                <div
                                    aria-hidden="true"
                                    className="absolute inset-0 bg-gradient-to-b from-[#0b1736] via-[#070f26] to-[#0d1b3e] transition-transform duration-300 ease-out flex items-center justify-center"
                                    style={{
                                        transform:
                                            eyesClosed || blinking ? "translateY(0%)" : "translateY(-104%)",
                                    }}
                                >
                                    <svg viewBox="0 0 64 64" className="w-13 h-13">
                                        <path
                                            d="M 11 29 Q 32 45 53 29"
                                            fill="none"
                                            stroke="#67e8f9"
                                            strokeWidth="3.4"
                                            strokeLinecap="round"
                                        />
                                        <path
                                            d="M 19 37 L 15 43 M 32 40 L 32 47 M 45 37 L 49 43"
                                            fill="none"
                                            stroke="rgba(103, 232, 249, 0.75)"
                                            strokeWidth="2.4"
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Ecualizador vivo de escritura de contraseña */}
                    <div className="mt-5 h-5 flex items-center justify-center gap-1.5">
                        {cadenceBars.map((bar) => {
                            const active = isPasswordFocused && passwordLength > 0;
                            const waveHeight = active
                                ? 6 + ((typingPulse + bar * 2) % 4) * 4
                                : 4;
                            return (
                                <span
                                    key={bar}
                                    aria-hidden="true"
                                    className={`w-1.5 rounded-full transition-all duration-150 ${
                                        showPassword
                                            ? "bg-amber-300"
                                            : active
                                              ? "bg-cyan-300"
                                              : "bg-white/30"
                                    }`}
                                    style={{ height: `${waveHeight}px` }}
                                />
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Píldora de estado reactiva */}
            <div
                aria-live="polite"
                className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium border backdrop-blur-md transition-all duration-300 mb-6 shadow-sm ${statusBadgeStyle}`}
            >
                <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{statusText}</span>
            </div>

            {/* Tarjeta informativa Glassmorphism ejecutiva */}
            <div className="w-full rounded-3xl bg-white/[0.10] backdrop-blur-2xl border border-white/25 p-7 shadow-[0_20px_50px_rgba(4,9,26,0.42),inset_0_1px_0_rgba(255,255,255,0.32)] text-left">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-cyan-300 mb-2">
                    Gestor de vacaciones
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-white leading-snug mb-3">
                    Planificación corporativa clara, ágil y confiable.
                </h2>
                <p className="text-sm text-slate-100/85 leading-relaxed">
                    Centraliza solicitudes, saldos por antigüedad y calendarios de equipo bajo un entorno empresarial con control de acceso por invitación.
                </p>
            </div>
        </div>
    );
}
