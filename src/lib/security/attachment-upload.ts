import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { scanBufferForMalware } from "./malware-scanner";

/**
 * Subida segura de comprobantes / certificados para Licencias Especiales (PDF, PNG, JPEG):
 * - Nunca confía en la extensión ni en el Content-Type enviado por el navegador.
 * - Valida la firma binaria real (magic bytes) y estructura interna del formato.
 * - Bloquea PDFs con contenido activo o ejecutable (/JS, /JavaScript, /Launch, /EmbeddedFiles, /OpenAction, /AA, /XFA).
 * - Elimina metadatos EXIF/XMP/IPTC/comentarios en imágenes JPEG y PNG.
 * - Aísla temporalmente en cuarentena fuera de public/ con nombre UUID aleatorio y permisos 0600,
 *   ejecuta el hook anti-malware (ClamAV zINSTREAM) y limpia el archivo temporal en finally.
 */
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB
const MIN_ATTACHMENT_BYTES = 64;

export type AllowedAttachmentMime = "application/pdf" | "image/png" | "image/jpeg";

export interface ValidatedAttachment {
    storageUuid: string;
    originalName: string;
    mimeType: AllowedAttachmentMime;
    sizeBytes: number;
    sha256Hash: string;
    scanEngine: "clamav" | "static-only";
    cleanBuffer: Buffer;
}

export type AttachmentValidationOutcome =
    | { ok: true; attachment: ValidatedAttachment }
    | { ok: false; error: string };

const PDF_FORBIDDEN_TOKENS = [
    "/JS",
    "/JavaScript",
    "/Launch",
    "/EmbeddedFiles",
    "/RichMedia",
    "/XFA",
    "/SubmitForm",
    "/ImportData",
];

function sanitizeDisplayFilename(rawName: string, fallbackExt: string): string {
    const base = path.basename(rawName || `comprobante.${fallbackExt}`);
    const cleaned = base
        .replace(/[\u0000-\u001F\u007F<>:"/\\|?*]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 100);
    return cleaned || `comprobante.${fallbackExt}`;
}

function detectMimeByMagicBytes(buf: Buffer): AllowedAttachmentMime | null {
    if (buf.length < 16) return null;

    // PDF: %PDF- (25 50 44 46 2D)
    if (
        buf[0] === 0x25 &&
        buf[1] === 0x50 &&
        buf[2] === 0x44 &&
        buf[3] === 0x46 &&
        buf[4] === 0x2d
    ) {
        return "application/pdf";
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    ) {
        return "image/png";
    }

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return "image/jpeg";
    }

    return null;
}

function validateSafePdf(buf: Buffer): { ok: true; buffer: Buffer } | { ok: false; error: string } {
    const tail = buf.subarray(Math.max(0, buf.length - 1024)).toString("latin1");
    if (!tail.includes("%%EOF")) {
        return { ok: false, error: "El archivo PDF está incompleto o corrupto." };
    }

    const latin1Content = buf.toString("latin1");
    for (const token of PDF_FORBIDDEN_TOKENS) {
        const regex = new RegExp(`\\${token}(?![A-Za-z0-9])`, "i");
        if (regex.test(latin1Content)) {
            console.warn("[SECURITY] PDF rechazado por contener directiva activa:", token);
            return {
                ok: false,
                error: "Por seguridad, no se permiten archivos PDF con scripts activos o archivos incrustados.",
            };
        }
    }

    return { ok: true, buffer: buf };
}

/**
 * Elimina segmentos de metadatos EXIF/XMP/IPTC/GPS y comentarios (APP1..APP15 y COM) de un JPEG válido.
 */
function stripJpegMetadata(buf: Buffer): { ok: true; buffer: Buffer } | { ok: false; error: string } {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
        return { ok: false, error: "Estructura JPEG inválida." };
    }

    const outChunks: Buffer[] = [buf.subarray(0, 2)]; // SOI (FF D8)
    let offset = 2;
    let sawSos = false;

    while (offset < buf.length) {
        if (buf[offset] !== 0xff) {
            return { ok: false, error: "Marcador JPEG corrupto." };
        }

        // Saltar bytes de relleno 0xFF consecutivos
        while (offset < buf.length && buf[offset] === 0xff) {
            offset++;
        }
        if (offset >= buf.length) break;

        const marker = buf[offset];
        offset++;

        // EOI (FF D9)
        if (marker === 0xd9) {
            outChunks.push(Buffer.from([0xff, 0xd9]));
            break;
        }

        // Marcadores sin longitud (RST0..RST7, TEM)
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            outChunks.push(Buffer.from([0xff, marker]));
            continue;
        }

        if (offset + 2 > buf.length) {
            return { ok: false, error: "Segmento JPEG truncado." };
        }

        const segLen = buf.readUInt16BE(offset);
        if (segLen < 2 || offset + segLen > buf.length) {
            return { ok: false, error: "Longitud de segmento JPEG inválida." };
        }

        const segmentEnd = offset + segLen;

        // SOS (Start of Scan, FF DA): copiar cabecera SOS + datos comprimidos hasta el final
        if (marker === 0xda) {
            outChunks.push(Buffer.from([0xff, marker]));
            outChunks.push(buf.subarray(offset, buf.length));
            sawSos = true;
            break;
        }

        // Eliminar APP1..APP15 (0xE1..0xEF: EXIF, XMP, IPTC, GPS) y COM (0xFE: comentarios)
        const isMetadataSegment = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
        if (!isMetadataSegment) {
            outChunks.push(Buffer.from([0xff, marker]));
            outChunks.push(buf.subarray(offset, segmentEnd));
        }

        offset = segmentEnd;
    }

    if (!sawSos) {
        return { ok: false, error: "La imagen JPEG no contiene datos de imagen válidos." };
    }

    return { ok: true, buffer: Buffer.concat(outChunks) };
}

