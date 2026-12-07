export type FormulaComposition = {
  kind: 'composition'
  formula: string
  elements: { symbol: string; count: number }[]
  atomCount: number
}

const elements = new Set((
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
  'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
).split(' '))
const brackets = new Map([['(', ')'], ['[', ']'], ['{', '}']])
const subscripts = '₀₁₂₃₄₅₆₇₈₉'

export function formatFormula(formula: string) {
  return formula.split('·').map((part) => {
    const coefficient = /^\d*/.exec(part)![0]
    return coefficient + part.slice(coefficient.length).replace(/\d/g, (digit) => subscripts[Number(digit)])
  }).join('·')
}

function addAtoms(target: Map<string, number>, source: Map<string, number>, coefficient: number) {
  for (const [symbol, count] of source) {
    const next = (target.get(symbol) ?? 0) + count * coefficient
    if (!Number.isSafeInteger(next)) throw new Error('Số nguyên tử quá lớn.')
    target.set(symbol, next)
  }
}

export function readFormulaComposition(formula: string): FormulaComposition {
  const total = new Map<string, number>()
  for (const part of formula.split('·')) {
    let cursor = 0
    function quantity() {
      const digits = /^\d+/.exec(part.slice(cursor))?.[0]
      if (!digits) return 1
      cursor += digits.length
      const count = Number(digits)
      if (digits[0] === '0' || !Number.isSafeInteger(count)) throw new Error('Hệ số và chỉ số phải là số nguyên dương hợp lệ.')
      return count
    }
    function group(close?: string) {
      const content = new Map<string, number>()
      while (cursor < part.length && part[cursor] !== close) {
        const end = brackets.get(part[cursor])
        if (end) {
          cursor++
          const inner = group(end)
          if (part[cursor++] !== end) throw new Error('Thiếu dấu ngoặc đóng.')
          addAtoms(content, inner, quantity())
        } else {
          const token = /^[A-Z][a-z]?/.exec(part.slice(cursor))?.[0]
          if (!token) throw new Error(`Kiểm tra dấu ngoặc và ký hiệu gần “${part[cursor]}”.`)
          if (!elements.has(token)) throw new Error(`Không nhận ra nguyên tố “${token}”. Kiểm tra chữ hoa và chữ thường.`)
          cursor += token.length
          addAtoms(content, new Map([[token, 1]]), quantity())
        }
      }
      if (!content.size) throw new Error('Thiếu nguyên tố trong công thức hoặc trong ngoặc.')
      return content
    }
    const coefficient = quantity()
    addAtoms(total, group(), coefficient)
  }
  const counts = [...total].map(([symbol, count]) => ({ symbol, count }))
  const atomCount = counts.reduce((sum, item) => sum + item.count, 0)
  if (!Number.isSafeInteger(atomCount)) throw new Error('Số nguyên tử quá lớn.')
  return { kind: 'composition', formula: formatFormula(formula), elements: counts, atomCount }
}
