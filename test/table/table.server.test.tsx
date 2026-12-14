// @vitest-environment node
import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../src'

it('renders the header on the server, and the rows once in the browser', () => {
  const html = renderToString(
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead width={120}>Name</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody count={1000}>
        {(row) => (
          <TableRow>
            <TableCell>{`Row ${row}`}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>,
  )
  expect(html).toContain('role="grid"')
  expect(html).toContain('Name')
  expect(html).not.toContain('role="gridcell"')
})
