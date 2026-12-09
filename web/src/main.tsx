import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SimulatorProvider } from '@/hooks/use-simulator'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider delay={300}>
        <SimulatorProvider>
          <App />
        </SimulatorProvider>
      </TooltipProvider>
      <Toaster position="bottom-right" />
    </ThemeProvider>
  </StrictMode>,
)
