import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@/styles/index.css'
import { App } from '@/app/App'
import { getDataMode } from '@/database/db'
import { seedDemoData } from '@/services/demo'
import { startSync } from '@/services/sync/manager'

async function boot() {
  if (getDataMode() === 'demo') await seedDemoData()
  startSync()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
void boot()
