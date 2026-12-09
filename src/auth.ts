import NextAuth from 'next-auth';
import { authConfig } from './auth.config';
import { prisma } from "@/lib/prisma";
import Credentials from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';

function getLockoutDurationMs(failedAttempts: number): number {
    if (failedAttempts >= 12) return 60 * 60 * 1000; // 60 minutos
    if (failedAttempts >= 8) return 15 * 60 * 1000; // 15 minutos
    if (failedAttempts >= 5) return 5 * 60 * 1000; // 5 minutos
    return 0;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
    ...authConfig,
    session: {
        strategy: "jwt",
        maxAge: 8 * 60 * 60, // 8 horas
    },
    providers: [
        Credentials({
            name: 'Credentials',
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
            },
            async authorize(credentials) {
                if (
                    typeof credentials?.email !== "string" ||
                    typeof credentials?.password !== "string"
                ) {
                    return null;
                }

                const email = credentials.email.trim().toLowerCase();
                const password = credentials.password;

                // Límites defensivos contra payloads excesivos en bcrypt
                if (!email || email.length > 254 || !password || password.length > 128) {
                    return null;
                }

                const user = await prisma.user.findUnique({
                    where: { email },
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                        isActive: true,
                        password: true,
                        tokenVersion: true,
                        failedLoginAttempts: true,
                        lockoutUntil: true,
                    },
                });

                if (!user || !user.password || !user.isActive) {
                    console.warn("[SECURITY] Intento de login fallido", {
                        reason: !user ? "invalid_credentials" : "inactive_account",
                        timestamp: new Date().toISOString(),
                    });
                    return null;
                }

                // Bloqueo temporal progresivo por cuenta
                if (user.lockoutUntil && user.lockoutUntil > new Date()) {
                    console.warn("[SECURITY] Cuenta bloqueada temporalmente por intentos fallidos", {
                        userId: user.id,
                        timestamp: new Date().toISOString(),
                    });
                    return null;
                }

                const passwordsMatch = await bcrypt.compare(password, user.password);

                if (passwordsMatch) {
                    if (user.failedLoginAttempts > 0 || user.lockoutUntil) {
                        await prisma.user.update({
                            where: { id: user.id },
                            data: {
                                failedLoginAttempts: 0,
                                lockoutUntil: null,
                            },
                        });
                    }

                    return {
                        id: user.id,
                        name: user.name,
                        email: user.email,
                        role: user.role,
                        tokenVersion: user.tokenVersion,
                    };
                }

                // Incrementar intentos fallidos y aplicar bloqueo progresivo
                const nextFailed = user.failedLoginAttempts + 1;
                const lockMs = getLockoutDurationMs(nextFailed);

                await prisma.user.update({
                    where: { id: user.id },
                    data: {
                        failedLoginAttempts: nextFailed,
                        lockoutUntil: lockMs > 0 ? new Date(Date.now() + lockMs) : null,
                    },
                });

                console.warn("[SECURITY] Intento de login fallido", {
                    userId: user.id,
                    failedAttempts: nextFailed,
                    locked: lockMs > 0,
                    timestamp: new Date().toISOString(),
                });
                return null;
            },
        }),
    ],
});
