import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom'
import { HomePage } from './pages/home/HomePage'
import { WrappedSearchPage } from './pages/wrapped/WrappedSearchPage'
import { WrappedStoryPage } from './pages/wrapped/WrappedStoryPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/wrapped" element={<WrappedSearchPage />} />
        <Route path="/wrapped/:accountId" element={<WrappedStoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
