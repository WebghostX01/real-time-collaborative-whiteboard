import { Canvas } from './components/Canvas'
import { sampleShapes } from './lib/sampleShapes'

export default function App() {
  return (
    <main className="h-full">
      <Canvas shapes={sampleShapes} />
    </main>
  )
}
