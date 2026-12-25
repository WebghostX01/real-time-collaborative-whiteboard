import { useReducer, useState } from 'react'
import { Canvas } from './components/Canvas'
import { Toolbar } from './components/Toolbar'
import { useShortcuts } from './hooks/useShortcuts'
import { COLORS, WIDTHS, type Tool } from './lib/tools'
import { boardReducer, initialBoardState } from './store/boardReducer'

// Fixed for now: real users arrive in Phase 3.
const USER_ID = 'local'

export default function App() {
  const [board, dispatch] = useReducer(boardReducer, initialBoardState)
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState<string>(COLORS[0].value)
  const [strokeWidth, setStrokeWidth] = useState<number>(WIDTHS[1].value)

  useShortcuts({ onTool: setTool, onColor: setColor })

  return (
    <main className="h-full">
      <Toolbar
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        onTool={setTool}
        onColor={setColor}
        onWidth={setStrokeWidth}
      />
      <Canvas
        shapes={board.shapes}
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        userId={USER_ID}
        onCommit={(shape) => dispatch({ type: 'shape:add', shape })}
      />
    </main>
  )
}
