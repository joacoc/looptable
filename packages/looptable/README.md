# Looptable

Open source high performance React table.

## Install

```sh
pnpm add looptable
```

## Usage

```tsx
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from 'looptable'

export function UsersTable({ users }) {
  return (
    <Table style={{ height: 480 }}>
      <TableHeader>
        <TableRow>
          <TableHead>ID</TableHead>
          <TableHead>Name</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Role</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody items={users}>
        {(user) => (
          <TableRow>
            <TableCell>{user.id}</TableCell>
            <TableCell>{user.name}</TableCell>
            <TableCell>{user.email}</TableCell>
            <TableCell>{user.role}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}
```

## Guide

### Sizing the table

`<Table>` supports two sizing modes:

- **Fill its container (default):** Without `maxHeight`, the table fills its own box, so either `<Table>` or its parent needs an explicit height (for example, `style={{ height: 480 }}` or `style={{ height: '100%' }}` inside a flex/grid container).
- **Shrink to fit (`maxHeight`):** Pass `maxHeight` (a pixel number or CSS length like `'60vh'`) to make the table as tall as its rows up to that limit, and scroll once it exceeds it:

```tsx
<Table maxHeight={400}>
  ...
</Table>
```

### Rendering rows

`<TableBody>` always renders rows lazily (only the rows currently in view plus overscan) and supports two forms:

1. **Array data (`items`):** Pass `items` and a `(item, rowIndex) => React.ReactNode` render function as `children`. If you hoist the render function outside the component, `<TableBody>` keeps its row cache warm across unrelated parent re-renders and automatically invalidates it when `items` changes.

```tsx
<TableBody items={users}>
  {(user) => (
    <TableRow>
      <TableCell>{user.name}</TableCell>
      <TableCell>{user.email}</TableCell>
    </TableRow>
  )}
</TableBody>
```

2. **Virtual / generated data (`count`):** Pass `count` and a `(rowIndex: number) => React.ReactNode` render function as `children` when you don't want to allocate a backing array (for example, millions of generated or paged rows). Keep the function stable (hoisted or wrapped in `useCallback`) to preserve the row cache across parent re-renders.

```tsx
<TableBody count={1_000_000}>
  {(rowIndex) => (
    <TableRow>
      <TableCell>Row {rowIndex + 1}</TableCell>
    </TableRow>
  )}
</TableBody>
```

### Columns and resizing

Columns are inferred from the direct children of the `<TableRow>` inside `<TableHeader>`. Each body `<TableRow>` matches its `n`-th `<TableCell>` to the `n`-th column, applying its width automatically and only mounting cells for columns in view.

Configure each column on `<TableHead>`:

- **Fixed width:** Pass `width` (in px) to keep a column at an exact pixel width.
- **Auto-sizing (`flex`):** Omit `width` to let a column flex across the remaining viewport width. Pass `flex` (default `1`) to weight unsized columns relative to each other (for example, `flex={2}` takes twice as much remaining space as an unsized column). Flex columns never shrink below `minWidth` (default `140px` floor when flexing) and scroll horizontally when the viewport is narrower.

```tsx
<TableHeader>
  <TableRow>
    <TableHead width={64} resizable={false}>
      #
    </TableHead>
    <TableHead flex={2} minWidth={120} maxWidth={500}>
      Name
    </TableHead>
    <TableHead>Email</TableHead>
  </TableRow>
</TableHeader>
```

Users can drag the right edge of a header cell to resize a column (dragging a flex column locks it to its resized pixel width). Dragged widths stay within `minWidth` (default `48`) and `maxWidth` (default `1200`). To disable resizing for the whole table, pass `resizableColumns={false}` to `<Table>`.

### Scrolling to a row and imperative handle

Attach a `ref` typed with `TableHandle` to scroll to any row (safe for tables with millions of rows — avoid setting `scrollTop` manually on the scroller):

```tsx
import { useRef } from 'react'
import { Table } from 'looptable'
import type { TableHandle } from 'looptable'

export function JumpableTable({ users }: { users: User[] }) {
  const tableRef = useRef<TableHandle>(null)

  return (
    <>
      <button onClick={() => tableRef.current?.scrollToRow(50_000, 'center')}>
        Jump to row 50,000
      </button>
      <Table ref={tableRef} style={{ height: 480 }}>
        ...
      </Table>
    </>
  )
}
```

