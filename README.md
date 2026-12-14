# Looptable

**Open source React flicker-free scrolling data tables.**</br>
Fast, stylable, and resizable.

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

[Guide](packages/looptable/README.md)
[Showcase](https://showcase-ten-iota.vercel.app)
