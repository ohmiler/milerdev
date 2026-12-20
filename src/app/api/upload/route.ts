import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/helpers";
import { authRateLimitUnavailableResponse, consumeAuthRateLimit } from "@/lib/auth/rate-limit";
import { isAllowedUploadFolder, uploadToBunny } from "@/lib/bunny/storage";
import { matchesImageSignature } from "@/lib/media/image-signature";
import { rateLimitResponse } from '@/lib/security/rate-limit';
import { logError } from '@/lib/error-handler';

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_UPLOAD_REQUEST_BYTES = 11 * 1024 * 1024; // 10MB file + multipart framing overhead
const UPLOAD_RATE_LIMIT = { maxRequests: 10, windowMs: 60 * 1000 };

export async function POST(request: Request) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;
        const { session } = authResult;

        const rateLimit = await consumeAuthRateLimit({
            namespace: 'upload',
            identifier: session.user.id,
            ...UPLOAD_RATE_LIMIT,
        }).catch(() => null);
        if (!rateLimit) {
            return authRateLimitUnavailableResponse();
        }
        if (!rateLimit.success) {
            return rateLimitResponse(rateLimit.resetTime);
        }

        const rawContentLength = request.headers.get("content-length")?.trim();
        if (rawContentLength !== undefined) {
            const contentLength = /^\d+$/.test(rawContentLength) ? Number(rawContentLength) : NaN;
            if (!Number.isSafeInteger(contentLength) || contentLength <= 0 || contentLength > MAX_UPLOAD_REQUEST_BYTES) {
                return NextResponse.json(
                    { error: "ไฟล์ต้องมีขนาดไม่เกิน 10MB" },
                    { status: 413 }
                );
            }
        }

        const formData = await request.formData();
        const file = formData.get("file");
        const rawFolderEntry = formData.get("folder");
        if (rawFolderEntry !== null && typeof rawFolderEntry !== "string") {
            return NextResponse.json(
                { error: "โฟลเดอร์สำหรับอัปโหลดไม่ถูกต้อง" },
                { status: 400 }
            );
        }
        const folder = rawFolderEntry && rawFolderEntry.trim() !== ""
            ? rawFolderEntry.trim()
            : "courses";
        if (!isAllowedUploadFolder(folder)) {
            return NextResponse.json(
                { error: "โฟลเดอร์สำหรับอัปโหลดไม่ถูกต้อง" },
                { status: 400 }
            );
        }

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