### Styling

Required layout styles (scrolling, sticky header, column widths, row heights) are inline, so the table works out of the box with no stylesheet import.

Every component accepts standard `div` props (`className`, `style`, `data-*`, etc.), and also renders predictable class names and data attributes if you prefer styling via CSS:

- `.lt-root`, `.lt-scroller`
- `.lt-header`, `.lt-head`, `.lt-head-content`, `.lt-resize`
- `.lt-body`, `.lt-block`, `.lt-row`, `.lt-row-header`, `.lt-cell`
- `[data-row]`, `[data-column]` on cells
- `--lt-row-height` CSS custom property on `.lt-root`

For example:

```css
.lt-header {
  background: #f4f4f5;
  border-bottom: 1px solid #d4d4d8;
}

.lt-head {
  display: flex;
  align-items: center;
  padding: 0 8px;
  font-weight: 600;
}

.lt-head-content {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.lt-cell {
  padding: 0 8px;
  line-height: var(--lt-row-height);
  white-space: nowrap;
  text-overflow: ellipsis;
  border-right: 1px solid #e4e4e7;
  border-bottom: 1px solid #e4e4e7;
}
```

## API

### `<Table>`

Accepts all `<div>` props (except `children`) plus:

| Prop               | Type               | Default | Description                                                        |
| ------------------ | ------------------ | ------- | ------------------------------------------------------------------ |
| `rowHeight`        | `number`           | `32`    | Fixed height of every body row, in px.                             |
| `headerHeight`     | `number`           | `36`    | Height of the sticky header, in px.                                |
| `maxHeight`        | `number \| string` | —       | Shrinks the table to fit its rows up to this height, then scrolls. |
| `overscan`         | `number`           | `200`   | Extra px rendered beyond the viewport on every side.               |
| `resizableColumns` | `boolean`          | `true`  | Allows dragging header edges to resize columns.                    |

### `<TableHead>`

Accepts all `<div>` props plus:

| Prop        | Type      | Default            | Description                                                                |
| ----------- | --------- | ------------------ | -------------------------------------------------------------------------- |
| `width`     | `number`  | —                  | Fixed column width in px. When omitted, the column flexes to fill space.   |
| `flex`      | `number`  | `1`                | Relative flex weight when `width` is omitted.                              |
| `minWidth`  | `number`  | `48`               | Minimum width when resizing (and floor when flexing; defaults to `140`px). |
| `maxWidth`  | `number`  | `1200`             | Maximum width when resizing or flexing, in px.                             |
| `resizable` | `boolean` | `resizableColumns` | Overrides whether this column can be resized by dragging.                  |

### `<TableBody>`

Accepts all `<div>` props (except `children`) plus either `items` or `count` (mutually exclusive):

| Prop       | Type                                                     | Description                                                                   |
| ---------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `items`    | `readonly T[]`                                           | Array of row items. Pair with `children: (item: T, rowIndex: number) => React.ReactNode`. |
| `count`    | `number`                                                 | Total number of rows. Pair with `children: (rowIndex: number) => React.ReactNode`. |
| `children` | `(item: T, rowIndex: number) => React.ReactNode` \| `(rowIndex: number) => React.ReactNode` | Render function called only for rows currently in view (plus overscan). |

### `<TableHeader>`, `<TableRow>`, `<TableCell>`

Accept all standard `<div>` props.

### `TableHandle`

Exposed via `ref` on `<Table>`:

- `scrollToRow(index: number, align?: 'start' | 'center' | 'end'): void` — scrolls row `index` into view below the header (default `align` is `'start'`).

## Showcase

Run the interactive showcase locally to try million-row virtualization, column resizing, `maxHeight`, and custom themes:

```sh
pnpm showcase
```

## Benchmark

`pnpm bench` compares this table with TanStack Table and TanStack Virtual in
Chromium, Firefox and WebKit. See [benchmarks/README.md](benchmarks/README.md).
