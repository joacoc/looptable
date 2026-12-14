import * as React from 'react'
import { TableContext } from '../context'
import type { TableContextValue } from '../context'

export function useTableContext(component: string): TableContextValue {
  const context = React.useContext(TableContext)
  if (!context) {
    throw new Error(`<${component}> must be rendered inside <Table>.`)
  }
  return context
}
