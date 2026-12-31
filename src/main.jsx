import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './tv/tv.css'
import Root from './Root.jsx'
import { initTv } from './services/tv'
import { isNativeApp } from './services/native'

if (isNativeApp) document.documentElement.classList.add('native-app')

// TV detection is resolved before the first render so components can read it synchronously
initTv().finally(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  )
})
