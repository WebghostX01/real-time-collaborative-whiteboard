import { createBrowserRouter, RouterProvider } from 'react-router'
import { BoardPage } from './pages/Board'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/board/:boardId', element: <BoardPage /> },
  { path: '*', element: <NotFound /> },
])

export default function App() {
  return <RouterProvider router={router} />
}
