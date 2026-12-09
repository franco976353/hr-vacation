"use client";

import * as React from "react";
import { DayPicker } from "react-day-picker";
import { ChevronLeft, ChevronRight } from "lucide-react";
import "react-day-picker/dist/style.css";
import { es } from "date-fns/locale";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

export function Calendar({
    className,
    classNames,
    showOutsideDays = true,
    ...props
}: CalendarProps) {
    return (
        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex justify-center">
            <DayPicker
                locale={es}
                showOutsideDays={showOutsideDays}
                className={className}
                classNames={{
                    months: "flex flex-col sm:flex-row gap-4",
                    month: "space-y-4",
                    caption: "flex justify-center pt-1 relative items-center text-slate-900",
                    caption_label: "text-sm font-semibold capitalize",
                    nav: "flex items-center gap-1",
                    nav_button:
                        "h-8 w-8 bg-white p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center rounded-lg border border-slate-200 transition",
                    nav_button_previous: "absolute left-1",
                    nav_button_next: "absolute right-1",
                    table: "w-full border-collapse space-y-1",
                    head_row: "flex",
                    head_cell: "text-slate-500 rounded-md w-9 font-medium text-xs",
                    row: "flex w-full mt-1.5",
                    cell: "text-center text-sm p-0 relative",
                    day: "h-9 w-9 p-0 font-normal text-slate-800 hover:bg-slate-100 rounded-lg transition-colors",
                    day_selected: "bg-blue-700 text-white hover:bg-blue-800 font-semibold",
                    day_today: "border border-blue-600 text-blue-700 font-semibold",
                    day_outside: "text-slate-300",
                    day_disabled: "text-slate-300 cursor-not-allowed",
                    day_range_middle: "bg-blue-50 text-blue-900 rounded-none",
                    day_range_start: "rounded-l-lg",
                    day_range_end: "rounded-r-lg",
                    day_hidden: "invisible",
                    ...classNames,
                }}
                components={{
                    Chevron: ({ orientation, ...chevronProps }) => {
                        const Icon = orientation === "left" ? ChevronLeft : ChevronRight;
                        return <Icon className="h-4 w-4 text-slate-600" {...chevronProps} />;
                    },
                }}
                {...props}
            />
        </div>
    );
}
