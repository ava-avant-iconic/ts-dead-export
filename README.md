# ts-dead-export

Static analysis tool to detect unused TypeScript exports across your project. Find dead code before it rots.

## Install

```bash
npm install ts-dead-export
```

## Usage

```typescript
import { DeadExportScanner } from 'ts-dead-export';

const scanner = new DeadExportScanner({
  rootDir: '/path/to/project',
  reportTypes: true,
  entryPoints: ['src/index.ts'],
});

// Feed scan results from your file scanner
for (const result of scanProjectFiles()) {
  scanner.addScanResult(result);
}

const report = scanner.report();
console.log(scanner.formatReport(report));
```

## API

### `DeadExportScanner`

Main scanner class. Register file scan results, then call `report()` to get the list of dead exports.

**Options:**

| Option | Type | Default | Description |
|---|---|---|---|
| `rootDir` | `string` | `process.cwd()` | Root directory of the project |
| `include` | `string[]` | `['**/*.ts']` | Glob patterns for files to include |
| `exclude` | `string[]` | `['node_modules/**', ...]` | Glob patterns for files to exclude |
| `reportTypes` | `boolean` | `false` | Whether to report unused type exports |
| `entryPoints` | `string[]` | `[]` | Entry-point files whose exports are never dead |

### `ExportMap`

Low-level registry that tracks exports and their references.

### Types

- `SourceFile` - Identifies a source file
- `ExportEntry` - Describes a single export
- `ImportReference` - Describes an import reference
- `FileScanResult` - Result of scanning a file
- `DeadExport` - A single dead-export finding
- `DeadExportReport` - Full report with statistics

## License

MIT
