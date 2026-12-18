"use client";

import { useState } from "react";
import { CalendarCheck2 } from "lucide-react";
import LoginForm from "@/components/auth/LoginForm";
import LiquidMeshCanvas from "@/components/auth/LiquidMeshCanvas";
import PasswordGuardianEyes from "@/components/auth/PasswordGuardianEyes";

export default function LoginExperience() {
    const [pointer, setPointer] = useState({ x: 0.5, y: 0.5 });
    const [isEmailFocused, setIsEmailFocused] = useState(false);
    const [emailLength, setEmailLength] = useState(0);
    const [isPasswordFocused, setIsPasswordFocused] = useState(false);
    const [passwordLength, setPasswordLength] = useState(0);
    const [typingPulse, setTypingPulse] = useState(0);
    const [showPassword, setShowPassword] = useState(false);

    function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
        const { clientX, clientY, currentTarget } = e;
        const rect = currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            setPointer({
                x: (clientX - rect.left) / rect.width,
                y: (clientY - rect.top) / rect.height,
            });
        }
    }

    function handlePasswordTyping(length: number) {
        setPasswordLength(length);
        setTypingPulse((p) => p + 1);
    }

    function handleToggleShowPassword() {
        setShowPassword((prev) => !prev);
    }

    return (
        <div
            onMouseMove={handleMouseMove}
            className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-app-mesh text-slate-900"
        >
            {/* LADO IZQUIERDO: Formulario minimalista con Glassmorphism */}
            <main className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 xl:p-14 relative z-10">
                <header className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-700 to-cyan-700 flex items-center justify-center shadow-sm">
                            <CalendarCheck2 className="w-5 h-5 text-white" aria-hidden="true" />
                        </div>
                        <div>
                            <span className="block text-sm font-semibold tracking-tight text-slate-900 leading-none">
                                HR Vacation
                            </span>
                            <span className="block text-[11px] font-medium text-slate-500 mt-0.5">
                                Gestor de vacaciones
                            </span>
                        </div>
                    </div>
                </header>

                <div className="w-full max-w-md mx-auto my-auto py-8">
                    <LoginForm
                        showPassword={showPassword}
                        onToggleShowPassword={handleToggleShowPassword}
                        onEmailFocusChange={setIsEmailFocused}
                        onEmailLengthChange={setEmailLength}
                        onPasswordFocusChange={setIsPasswordFocused}
                        onPasswordTyping={handlePasswordTyping}
                        mobileHeaderSlot={
                            <div className="lg:hidden">
                                <PasswordGuardianEyes
                                    compact
                                    pointerX={pointer.x}
                                    pointerY={pointer.y}
                                    isEmailFocused={isEmailFocused}
                                    emailLength={emailLength}
                                    isPasswordFocused={isPasswordFocused}
                                    passwordLength={passwordLength}
                                    typingPulse={typingPulse}
                                    showPassword={showPassword}
                                />
                            </div>
                        }
                    />
                </div>

                <footer className="text-center lg:text-left text-xs text-slate-500">
                    &copy; Desarrollado por Franco Morelli Software Solutions 2026
                </footer>
            </main>

            {/* LADO DERECHO: Escenario interactivo Liquid Mesh Shader + Ojos Guardianes */}
            <aside
                aria-label="Panel visual interactivo de seguridad"
                className="hidden lg:flex lg:col-span-7 relative overflow-hidden items-center justify-center p-12 bg-[#050c20] m-3 ml-0 rounded-[2rem] shadow-2xl border border-slate-900/15"
            >
                <LiquidMeshCanvas
                    pointerX={pointer.x}
                    pointerY={pointer.y}
                    typingPulse={typingPulse}
                    isPasswordFocused={isPasswordFocused}
                    showPassword={showPassword}
                />

                {/* Sutil malla arquitectónica sobre el fluido */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-[0.07]"
                    style={{
                        backgroundImage: "radial-gradient(#e2e8f0 1px, transparent 1px)",
                        backgroundSize: "28px 28px",
                    }}
                />

                <PasswordGuardianEyes
                    pointerX={pointer.x}
                    pointerY={pointer.y}
                    isEmailFocused={isEmailFocused}
                    emailLength={emailLength}
                    isPasswordFocused={isPasswordFocused}
                    passwordLength={passwordLength}
                    typingPulse={typingPulse}
                    showPassword={showPassword}
                />
            </aside>
        </div>
    );
}
