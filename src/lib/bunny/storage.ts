import { createId } from '@paralleldrive/cuid2';
import { logError, logEvent } from '@/lib/error-handler';

function getConfig() {
    const storageApiKey = process.env.BUNNY_STORAGE_API_KEY;
    const storageZone = process.env.BUNNY_STORAGE_ZONE;
    const storageRegion = process.env.BUNNY_STORAGE_REGION || '';
    const cdnUrl = process.env.BUNNY_CDN_URL;

    if (!storageApiKey || !storageZone || !cdnUrl) {
        throw new Error('Missing Bunny Storage environment variables');
    }

    const regionHost = storageRegion
        ? `${storageRegion}.storage.bunnycdn.com`
        : 'storage.bunnycdn.com';

    const normalizedCdnUrl = cdnUrl.startsWith('http') ? cdnUrl : `https://${cdnUrl}`;

    return { storageApiKey, storageZone, regionHost, normalizedCdnUrl };
}

const MIME_TO_EXTENSION: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

const SAFE_STORAGE_SEGMENT = /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/;

function isSafeStoragePath(storagePath: string): boolean {
    if (!storagePath || storagePath.length > 255) {
        return false;
    }
    if (
        storagePath.startsWith('/') ||
        storagePath.endsWith('/') ||
        storagePath.includes('\\') ||
        storagePath.includes('\0') ||
        storagePath.includes('..') ||
        storagePath.includes('//')
    ) {
        return false;
    }

    const segments = storagePath.split('/');
    return segments.every((segment) => SAFE_STORAGE_SEGMENT.test(segment));
}

/**
 * Upload a file to Bunny Storage and return the CDN URL + storage path
 */
export async function uploadToBunny(
    file: File,
    folder: string = 'media'
): Promise<{ url: string; filePath: string; fileName: string }> {
    const ext = MIME_TO_EXTENSION[file.type];
    if (!ext) {
        throw new Error('Unsupported file type');
    }

    const { storageApiKey, storageZone, regionHost, normalizedCdnUrl } = getConfig();

    // Defense-in-depth: sanitize folder to prevent path traversal
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 50) || 'media';

    const fileName = `${createId()}.${ext}`;
    const filePath = `${safeFolder}/${fileName}`;

    const fileBuffer = await file.arrayBuffer();

    const response = await fetch(
        `https://${regionHost}/${storageZone}/${filePath}`,
        {
            method: 'PUT',
            headers: {
                AccessKey: storageApiKey,
                'Content-Type': 'application/octet-stream',
            },
            body: fileBuffer,
        }
    );

    if (!response.ok) {
        logEvent(`bunny.upload.failed.${response.status}`, 'warn');
        throw new Error('Failed to upload to Bunny Storage');
    }

    const url = `${normalizedCdnUrl}/${filePath}`;
    return { url, filePath, fileName };
}

/**
 * Delete a file from Bunny Storage by its CDN URL or storage path
 */
export async function deleteFromBunny(urlOrPath: string): Promise<boolean> {
    const { storageApiKey, storageZone, regionHost, normalizedCdnUrl } = getConfig();

    // Extract the storage path from the full CDN URL
    const cdnPrefix = `${normalizedCdnUrl.replace(/\/+$/, '')}/`;
    let storagePath = urlOrPath;
    if (/^https?:\/\//i.test(urlOrPath)) {
        if (!urlOrPath.startsWith(cdnPrefix)) {
            logEvent('bunny.delete.invalid_path', 'warn');
            return false;
        }
        storagePath = urlOrPath.slice(cdnPrefix.length);
    }

    if (!isSafeStoragePath(storagePath)) {
        logEvent('bunny.delete.invalid_path', 'warn');
        return false;
    }

    try {
        const response = await fetch(
            `https://${regionHost}/${storageZone}/${storagePath}`,
            {
                method: 'DELETE',
                headers: {
                    AccessKey: storageApiKey,
                },
            }
        );

        if (!response.ok) {
            logEvent(`bunny.delete.failed.${response.status}`, 'warn');
            return false;
        }

        return true;
    } catch (error) {
        logError(
            error instanceof Error ? error : new Error(String(error)),
            { action: 'bunny.delete.failed' }
        );
        return false;
    }
}
