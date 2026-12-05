import { useState } from 'react'
import { InclineDemo } from './InclineDemo'
import { MASS } from './physics'
import { TriangleDemo } from './TriangleDemo'

const demos = {
  triangle: {
    subject: 'Hình học',
    name: 'Đường cao tam giác',
    description: 'Di chuyển đỉnh A và quan sát chân đường cao H trên đường thẳng BC.',
    Component: TriangleDemo,
  },
  incline: {
    subject: 'Vật lý',
    name: 'Mặt phẳng nghiêng',
    description: `Thay đổi độ dốc để quan sát lực tác dụng lên vật ${MASS} kg trên mặt phẳng không ma sát.`,
    Component: InclineDemo,
  },
}

export function App() {
  const [activeDemo, setActiveDemo] = useState<keyof typeof demos>('triangle')
  const { name, description, Component } = demos[activeDemo]

  return (
    <>
      <header className="masthead">
        <div className="page-width masthead-content">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">△</span>
            Diagram Lab
          </div>
        </div>
      </header>
      <main className="page-width">
        <nav className="demo-picker" aria-label="Chọn bài thực hành">
          {Object.entries(demos).map(([key, demo]) => (
            <button
              key={key}
              type="button"
              aria-pressed={activeDemo === key}
              onClick={() => setActiveDemo(key as keyof typeof demos)}
            >
              {demo.subject}
            </button>
          ))}
        </nav>
        <div className="intro">
          <h1>{name}</h1>
          <p>{description}</p>
        </div>
        <Component />
      </main>
    </>
  )
}
