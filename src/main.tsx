import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyDensity, loadDensity } from './lib/density'
import { initFieldKeys } from './lib/fieldKeys'
import { initPlatform } from './lib/platform'
import { initHistoryStamp } from './store/historyStamp'

applyDensity(loadDensity())
initPlatform()
initFieldKeys()
initHistoryStamp()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
