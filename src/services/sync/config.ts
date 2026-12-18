/**
 * Supabase project for the device sync. Both values are public by design: access is protected by the
 * account login and Row Level Security (supabase/setup.sql), never by this key.
 * NEVER put a "secret" or "service_role" key here. Empty values switch the feature off completely.
 */
const PROJECT = {
  url: 'https://gpoztcixydcmumnfzjqv.supabase.co',
  publishableKey: 'sb_publishable_UmA52ddC4GVoOE9-_CE6jQ_gzlwl73A',
}

export const SYNC_URL: string = (import.meta.env.VITE_SYNC_URL ?? PROJECT.url).replace(/\/$/, '')
export const SYNC_KEY: string = import.meta.env.VITE_SYNC_KEY ?? PROJECT.publishableKey
export const SYNC_CONFIGURED = SYNC_URL !== '' && SYNC_KEY !== ''
