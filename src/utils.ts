import * as React from 'react'

/** Joins class names, skipping empty ones. */
export function cx(...names: Array<string | false | null | undefined>) {
  return names.filter(Boolean).join(' ') || undefined
}

/**
 * The children as a flat array, with fragments expanded and empty children
 * (null, undefined, booleans) dropped. `React.Children` treats
 * `<>{rows.map(...)}</>` as one child; this counts every row in it.
 */
export function flattenChildren(children: React.ReactNode): React.ReactNode[] {
  const result: React.ReactNode[] = []
  React.Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') {
      return
    }
    if (React.isValidElement(child) && child.type === React.Fragment) {
      const props = child.props as { children?: React.ReactNode }
      result.push(...flattenChildren(props.children))
    } else {
      result.push(child)
    }
  })
  return result
}
