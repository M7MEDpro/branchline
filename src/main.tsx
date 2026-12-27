import '@fontsource-variable/hanken-grotesk'
import { MotionConfig } from 'motion/react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App.tsx'
import { YardProvider } from './ui/yard.tsx'
import './ui/look.css'
import { LocalYard } from './yard/local.ts'
import { RemoteYard } from './yard/remote.ts'

const yard = document.documentElement.dataset.yard === 'server' ? new RemoteYard() : new LocalYard()
createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><YardProvider yard={yard}><App /></YardProvider></MotionConfig>)
