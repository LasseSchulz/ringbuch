import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@/styles/index.css'
import { App } from '@/app/App'
import { getDataMode } from '@/database/db'
import { seedDemoData } from '@/services/demo'

async function boot() {
  if (getDataMode() === 'demo') await seedDemoData()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
void boot()
