import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyDensity, loadDensity } from './lib/density'
import { initPlatform } from './lib/platform'

applyDensity(loadDensity())
initPlatform()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
