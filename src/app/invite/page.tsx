import crypto from "crypto";
import Link from "next/link";
import { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import AcceptInviteForm from "@/components/auth/AcceptInviteForm";
import { AlertTriangle } from "lucide-react";

export const metadata: Metadata = {
    title: "Aceptar Invitación · HR Vacation",
};

export default async function InvitePage({
    searchParams,
}: {
    searchParams: Promise<{ token?: string }>;
}) {
    const { token } = await searchParams;

    let invitation: {
        email: string;
        role: string;
        presetName: string | null;
        presetSurname: string | null;
        organization: { name: string };
    } | null = null;

    if (token && /^[a-f0-9]{64}$/i.test(token.trim())) {
        const tokenHash = crypto.createHash("sha256").update(token.trim()).digest("hex");
        invitation = await prisma.invitation.findFirst({
            where: {
                tokenHash,
                usedAt: null,
                revokedAt: null,
                expiresAt: { gt: new Date() },
            },
            select: {
                email: true,
                role: true,
                presetName: true,
                presetSurname: true,
                organization: {
                    select: { name: true },
                },
            },
        });
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
            <div className="w-full max-w-md">
                {invitation && token ? (
                    <AcceptInviteForm
                        token={token.trim()}
                        email={invitation.email}
                        organizationName={invitation.organization.name}
                        role={invitation.role}
                        presetName={invitation.presetName ?? ""}
                        presetSurname={invitation.presetSurname ?? ""}
                    />
                ) : (
                    <div className="w-full rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
                        <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto mb-4">
                            <AlertTriangle className="w-5 h-5 text-rose-600" aria-hidden="true" />
                        </div>
                        <h1 className="text-xl font-semibold text-slate-900 mb-2">
                            Invitación no válida
                        </h1>
                        <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                            Este enlace es inválido, ya fue utilizado, fue revocado o expiró. Solicita una nueva invitación a tu administrador.
                        </p>
                        <Link
                            href="/"
                            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition"
                        >
                            Volver al inicio de sesión
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
}
