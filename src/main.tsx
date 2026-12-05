import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// shortcut: dùng đường dẫn node_modules đến khi JSXGraph export CSS.
import '../node_modules/jsxgraph/distrib/jsxgraph.css'
import { App } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
