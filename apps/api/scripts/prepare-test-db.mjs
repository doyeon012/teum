// e2e 전에: Docker Postgres 안에 teum_test 를 만들고(없으면) 마이그레이션을 돌린다. 개발 DB teum 은 안 건드린다.
import pg from 'pg';

const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://teum:teum@localhost:5433/teum_test');
const dbName = url.pathname.slice(1);
const admin = new URL(url);
admin.pathname = '/postgres';

const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
if (!rowCount) await client.query(`CREATE DATABASE "${dbName}"`);
await client.end();

const { dbOptions } = await import('../dist/db/options.js');
const { DataSource } = await import('typeorm');
const ds = await new DataSource(dbOptions(url.toString())).initialize();
const ran = await ds.runMigrations();
await ds.destroy();
console.log(`test db ${dbName} ready (migrations ran: ${ran.length})`);
