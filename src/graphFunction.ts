export const expressionLimit = 200

type Evaluate = (x: number) => number

const functions = new Map<string, Evaluate>([
  ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan],
  ['sqrt', Math.sqrt], ['abs', Math.abs], ['exp', Math.exp],
  ['ln', Math.log], ['log', Math.log10],
])

export function compileGraph(input: string) {
  if (input.length > expressionLimit) throw new Error(`Công thức chỉ được tối đa ${expressionLimit} ký tự.`)
  const expression = input.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '').trim()
  if (!expression) throw new Error('Nhập công thức theo biến x.')

  const source = expression.toLowerCase()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (digits) => '^' + Array.from(digits, (digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(digit)).join(''))
    .replace(/π/g, 'pi').replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/')
    .replace(/\*\*/g, '^')
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z]+|[^\s]/g) ?? []
  let index = 0
  const peek = () => tokens[index] ?? ''
  function take(token: string) {
    if (peek() !== token) return false
    index++
    return true
  }

  function primary(): Evaluate {
    const token = tokens[index++]
    if (token === '(') {
      const value = sum()
      if (!take(')')) throw new Error('Thiếu dấu ngoặc đóng.')
      return value
    }
    if (token === 'x') return (x) => x
    if (token === 'pi') return () => Math.PI
    if (token === 'e') return () => Math.E
    const number = Number(token)
    if (Number.isFinite(number)) return () => number
    const fn = functions.get(token)
    if (fn) {
      if (peek() !== '(') throw new Error(`Nhập đối số trong ngoặc, ví dụ ${token}(x).`)
      const value = primary()
      return (x) => fn(value(x))
    }
    throw new Error(token ? `Không nhận ra “${token}” trong công thức.` : 'Công thức chưa hoàn chỉnh.')
  }

  function signedPower(): Evaluate {
    if (take('+')) return signedPower()
    if (take('-')) {
      const value = signedPower()
      return (x) => -value(x)
    }
    const base = primary()
    if (!take('^')) return base
    const power = signedPower()
    return (x) => base(x) ** power(x)
  }

  function product(): Evaluate {
    let value = signedPower()
    while (peek() === '*' || peek() === '/' || peek() === '(' || /^[a-z]/.test(peek())) {
      const divide = take('/')
      if (!divide) take('*')
      const left = value
      const right = signedPower()
      value = divide ? (x) => left(x) / right(x) : (x) => left(x) * right(x)
    }
    return value
  }

  function sum(): Evaluate {
    let value = product()
    while (peek() === '+' || peek() === '-') {
      const operator = tokens[index++]
      const left = value
      const right = product()
      value = operator === '+' ? (x) => left(x) + right(x) : (x) => left(x) - right(x)
    }
    return value
  }

  const value = sum()
  if (peek()) throw new Error(`Ký hiệu “${peek()}” ở vị trí này không hợp lệ.`)
  return {
    expression,
    evaluate(x: number) {
      const y = value(x)
      return Number.isFinite(y) ? y : NaN
    },
  }
}
