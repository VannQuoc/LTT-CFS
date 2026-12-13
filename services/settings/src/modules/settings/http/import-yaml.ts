import { createHash } from 'node:crypto';
import { settingsImportFile } from '@ltt/contracts';
import { isAlias, isNode, isPair, isScalar, parseDocument, visit } from 'yaml';
import { SettingsFailure } from '../domain/state.js';

export function readImportYaml(
  source: string,
  maxBytes: number,
  maxDepth: number,
) {
  if (Buffer.byteLength(source, 'utf8') > maxBytes || !source.isWellFormed())
    throw new SettingsFailure(400, 'invalid_import_size');
  try {
    const doc = parseDocument(source, {
      version: '1.2',
      schema: 'core',
      strict: true,
      uniqueKeys: true,
      merge: false,
      prettyErrors: false,
    });
    if (
      doc.errors.length ||
      doc.warnings.length ||
      doc.directives?.yaml.version !== '1.2'
    )
      throw new SettingsFailure(400, 'invalid_import_yaml');
    visit(doc, (_key, node, path) => {
      if (
        path.length > maxDepth ||
        isAlias(node) ||
        (isNode(node) && (node.tag || ('anchor' in node && node.anchor))) ||
        (isPair(node) &&
          (!isScalar(node.key) || typeof node.key.value !== 'string')) ||
        (isScalar(node) &&
          typeof node.value === 'string' &&
          (node.value.includes('\0') || !node.value.isWellFormed()))
      )
        throw new SettingsFailure(400, 'invalid_import_yaml');
    });
    return {
      file: settingsImportFile.parse(doc.toJS({ maxAliasCount: 0 })),
      fileHash: createHash('sha256').update(source, 'utf8').digest('hex'),
    };
  } catch {
    throw new SettingsFailure(400, 'invalid_import_yaml');
  }
}
