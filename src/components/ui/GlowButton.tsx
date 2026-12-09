"use client";

import React from "react";
import "./GlowButton.css";

interface GlowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    children: React.ReactNode;
    variant?: "dark" | "primary" | "secondary";
}

export default function GlowButton({
    children,
    className = "",
    variant = "dark",
    ...props
}: GlowButtonProps) {
    const variantClass =
        variant === "primary"
            ? "glow-button-primary"
            : variant === "secondary"
              ? "glow-button-secondary"
              : "";

    return (
        <button className={`glow-button ${variantClass} ${className}`} {...props}>
            <span className="glow-button-content">{children}</span>
        </button>
    );
}
