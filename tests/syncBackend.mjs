// Test backend: runs the real supabase/setup.sql in an in-process Postgres (PGlite).
// Only the Supabase login is imitated. Test accounts only, never used by the app.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

export const SQL = readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8')

export async function createBackend(sql = SQL) {
  const pg = await PGlite.create()
  // The parts of a Supabase project that setup.sql builds on, including its generous default grants.
  await pg.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `)
  await pg.exec(sql)
  await pg.exec(sql) // must be repeatable
  /** Runs a query like PostgREST does: as the role of the request. uid null = not signed in. */
  const as = (uid, sql, params = []) =>
    pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? ''])
      await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
      return (await tx.query(sql, params)).rows
    })
  const addUser = (id, email = null) => pg.query('insert into auth.users values ($1, $2) on conflict do nothing', [id, email])
  const transport = (uid, owner = null) => ({
    pull: async (after) => (await as(uid, 'select public.sync_pull($1, $2) r', [after, owner]))[0].r,
    push: async (epoch, items) => (await as(uid, 'select public.sync_push($1, $2::jsonb, $3) r', [epoch, JSON.stringify(items), owner]))[0].r,
  })
  return { pg, as, addUser, transport }
}

async function serve(port) {
  const be = await createBackend()
  const users = new Map()
  createServer(async (req, res) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization', 'Access-Control-Allow-Methods': '*' }
    const send = (code, body) => res.writeHead(code, { ...headers, 'Content-Type': 'application/json' }).end(body === undefined ? '' : JSON.stringify(body))
    if (req.method === 'OPTIONS') return send(204)
    let raw = ''
    for await (const c of req) raw += c
    const body = raw ? JSON.parse(raw) : {}
    const path = new URL(req.url, 'http://x').pathname
    if (path === '/') return send(200, {})
    if (path === '/auth/v1/token') {
      if (body.password !== 'test-passwort') return send(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      if (!users.has(body.email)) {
        users.set(body.email, crypto.randomUUID())
        await be.addUser(users.get(body.email), body.email)
      }
      const id = users.get(body.email)
      return send(200, { access_token: id, refresh_token: 'r', token_type: 'bearer', expires_in: 36000, user: { id, email: body.email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } })
    }
    if (path === '/auth/v1/logout') return send(204)
    const uid = req.headers.authorization?.replace('Bearer ', '') || null
    try {
      const t = be.transport(uid, body.p_owner ?? null)
      if (path.endsWith('/sync_pull')) return send(200, await t.pull(body.p_after))
      if (path.endsWith('/sync_push')) return send(200, await t.push(body.p_epoch, body.p_items))
      if (path.endsWith('/sync_context')) return send(200, (await be.as(uid, 'select public.sync_context() r'))[0].r)
      if (path.endsWith('/sync_add_trainer')) {
        await be.as(uid, 'select public.sync_add_trainer($1)', [body.p_email])
        return send(204)
      }
      if (path.endsWith('/sync_remove_trainer')) {
        await be.as(uid, 'select public.sync_remove_trainer($1)', [body.p_member])
        return send(204)
      }
      if (path.endsWith('/sync_wipe')) {
        await be.as(uid, 'select public.sync_wipe()')
        return send(204)
      }
      send(404, {})
    } catch (e) {
      send(400, { message: e.message })
    }
  }).listen(port)
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await serve(Number(process.argv[2] ?? 4174))
