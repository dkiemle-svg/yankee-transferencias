import React from 'react'
import { createRoot } from 'react-dom/client'
import PontoApp from './PontoApp.jsx'
import './ponto.css'

createRoot(document.getElementById('root')).render(<PontoApp />)
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./ponto-sw.js').catch(() => {}))
