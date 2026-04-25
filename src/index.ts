/**
 * ts-dead-export - Static analysis for unused TypeScript exports.
 *
 * Scans a TypeScript project, builds a reference graph of all exports
 * and imports, and reports exports that are never consumed anywhere.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Identifies a source file in the project. */
export interface SourceFile {
  /** Absolute or project-relative path. */
  filePath: string;
}

/** Describes a single export found in a source file. */
export interface ExportEntry {
  /** The file that declares the export. */
  file: SourceFile;
  /** The exported symbol name. */
  name: string;
  /** Whether it is a default export. */
  isDefault: boolean;
  /** Whether it is a type-only export (interface, type alias). */
  isType: boolean;
  /** 1-based line number in the source file. */
  line: number;
}

/** Describes a reference (import) to a symbol from another file. */
export interface ImportReference {
  /** The file that contains the import statement. */
  file: SourceFile;
  /** The imported symbol name. */
  name: string;
  /** Whether it is a default import. */
  isDefault: boolean;
  /** Whether it is a type-only import. */
  isType: boolean;
}

/** The result of scanning a single file. */
export interface FileScanResult {
  file: SourceFile;
  exports: ExportEntry[];
  imports: ImportReference[];
}

/** Configuration for the dead-export scanner. */
export interface DeadExportOptions {
  /** Root directory of the TypeScript project. Defaults to cwd. */
  rootDir?: string;
  /** Glob patterns for files to include. */
  include?: string[];
  /** Glob patterns for files to exclude. */
  exclude?: string[];
  /** Whether to count type-only exports. Defaults to false. */
  reportTypes?: boolean;
  /** Entry-point files - their re-exports are never considered dead. */
  entryPoints?: string[];
}

/** A single dead-export finding. */
export interface DeadExport {
  /** The file that contains the unused export. */
  file: string;
  /** The exported symbol name. */
  name: string;
  /** Whether it is a default export. */
  isDefault: boolean;
  /** Whether it is a type-only export. */
  isType: boolean;
  /** Line number. */
  line: number;
}

/** Full report produced by the scanner. */
export interface DeadExportReport {
  /** Total number of exports found. */
  totalExports: number;
  /** Number of dead (unused) exports. */
  deadCount: number;
  /** The dead exports grouped by file path. */
  dead: Map<string, DeadExport[]>;
}

// ---------------------------------------------------------------------------
// ExportMap - tracks every export and who references it
// ---------------------------------------------------------------------------

/**
 * Internal registry that maps each exported symbol to its declaration
 * and the set of files that import it.
 */
export class ExportMap {
  private readonly exports = new Map<string, ExportEntry>();
  private readonly references = new Map<string, Set<string>>();

  /** Register an export. */
  addExport(entry: ExportEntry): void {
    const key = this.key(entry.file.filePath, entry.name, entry.isDefault);
    this.exports.set(key, entry);
    if (!this.references.has(key)) {
      this.references.set(key, new Set());
    }
  }

  /** Record that importerFile imports the given symbol. */
  addReference(importerFile: string, entry: ImportReference): void {
    for (const [exportKey, exp] of this.exports) {
      if (exp.name === entry.name && exp.isDefault === entry.isDefault) {
        const refs = this.references.get(exportKey);
        if (refs) {
          refs.add(importerFile);
        }
      }
    }
  }

  /** Return all exports that have zero references (excluding entry-point re-exports). */
  findDead(entryPoints: Set<string>): DeadExport[] {
    const dead: DeadExport[] = [];
    for (const [key, entry] of this.exports) {
      const refs = this.references.get(key);
      const hasExternalRef =
        refs !== undefined &&
        Array.from(refs).some((f) => !entryPoints.has(f));

      // If the export is in an entry-point file, it is never dead.
      if (entryPoints.has(entry.file.filePath)) {
        continue;
      }

      if (!hasExternalRef) {
        dead.push({
          file: entry.file.filePath,
          name: entry.name,
          isDefault: entry.isDefault,
          isType: entry.isType,
          line: entry.line,
        });
      }
    }
    return dead;
  }

  /** Total exports registered. */
  get size(): number {
    return this.exports.size;
  }

  private key(file: string, name: string, isDefault: boolean): string {
    return file + '::' + name + '::' + String(isDefault);
  }
}

// ---------------------------------------------------------------------------
// Scanner - orchestrates file scanning and report generation
// ---------------------------------------------------------------------------

/**
 * Main scanner class. Register file scan results, then call report()
 * to get the list of dead exports.
 *
 * @example
 * const scanner = new DeadExportScanner({ reportTypes: true });
 * for (const result of scanFiles(rootDir)) {
 *   scanner.addScanResult(result);
 * }
 * const report = scanner.report();
 */
export class DeadExportScanner {
  private readonly exportMap = new ExportMap();
  private readonly options: Required<DeadExportOptions>;

  constructor(options: DeadExportOptions = {}) {
    this.options = {
      rootDir: options.rootDir ?? process.cwd(),
      include: options.include ?? ['**/*.ts'],
      exclude: options.exclude ?? ['node_modules/**', 'dist/**', '**/*.d.ts'],
      reportTypes: options.reportTypes ?? false,
      entryPoints: options.entryPoints ?? [],
    };
  }

  /** Ingest scan results for a single file. */
  addScanResult(result: FileScanResult): void {
    for (const exp of result.exports) {
      if (!this.options.reportTypes && exp.isType) {
        continue;
      }
      this.exportMap.addExport(exp);
    }
    for (const imp of result.imports) {
      this.exportMap.addReference(result.file.filePath, imp);
    }
  }

  /** Produce the final dead-export report. */
  report(): DeadExportReport {
    const entrySet = new Set(this.options.entryPoints);
    const deadList = this.exportMap.findDead(entrySet);

    const dead = new Map<string, DeadExport[]>();
    for (const d of deadList) {
      const list = dead.get(d.file) ?? [];
      list.push(d);
      dead.set(d.file, list);
    }

    return {
      totalExports: this.exportMap.size,
      deadCount: deadList.length,
      dead,
    };
  }

  /** Convenience: format the report as a human-readable string. */
  formatReport(report: DeadExportReport): string {
    const lines: string[] = [
      'Dead Export Report - ' + report.deadCount + ' unused / ' + report.totalExports + ' total exports',
      '',
    ];
    for (const [file, exports] of report.dead) {
      lines.push('  ' + file);
      for (const exp of exports) {
        const tag = exp.isDefault ? ' (default)' : exp.isType ? ' (type)' : '';
        lines.push('   Line ' + exp.line + ': ' + exp.name + tag);
      }
      lines.push('');
    }
    if (report.deadCount === 0) {
      lines.push('No dead exports found - your codebase is clean!');
    }
    return lines.join('\n');
  }
}
