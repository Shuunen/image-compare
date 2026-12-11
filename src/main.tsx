/* v8 ignore start -- @preserve */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import './styles.css'
import { App } from './pages/app.page'
import { state } from './utils/state.utils'
import { setDarkTheme } from './utils/theme.utils'

const rootElement = document.querySelector('#root')
if (rootElement === null) throw new Error('Root element not found')
const root = createRoot(rootElement)

setDarkTheme(state.darkTheme)

// the service worker caches the app shell, so it opens offline and a new version updates on its own
registerSW({ immediate: true })

root.render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
