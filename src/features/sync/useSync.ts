import { useSyncExternalStore } from 'react'
import { getSyncStatus, subscribeSync } from '@/services/sync/manager'

export const useSync = () => useSyncExternalStore(subscribeSync, getSyncStatus)
