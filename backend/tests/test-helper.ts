import {MongoMemoryServer} from "mongodb-memory-server";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
import mongoose, {connectDB} from "../mongoose/config";

export interface TestContext {
    mongod: MongoMemoryServer;
    server: Server;
    baseUrl: string;
}

export async function startTestServer(): Promise<TestContext> {
    process.env.NODE_ENV = 'test';
    process.env.DISABLE_RATE_LIMIT = 'true';
    process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-32-chars-min';
    process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-32-chars-min';

    const mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    process.env.MONGODB_URI = uri;

    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }
    await connectDB(uri);

    // Pastikan seluruh index (termasuk partialFilterExpression & text index) terbentuk di MongoDB in-memory
    const { default: web } = await import("../src/applications/web");
    await Promise.all(
        Object.values(mongoose.models).map((model) => model.syncIndexes())
    );

    const server = await new Promise<Server>((resolve) => {
        const s = web.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    return {
        mongod,
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`
    };
}

export async function stopTestServer(ctx: TestContext): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        ctx.server.close((err) => (err ? reject(err) : resolve()));
    });
    await mongoose.disconnect();
    await ctx.mongod.stop();
}

export async function clearDatabase(): Promise<void> {
    const collections = mongoose.connection.collections;
    await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

export async function apiFetch(
    baseUrl: string,
    path: string,
    options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
    const headers: Record<string, string> = {
        'Accept': 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { 'X-API-TOKEN': options.token } : {}),
        ...(options.headers || {}),
    };
    const res = await fetch(`${baseUrl}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, body: json };
}