const PNG_STRIPPED_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

/**
 * Valida los chunks de un PNG y elimina chunks de metadatos textuales/EXIF/timestamps.
 */
function stripPngMetadata(buf: Buffer): { ok: true; buffer: Buffer } | { ok: false; error: string } {
    const signature = buf.subarray(0, 8);
    const outChunks: Buffer[] = [signature];
    let offset = 8;
    let sawIhdr = false;
    let sawIdat = false;
    let sawIend = false;

    while (offset + 12 <= buf.length) {
        const length = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
        const totalChunkBytes = 12 + length;

        if (length > MAX_ATTACHMENT_BYTES || offset + totalChunkBytes > buf.length) {
            return { ok: false, error: "Chunk PNG corrupto o fuera de límites." };
        }

        if (type === "IHDR") sawIhdr = true;
        if (type === "IDAT") sawIdat = true;

        if (!PNG_STRIPPED_CHUNKS.has(type)) {
            outChunks.push(buf.subarray(offset, offset + totalChunkBytes));
        }

        offset += totalChunkBytes;

        if (type === "IEND") {
            sawIend = true;
            break;
        }
    }

    if (!sawIhdr || !sawIdat || !sawIend) {
        return { ok: false, error: "Estructura de imagen PNG incompleta o inválida." };
    }

    return { ok: true, buffer: Buffer.concat(outChunks) };
}

async function getQuarantineDir(): Promise<string> {
    const configured = process.env.UPLOAD_QUARANTINE_DIR?.trim();
    const baseDir = configured
        ? path.resolve(configured)
        : path.join(os.tmpdir(), "hr-vacation-quarantine");

    const publicDir = path.resolve(process.cwd(), "public");
    if (baseDir === publicDir || baseDir.startsWith(publicDir + path.sep)) {
        throw new Error("Configuración insegura: cuarentena dentro de public/.");
    }

    await fs.mkdir(baseDir, { recursive: true, mode: 0o700 });
    return baseDir;
}

export async function validateAndSanitizeAttachment(
    file: File
): Promise<AttachmentValidationOutcome> {
    if (!file || typeof file.arrayBuffer !== "function") {
        return { ok: false, error: "Archivo adjunto inválido." };
    }

    if (file.size < MIN_ATTACHMENT_BYTES) {
        return { ok: false, error: "El archivo adjunto está vacío o es inválido." };
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
        return {
            ok: false,
            error: "El comprobante supera el tamaño máximo permitido (2 MB).",
        };
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    if (rawBuffer.byteLength > MAX_ATTACHMENT_BYTES || rawBuffer.byteLength < MIN_ATTACHMENT_BYTES) {
        return { ok: false, error: "El tamaño real del archivo está fuera del límite permitido (máx. 2 MB)." };
    }

    const detectedMime = detectMimeByMagicBytes(rawBuffer);
    if (!detectedMime) {
        return {
            ok: false,
            error: "Formato no permitido. Solo se aceptan comprobantes reales en PDF, JPG o PNG.",
        };
    }

    let sanitized: { ok: true; buffer: Buffer } | { ok: false; error: string };
    let defaultExt: string;

    if (detectedMime === "application/pdf") {
        sanitized = validateSafePdf(rawBuffer);
        defaultExt = "pdf";
    } else if (detectedMime === "image/jpeg") {
        sanitized = stripJpegMetadata(rawBuffer);
        defaultExt = "jpg";
    } else {
        sanitized = stripPngMetadata(rawBuffer);
        defaultExt = "png";
    }

    if (!sanitized.ok) {
        return sanitized;
    }

    const cleanBuffer = sanitized.buffer;
    const storageUuid = crypto.randomUUID();
    const quarantineDir = await getQuarantineDir();
    const quarantinePath = path.join(quarantineDir, `${storageUuid}.quarantine`);

    try {
        await fs.writeFile(quarantinePath, cleanBuffer, { mode: 0o600, flag: "wx" });

        const scan = await scanBufferForMalware(cleanBuffer);
        if (!scan.clean) {
            return {
                ok: false,
                error: scan.error || "El archivo fue bloqueado por la verificación anti-malware.",
            };
        }

        const sha256Hash = crypto.createHash("sha256").update(cleanBuffer).digest("hex");

        return {
            ok: true,
            attachment: {
                storageUuid,
                originalName: sanitizeDisplayFilename(file.name, defaultExt),
                mimeType: detectedMime,
                sizeBytes: cleanBuffer.byteLength,
                sha256Hash,
                scanEngine: scan.engine,
                cleanBuffer,
            },
        };
    } finally {
        await fs.unlink(quarantinePath).catch(() => undefined);
    }
}
