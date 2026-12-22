import type { NextAuthConfig } from 'next-auth';

// Rutas públicas que no requieren autenticación
export const publicRoutes = [
    '/',
    '/register',
    '/invite',
    '/forgot-password',
    '/reset-password',
];

const isProduction = process.env.NODE_ENV === 'production';

export const authConfig = {
    providers: [], // Los providers se agregan en auth.ts para evitar problemas con bcryptjs en Edge runtime
    session: {
        strategy: 'jwt',
        maxAge: 8 * 60 * 60, // 8 horas de sesión activa
    },
    cookies: {
        sessionToken: {
            name: isProduction ? '__Secure-authjs.session-token' : 'authjs.session-token',
            options: {
                httpOnly: true,
                sameSite: 'strict',
                path: '/',
                secure: isProduction,
            },
        },
    },
    callbacks: {
        authorized({ auth, request }) {
            const { nextUrl } = request;
            const isLoggedIn = !!auth?.user;
            const pathname = nextUrl.pathname;
            const isPublicRoute = publicRoutes.includes(pathname);

            if (isPublicRoute) {
                // Nunca interceptar POST / Server Actions (ej. loginAction) ni redirecciones de limpieza de sesión expirada
                const isNavigationGet =
                    request.method === 'GET' &&
                    !request.headers.get('next-action') &&
                    !nextUrl.searchParams.has('session_expired');

                if (isLoggedIn && pathname === '/' && isNavigationGet) {
                    return Response.redirect(new URL('/dashboard', nextUrl));
                }
                return true;
            }

            if (!isLoggedIn) {
                return false;
            }

            // Protección en profundidad para rutas /admin en proxy/middleware
            const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
            if (isAdminRoute) {
                const role = (auth?.user as { role?: string } | undefined)?.role;
                if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
                    return Response.redirect(new URL('/dashboard', nextUrl));
                }
            }

            return true;
        },
        async session({ session, token }) {
            if (session.user && token?.sub) {
                session.user.id = token.sub;
            }
            if (session.user && typeof token?.role === 'string') {
                (session.user as { role?: string }).role = token.role;
            }
            if (session.user && typeof token?.tokenVersion === 'number') {
                (session.user as { tokenVersion?: number }).tokenVersion = token.tokenVersion;
            }
            return session;
        },
        async jwt({ token, user }) {
            if (user) {
                token.role = (user as { role?: string }).role;
                token.id = user.id;
                token.tokenVersion = (user as { tokenVersion?: number }).tokenVersion ?? 0;
            }
            return token;
        },
    },
    pages: {
        signIn: '/',
        error: '/',
    },
} satisfies NextAuthConfig;
