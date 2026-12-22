import { NextResponse } from "next/server";

export async function GET(request: Request) {
    const target = new URL("/?session_expired=1", request.url);
    const response = NextResponse.redirect(target, { status: 302 });
    const isProduction = process.env.NODE_ENV === "production";

    response.cookies.set("authjs.session-token", "", {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        maxAge: 0,
    });

    response.cookies.set("__Secure-authjs.session-token", "", {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        secure: isProduction || target.protocol === "https:",
        maxAge: 0,
    });

    return response;
}
