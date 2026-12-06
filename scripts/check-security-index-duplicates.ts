import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

import {
    runSecurityIndexDuplicatePreflight,
    type QueryExecutor,
} from '../src/lib/db/security-index-integrity';

type PreflightConnection = QueryExecutor & {
    end: () => Promise<void>;
};

export async function runSecurityIndexPreflightCli(options?: {
    databaseUrl?: string;
    createConnection?: (databaseUrl: string) => Promise<PreflightConnection>;
    log?: (line: string) => void;
}): Promise<number> {
    const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;
    if (!databaseUrl) {
        throw new Error('DATABASE_URL is not set');
    }

    const createConnection = options?.createConnection
        ?? ((url: string) => mysql.createConnection(url));
    const connection = await createConnection(databaseUrl);

    try {
        const { exitCode } = await runSecurityIndexDuplicatePreflight(
            connection,
            options?.log ?? console.log,
        );
        return exitCode;
    } finally {
        await connection.end();
    }
}

async function main() {
    const exitCode = await runSecurityIndexPreflightCli();
    if (exitCode !== 0) {
        process.exitCode = exitCode;
    }
}

const isDirectExecution =
    typeof process.argv[1] === 'string'
    && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
    main().catch(() => {
        console.error('Security index duplicate preflight failed');
        process.exitCode = 1;
    });
}
