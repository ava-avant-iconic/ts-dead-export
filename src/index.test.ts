import {
  DeadExportScanner,
  ExportMap,
  type FileScanResult,
  type DeadExportReport,
} from './index';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function file(path: string) {
  return { filePath: path };
}

function makeExport(
  name: string,
  overrides: Partial<{
    isDefault: boolean;
    isType: boolean;
    line: number;
    file: string;
  }> = {},
) {
  return {
    file: file(overrides.file ?? '/src/mod.ts'),
    name,
    isDefault: overrides.isDefault ?? false,
    isType: overrides.isType ?? false,
    line: overrides.line ?? 1,
  };
}

function makeImport(
  name: string,
  overrides: Partial<{
    isDefault: boolean;
    isType: boolean;
    file: string;
  }> = {},
) {
  return {
    file: file(overrides.file ?? '/src/consumer.ts'),
    name,
    isDefault: overrides.isDefault ?? false,
    isType: overrides.isType ?? false,
  };
}

// ---------------------------------------------------------------------------
// ExportMap
// ---------------------------------------------------------------------------

describe('ExportMap', () => {
  it('finds no dead exports when everything is referenced', () => {
    const map = new ExportMap();
    map.addExport(makeExport('foo'));
    map.addReference('/src/consumer.ts', makeImport('foo'));

    const dead = map.findDead(new Set());
    expect(dead).toHaveLength(0);
  });

  it('finds a dead export when nothing references it', () => {
    const map = new ExportMap();
    map.addExport(makeExport('bar'));

    const dead = map.findDead(new Set());
    expect(dead).toHaveLength(1);
    expect(dead[0].name).toBe('bar');
  });

  it('excludes exports that live in entry-point files', () => {
    const map = new ExportMap();
    map.addExport(makeExport('publicApi', { file: '/src/index.ts' }));

    const dead = map.findDead(new Set(['/src/index.ts']));
    expect(dead).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// DeadExportScanner
// ---------------------------------------------------------------------------

describe('DeadExportScanner', () => {
  it('reports zero dead exports for a fully-wired project', () => {
    const scanner = new DeadExportScanner();

    const libResult: FileScanResult = {
      file: file('/src/lib.ts'),
      exports: [makeExport('greet', { file: '/src/lib.ts', line: 3 })],
      imports: [],
    };
    const appResult: FileScanResult = {
      file: file('/src/app.ts'),
      exports: [],
      imports: [makeImport('greet', { file: '/src/app.ts' })],
    };

    scanner.addScanResult(libResult);
    scanner.addScanResult(appResult);

    const report = scanner.report();
    expect(report.deadCount).toBe(0);
    expect(report.totalExports).toBe(1);
  });

  it('detects a single dead export', () => {
    const scanner = new DeadExportScanner();

    scanner.addScanResult({
      file: file('/src/utils.ts'),
      exports: [
        makeExport('used', { file: '/src/utils.ts', line: 1 }),
        makeExport('orphaned', { file: '/src/utils.ts', line: 5 }),
      ],
      imports: [],
    });

    scanner.addScanResult({
      file: file('/src/main.ts'),
      exports: [],
      imports: [makeImport('used', { file: '/src/main.ts' })],
    });

    const report = scanner.report();
    expect(report.deadCount).toBe(1);

    const deadExports = report.dead.get('/src/utils.ts');
    expect(deadExports).toBeDefined();
    expect(deadExports![0].name).toBe('orphaned');
    expect(deadExports![0].line).toBe(5);
  });

  it('skips type-only exports when reportTypes is false (default)', () => {
    const scanner = new DeadExportScanner();

    scanner.addScanResult({
      file: file('/src/types.ts'),
      exports: [
        makeExport('User', { file: '/src/types.ts', isType: true, line: 2 }),
      ],
      imports: [],
    });

    const report = scanner.report();
    expect(report.deadCount).toBe(0);
    expect(report.totalExports).toBe(0);
  });

  it('includes type-only exports when reportTypes is true', () => {
    const scanner = new DeadExportScanner({ reportTypes: true });

    scanner.addScanResult({
      file: file('/src/types.ts'),
      exports: [
        makeExport('User', { file: '/src/types.ts', isType: true, line: 2 }),
      ],
      imports: [],
    });

    const report = scanner.report();
    expect(report.deadCount).toBe(1);
  });

  it('does not flag entry-point re-exports as dead', () => {
    const scanner = new DeadExportScanner({ entryPoints: ['/src/index.ts'] });

    scanner.addScanResult({
      file: file('/src/index.ts'),
      exports: [
        makeExport('everything', { file: '/src/index.ts', line: 1 }),
      ],
      imports: [],
    });

    const report = scanner.report();
    expect(report.deadCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// formatReport
// ---------------------------------------------------------------------------

describe('DeadExportScanner.formatReport', () => {
  it('prints a clean message when there are no dead exports', () => {
    const scanner = new DeadExportScanner();
    const report: DeadExportReport = {
      totalExports: 10,
      deadCount: 0,
      dead: new Map(),
    };

    const text = scanner.formatReport(report);
    expect(text).toContain('No dead exports found');
  });

  it('lists dead exports with file names and line numbers', () => {
    const scanner = new DeadExportScanner();
    const dead = new Map<string, import('./index').DeadExport[]>();
    dead.set('/src/old.ts', [
      {
        file: '/src/old.ts',
        name: 'legacy',
        isDefault: false,
        isType: false,
        line: 42,
      },
    ]);

    const report: DeadExportReport = {
      totalExports: 5,
      deadCount: 1,
      dead,
    };

    const text = scanner.formatReport(report);
    expect(text).toContain('legacy');
    expect(text).toContain('Line 42');
  });
});
