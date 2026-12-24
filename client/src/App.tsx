import { useReducer } from 'react'
import { Canvas } from './components/Canvas'
import { boardReducer, initialBoardState } from './store/boardReducer'

// Fixed for now: the toolbar (milestone 3) and real users (Phase 3) replace these.
const USER_ID = 'local'
const PEN_COLOR = '#18181b'
const PEN_WIDTH = 8

export default function App() {
  const [board, dispatch] = useReducer(boardReducer, initialBoardState)

  return (
    <main className="h-full">
      <Canvas
        shapes={board.shapes}
        color={PEN_COLOR}
        strokeWidth={PEN_WIDTH}
        userId={USER_ID}
        onCommit={(shape) => dispatch({ type: 'shape:add', shape })}
      />
    </main>
  )
}
