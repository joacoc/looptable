import * as React from 'react'
import type { Column } from '../columns'
import { ColumnContext } from '../context'

export function useColumn(component: string): Column {
  const column = React.useContext(ColumnContext)
  if (!column) {
    throw new Error(`<${component}> must be rendered inside a <TableRow>.`)
  }
  return column
}
