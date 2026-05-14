/**
 * Sessão Express + store Redis.
 *
 * - Cookie: HttpOnly, SameSite=Lax, Secure em produção
 * - TTL configurável via SESSION_TTL_SECONDS
 * - Store usa `getRedis()` (compartilha conexão com o resto do app)
 */
import RedisStore from 'connect-redis';
import session, { type SessionOptions } from 'express-session';

import { getRedis } from '../../cache/index.js';
import { loadEnv } from '../../config/env.js';

export function buildSessionMiddleware(): ReturnType<typeof session> {
  const env = loadEnv();
  const isProd = env.NODE_ENV === 'production';

  const options: SessionOptions = {
    name: 'fiscal.sid',
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: new RedisStore({
      client: getRedis(),
      prefix: 'sess:',
      ttl: env.SESSION_TTL_SECONDS,
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: env.SESSION_TTL_SECONDS * 1_000,
      path: '/',
    },
  };

  return session(options);
}
