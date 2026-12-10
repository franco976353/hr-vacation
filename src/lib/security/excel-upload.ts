import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { unzipSync } from "fflate";
import { scanBufferForMalware } from "./malware-scanner";

export const MAX_EXCEL_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB comprimido
export const MAX_UNCOMPRESSED_BYTES = 15 * 1024 * 1024; // 15 MB descomprimido (anti zip-bomb)
export const MAX_ZIP_ENTRIES = 120;
export const MAX_IMPORT_ROWS = 500;

// Firma binaria real (magic bytes) de contenedores OOXML (.xlsx = ZIP Local File Header PK\x03\x04)
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
// Firma OLE2 (.xls binario antiguo con alto riesgo de macros VBA)
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];

const FORBIDDEN_ENTRY_PATTERNS = [
    /vbaproject/i,
    /\.bin$/i,
    /\.exe$/i,
    /\.dll$/i,
    /\.js$/i,
    /\.vbs$/i,
    /\.ps1$/i,
    /\.bat$/i,
    /\.cmd$/i,
    /activex/i,
    /oleobject/i,
    /^xl\/embeddings\//i,
    /^xl\/externallinks\//i,
];

export interface ValidatedExcelUpload {
    quarantinePath: string;
    quarantineId: string;
    scanEngine: "clamav" | "static-only";
    cleanup: () => Promise<void>;
}

function hasMagicBytes(buf: Buffer, sig: number[]): boolean {
    if (buf.length < sig.length) return false;
    return sig.every((byte, idx) => buf[idx] === byte);
}

function getQuarantineDir(): string {
    const customDir = process.env.UPLOAD_QUARANTINE_DIR?.trim();
    if (customDir) {
        return path.resolve(customDir);
    }
    return path.join(os.tmpdir(), "hr-vacation-quarantine");
}

/**
 * Valida estrictamente un archivo Excel (.xlsx) subido:
 * 1. Límite de tamaño (2 MB) y extensión whitelist (.xlsx)
 * 2. Firma binaria real (magic bytes PK\x03\x04; rechaza OLE2/.xls y otros formatos)
 * 3. Inspección OOXML anti zip-bomb, anti path-traversal, anti macros (vbaProject) y anti XXE
 * 4. Escaneo anti-malware (ClamAV zINSTREAM cuando está configurado o exigido)
 * 5. Almacenamiento temporal aislado fuera de public/ con nombre UUID y sin permisos de ejecución
 */
export async function validateAndQuarantineXlsx(file: File): Promise<ValidatedExcelUpload> {
    if (!file || typeof file.arrayBuffer !== "function") {
        throw new Error("No se recibió ningún archivo válido.");
    }

    if (file.size === 0) {
        throw new Error("El archivo está vacío.");
    }

    if (file.size > MAX_EXCEL_UPLOAD_BYTES) {
        throw new Error("El archivo supera el límite máximo permitido de 2 MB.");
    }

    const originalName = (file.name || "").trim().toLowerCase();
    if (!originalName.endsWith(".xlsx")) {
        throw new Error("Solo se permiten archivos Excel modernos en formato .xlsx (sin macros).");
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (hasMagicBytes(buffer, OLE2_MAGIC)) {
        throw new Error("El formato antiguo .xls no está permitido por seguridad. Guarda el archivo como .xlsx.");
    }

    if (!hasMagicBytes(buffer, ZIP_MAGIC)) {
        throw new Error("La firma binaria del archivo no corresponde a un archivo .xlsx válido.");
    }

    // Inspección estructural del paquete OOXML con límites anti Zip-Bomb
    let entryCount = 0;
    let totalUncompressed = 0;
    let unzipped: Record<string, Uint8Array>;

    try {
        unzipped = unzipSync(new Uint8Array(buffer), {
            filter(entry) {
                entryCount += 1;
                if (entryCount > MAX_ZIP_ENTRIES) {
                    throw new Error("ZIP_LIMIT_EXCEEDED");
                }
                if (entry.originalSize > MAX_UNCOMPRESSED_BYTES) {
                    throw new Error("ZIP_BOMB_DETECTED");
                }
                totalUncompressed += entry.originalSize;
                if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
                    throw new Error("ZIP_BOMB_DETECTED");
                }
                return true;
            },
        });
    } catch (err) {
        if (err instanceof Error && (err.message === "ZIP_BOMB_DETECTED" || err.message === "ZIP_LIMIT_EXCEEDED")) {
            throw new Error("El archivo Excel excede los límites de seguridad de descompresión.");
        }
        throw new Error("El archivo no es un paquete Excel .xlsx válido o está dañado.");
    }

    const entryNames = Object.keys(unzipped);
    if (!entryNames.includes("[Content_Types].xml") || !entryNames.includes("xl/workbook.xml")) {
        throw new Error("El archivo no contiene una estructura válida de libro Excel (.xlsx).");
    }

    for (const entryName of entryNames) {
        // Bloquear Zip Slip / path traversal
        if (entryName.includes("..") || entryName.startsWith("/") || entryName.includes("\\")) {
            throw new Error("El archivo contiene rutas internas no permitidas.");
        }

        // Bloquear macros VBA, objetos OLE, enlaces externos o binarios embebidos
        if (FORBIDDEN_ENTRY_PATTERNS.some((pattern) => pattern.test(entryName))) {
            throw new Error("El archivo contiene macros o contenido activo no permitido.");
        }

        // Protección contra XXE en componentes XML
        if (entryName.endsWith(".xml") || entryName.endsWith(".rels")) {
            const xmlPreview = Buffer.from(unzipped[entryName]).toString("utf8");
            if (/<!\s*DOCTYPE/i.test(xmlPreview) || /<!\s*ENTITY/i.test(xmlPreview)) {
                throw new Error("El archivo contiene declaraciones XML externas no permitidas.");
            }
        }
    }

    // Escaneo anti-malware (ClamAV zINSTREAM si está configurado)
    const scanResult = await scanBufferForMalware(buffer);
    if (!scanResult.clean) {
        throw new Error(scanResult.error || "El archivo fue bloqueado por seguridad.");
    }

    // Guardar en directorio aislado de cuarentena fuera de public/ con nombre UUID aleatorio (modo 0600)
    const quarantineDir = getQuarantineDir();
    await fs.mkdir(quarantineDir, { recursive: true, mode: 0o700 });

    const quarantineId = crypto.randomUUID();
    const quarantinePath = path.join(quarantineDir, `${quarantineId}.xlsx`);

    await fs.writeFile(quarantinePath, buffer, { mode: 0o600 });

    return {
        quarantinePath,
        quarantineId,
        scanEngine: scanResult.engine,
        cleanup: async () => {
            try {
                await fs.unlink(quarantinePath);
            } catch {
                // El archivo temporal ya fue eliminado
            }
        },
    };
}
