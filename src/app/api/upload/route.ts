import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/helpers";
import { uploadToBunny } from "@/lib/bunny/storage";
import { checkRateLimit, rateLimitResponse } from '@/lib/security/rate-limit';
import { logError } from '@/lib/error-handler';

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIZE = 10 * 1024 * 1024; // 10MB
const UPLOAD_RATE_LIMIT = { maxRequests: 10, windowMs: 60 * 1000 };

function matchesImageSignature(bytes: Uint8Array, mimeType: string): boolean {
    switch (mimeType) {
        case "image/jpeg":
            return (
                bytes.length >= 3 &&
                bytes[0] === 0xff &&
                bytes[1] === 0xd8 &&
                bytes[2] === 0xff
            );
        case "image/png":
            return (
                bytes.length >= 8 &&
                bytes[0] === 0x89 &&
                bytes[1] === 0x50 &&
                bytes[2] === 0x4e &&
                bytes[3] === 0x47 &&
                bytes[4] === 0x0d &&
                bytes[5] === 0x0a &&
                bytes[6] === 0x1a &&
                bytes[7] === 0x0a
            );
        case "image/gif":
            return (
                bytes.length >= 6 &&
                bytes[0] === 0x47 &&
                bytes[1] === 0x49 &&
                bytes[2] === 0x46 &&
                bytes[3] === 0x38 &&
                (bytes[4] === 0x37 || bytes[4] === 0x39) &&
                bytes[5] === 0x61
            );
        case "image/webp":
            return (
                bytes.length >= 12 &&
                bytes[0] === 0x52 &&
                bytes[1] === 0x49 &&
                bytes[2] === 0x46 &&
                bytes[3] === 0x46 &&
                bytes[8] === 0x57 &&
                bytes[9] === 0x45 &&
                bytes[10] === 0x42 &&
                bytes[11] === 0x50
            );
        default:
            return false;
    }
}

export async function POST(request: Request) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;
        const { session } = authResult;

        const rateLimit = checkRateLimit(`upload:${session.user.id}`, UPLOAD_RATE_LIMIT);
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const formData = await request.formData();
        const file = formData.get("file");
        const rawFolderEntry = formData.get("folder");
        const rawFolder = typeof rawFolderEntry === "string" ? rawFolderEntry : "courses";
        // Sanitize folder: allow only alphanumeric, hyphens, underscores (prevent path traversal)
        const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 50) || "courses";

        if (!(file instanceof File)) {
            return NextResponse.json(
                { error: "ไม่พบไฟล์" },
                { status: 400 }
            );
        }

        if (!ALLOWED_TYPES.includes(file.type)) {
            return NextResponse.json(
                { error: "รองรับเฉพาะไฟล์ JPG, PNG, WEBP, GIF" },
                { status: 400 }
            );
        }

        if (file.size > MAX_SIZE) {
            return NextResponse.json(
                { error: "ไฟล์ต้องมีขนาดไม่เกิน 10MB" },
                { status: 400 }
            );
        }

        const headerBytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (!matchesImageSignature(headerBytes, file.type)) {
            return NextResponse.json(
                { error: "เนื้อหาไฟล์ไม่ตรงกับประเภทไฟล์รูปภาพที่รองรับ" },
                { status: 400 }
            );
        }

        // Upload to Bunny CDN
        const { url, fileName } = await uploadToBunny(file, folder);

        return NextResponse.json({
            success: true,
            url,
            fileName,
        });
    } catch (error) {
        logError(error, { action: 'upload.fetch_failed' });
        return NextResponse.json(
            { error: "เกิดข้อผิดพลาด กรุณาลองใหม่" },
            { status: 500 }
        );
    }
}
