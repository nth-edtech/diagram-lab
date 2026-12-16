import type { Construction } from './model.ts'

export function dependentObjects(objects: Construction[]) {
  const map = new Map<string, Construction[]>()
  for (const object of objects) for (const id of object.refs) {
    const linked = map.get(id)
    if (linked) linked.push(object)
    else map.set(id, [object])
  }
  return map
}

export function dependencyOrder(objects: Construction[]) {
  const ids = new Set(objects.map((object) => object.id))
  const remaining = new Map(objects.map((object) => [object.id, object.refs.filter((id) => ids.has(id)).length]))
  const dependents = dependentObjects(objects)
  const ordered = objects.filter((object) => remaining.get(object.id) === 0)
  for (let i = 0; i < ordered.length; i++) {
    for (const linked of dependents.get(ordered[i].id) ?? []) {
      const count = remaining.get(linked.id)! - 1
      remaining.set(linked.id, count)
      if (count === 0) ordered.push(linked)
    }
  }
  return { ordered, unresolved: objects.filter((object) => remaining.get(object.id)! > 0) }
}
