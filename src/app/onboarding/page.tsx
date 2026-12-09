import { getCurrentUser } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import GlowButton from "@/components/ui/GlowButton";
import { redirect } from "next/navigation";
import { submitOnboarding } from "./actions";
import { CalendarCheck2 } from "lucide-react";

export default async function OnboardingPage() {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
        redirect("/");
    }

    const userRecord = await prisma.user.findUnique({
        where: { id: currentUser.id },
        select: {
            name: true,
            surname: true,
            position: true,
            join_date: true,
            organization: {
                select: { name: true },
            },
        },
    });

    if (userRecord?.join_date && userRecord?.position) {
        redirect("/dashboard");
    }

    return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 sm:p-10">
            <main className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
                <div className="mb-7">
                    <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center mb-4">
                        <CalendarCheck2 className="w-5 h-5 text-white" aria-hidden="true" />
                    </div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Completa tu perfil laboral
                    </h1>
                    <p className="text-slate-500 text-sm mt-1">
                        Con estos datos calcularemos tus saldos iniciales en{" "}
                        <strong className="text-slate-800">{userRecord?.organization?.name || "HR Vacation"}</strong>.
                    </p>
                </div>

                <form action={submitOnboarding} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nombre</label>
                            <input
                                type="text"
                                name="name"
                                required
                                maxLength={80}
                                defaultValue={userRecord?.name || ""}
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Apellido</label>
                            <input
                                type="text"
                                name="surname"
                                required
                                maxLength={80}
                                defaultValue={userRecord?.surname || ""}
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Cargo / Puesto</label>
                            <input
                                type="text"
                                name="position"
                                required
                                maxLength={100}
                                defaultValue={userRecord?.position || ""}
                                placeholder="Ej: Ejecutivo Comercial"
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Organización</label>
                            <input
                                type="text"
                                value={userRecord?.organization?.name || ""}
                                disabled
                                readOnly
                                className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-600 cursor-not-allowed"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha de Nacimiento</label>
                            <input
                                type="date"
                                name="birthday"
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha de Ingreso</label>
                            <input
                                type="month"
                                name="join_date"
                                required
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            />
                        </div>
                    </div>

                    <div className="pt-3">
                        <GlowButton type="submit" variant="primary" className="w-full py-2.5">
                            Guardar y continuar
                        </GlowButton>
                    </div>
                </form>
            </main>
        </div>
    );
}
