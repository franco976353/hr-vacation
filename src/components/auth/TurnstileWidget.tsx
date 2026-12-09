"use client";

import { useEffect, useRef, useState } from "react";

declare global {
    interface Window {
        turnstile?: {
            render: (
                container: HTMLElement,
                options: {
                    sitekey: string;
                    theme?: "dark" | "light" | "auto";
                    callback: (token: string) => void;
                    "expired-callback"?: () => void;
                    "error-callback"?: () => void;
                }
            ) => string;
            remove: (widgetId: string) => void;
        };
    }
}

export default function TurnstileWidget() {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    const containerRef = useRef<HTMLDivElement>(null);
    const [token, setToken] = useState("");

    useEffect(() => {
        if (!siteKey || !containerRef.current) return;

        let widgetId: string | null = null;
        let cancelled = false;

        const renderWidget = () => {
            if (cancelled || !containerRef.current || !window.turnstile) return;
            widgetId = window.turnstile.render(containerRef.current, {
                sitekey: siteKey,
                theme: "light",
                callback: (t: string) => setToken(t),
                "expired-callback": () => setToken(""),
                "error-callback": () => setToken(""),
            });
        };

        const existingScript = document.querySelector<HTMLScriptElement>(
            'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
        );

        if (window.turnstile) {
            renderWidget();
        } else if (existingScript) {
            existingScript.addEventListener("load", renderWidget);
        } else {
            const script = document.createElement("script");
            script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
            script.async = true;
            script.defer = true;
            script.addEventListener("load", renderWidget);
            document.head.appendChild(script);
        }

        return () => {
            cancelled = true;
            if (widgetId && window.turnstile) {
                try {
                    window.turnstile.remove(widgetId);
                } catch {
                    // noop
                }
            }
        };
    }, [siteKey]);

    if (!siteKey) return null;

    return (
        <div className="flex flex-col items-center my-2">
            <div ref={containerRef} />
            <input type="hidden" name="cf-turnstile-response" value={token} />
        </div>
    );
}
