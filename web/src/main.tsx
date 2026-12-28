import { createRoot } from 'react-dom/client'
import LandingPage from './features/landing/LandingPage'
import { initTheme } from './lib/theme'
import './styles/tokens.css'
import './styles/base.css'

initTheme()

const container = document.getElementById('root')
if (container) {
  const root = createRoot(container)
  if (window.location.pathname === '/') {
    // The landing page ships without the router or chat runtime.
    root.render(<LandingPage />)
  } else {
    void import('./app/App').then(({ App }) => {
      root.render(<App />)
    })
  }
}
