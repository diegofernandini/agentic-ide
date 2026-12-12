import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import '../styles.css'
import '../theme.css'
import { applyPlatform, resolveTheme } from './theme'
import { applyMotionPreference } from './settings'

applyPlatform()
applyMotionPreference()
document.documentElement.dataset.theme = resolveTheme('system')

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
