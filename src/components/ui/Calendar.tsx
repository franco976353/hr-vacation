"use client";

import * as React from "react";
import { DayPicker } from "react-day-picker";
import { ChevronLeft, ChevronRight } from "lucide-react";
import "react-day-picker/style.css";
import { es } from "date-fns/locale";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

export function Calendar({
    className = "",
    showOutsideDays = true,
    ...props
}: CalendarProps) {
    return (
        <div className="p-6 bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex justify-center">
            <DayPicker
                locale={es}
                showOutsideDays={showOutsideDays}
                className={className}
                components={{
                    Chevron: ({ orientation }) =>
                        orientation === "left" ? (
                            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        ) : (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        ),
                }}
                {...props}
            />
        </div>
    );
}
