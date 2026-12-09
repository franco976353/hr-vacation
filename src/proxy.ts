import NextAuth from 'next-auth';
import { authConfig } from './auth.config';

// Next.js 16 proxy convention usando SOLO configuración compatible con Edge
const authProxy = NextAuth(authConfig).auth;

export const proxy = authProxy;
export default authProxy;

export const config = {
    matcher: ['/((?!api|_next/static|_next/image|.*\\.png$).*)'],
};
