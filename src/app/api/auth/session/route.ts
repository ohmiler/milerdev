import { NextResponse, type NextRequest } from 'next/server';
import { auth } from '@/lib/auth';

export async function GET(request: NextRequest) {
    const session = await auth(request.headers);
    return NextResponse.json(session, {
        headers: {
            'Cache-Control': 'private, no-store',
            Vary: 'Cookie',
        },
    });
}
