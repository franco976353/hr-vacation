import { strToU8, zipSync } from "fflate";

function escapeXml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function colLetter(index: number): string {
    let n = index + 1;
    let letters = "";
    while (n > 0) {
        const rem = (n - 1) % 26;
        letters = String.fromCharCode(65 + rem) + letters;
        n = Math.floor((n - 1) / 26);
    }
    return letters;
}

type CellInput = string | number | null;

function buildSheetXml(rows: CellInput[][], colWidths: number[]): string {
    const colsXml = colWidths
        .map(
            (w, idx) =>
                `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
        )
        .join("");

    const rowsXml = rows
        .map((row, rowIdx) => {
            const rNum = rowIdx + 1;
            const styleAttr = rowIdx === 0 ? ' s="1"' : "";
            const cellsXml = row
                .map((cell, colIdx) => {
                    if (cell === null || cell === "") return "";
                    const ref = `${colLetter(colIdx)}${rNum}`;
                    if (typeof cell === "number") {
                        return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`;
                    }
                    return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(cell)}</t></is></c>`;
                })
                .join("");
            return `<row r="${rNum}">${cellsXml}</row>`;
        })
        .join("");

    return (
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<cols>${colsXml}</cols>` +
        `<sheetData>${rowsXml}</sheetData>` +
        `</worksheet>`
    );
}

/**
 * Genera en memoria un archivo Excel (.xlsx) válido, limpio y SIN metadatos personales (sin docProps/core.xml).
 * Contiene 2 hojas:
 *  1) Alta_Personal: encabezados exactos + 2 filas de ejemplo
 *  2) Instrucciones: descripción y formato de cada columna
 */
export function buildEmployeeImportTemplateBuffer(): Buffer {
    const dataRows: CellInput[][] = [
        [
            "email",
            "nombre",
            "apellido",
            "cargo",
            "fecha_ingreso",
            "fecha_nacimiento",
            "dias_corridos",
            "dias_especiales",
            "rol",
        ],
        [
            "maria.gomez@empresa.com",
            "María",
            "Gómez",
            "Analista Comercial",
            "2022-03-15",
            "1994-08-20",
            14,
            5,
            "EMPLOYEE",
        ],
        [
            "carlos.perez@empresa.com",
            "Carlos",
            "Pérez",
            "Jefe de Operaciones",
            "2018-06-01",
            "1988-11-10",
            "",
            "",
            "EMPLOYEE",
        ],
    ];

    const instructionsRows: CellInput[][] = [
        ["Columna", "Obligatorio", "Formato / Valores", "Descripción"],
        ["email", "Sí", "correo@empresa.com", "Correo corporativo único del colaborador."],
        ["nombre", "Sí", "Texto (máx. 80)", "Nombre del colaborador."],
        ["apellido", "Sí", "Texto (máx. 80)", "Apellido del colaborador."],
        ["cargo", "Sí", "Texto (máx. 100)", "Puesto o cargo laboral."],
        ["fecha_ingreso", "Sí", "AAAA-MM-DD", "Fecha de ingreso (ej: 2022-03-15)."],
        ["fecha_nacimiento", "No", "AAAA-MM-DD", "Opcional. Fecha de nacimiento (ej: 1994-08-20)."],
        [
            "dias_corridos",
            "No",
            "Entero 0 a 365",
            "Si se deja vacío, se calcula automáticamente según antigüedad.",
        ],
        [
            "dias_especiales",
            "No",
            "Entero 0 a 365",
            "Si se deja vacío, se calcula automáticamente según antigüedad.",
        ],
        [
            "rol",
            "No",
            "EMPLOYEE o ADMIN",
            "Solo SUPER_ADMIN puede asignar ADMIN. Si importa un ADMIN, siempre se asigna EMPLOYEE.",
        ],
    ];

    const sheet1Xml = buildSheetXml(dataRows, [28, 16, 16, 24, 16, 18, 15, 16, 14]);
    const sheet2Xml = buildSheetXml(instructionsRows, [20, 14, 24, 58]);

    const contentTypesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `</Types>`;

    const rootRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`;

    const workbookXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets>` +
        `<sheet name="Alta_Personal" sheetId="1" r:id="rId1"/>` +
        `<sheet name="Instrucciones" sheetId="2" r:id="rId2"/>` +
        `</sheets>` +
        `</workbook>`;

    const workbookRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` +
        `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`;

    const stylesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<fonts count="2">` +
        `<font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
        `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
        `</fonts>` +
        `<fills count="3">` +
        `<fill><patternFill patternType="none"/></fill>` +
        `<fill><patternFill patternType="gray125"/></fill>` +
        `<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>` +
        `</fills>` +
        `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
        `<cellXfs count="2">` +
        `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
        `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
        `</cellXfs>` +
        `</styleSheet>`;

    const zipped = zipSync({
        "[Content_Types].xml": strToU8(contentTypesXml),
        "_rels/.rels": strToU8(rootRelsXml),
        "xl/workbook.xml": strToU8(workbookXml),
        "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
        "xl/styles.xml": strToU8(stylesXml),
        "xl/worksheets/sheet1.xml": strToU8(sheet1Xml),
        "xl/worksheets/sheet2.xml": strToU8(sheet2Xml),
    });

    return Buffer.from(zipped);
}
