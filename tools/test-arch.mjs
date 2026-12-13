import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { checkServiceOperationalLiterals } from './service-operational-literals.mjs';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const productRoots = ['apps', 'packages', 'services'];
const ignoredDirs = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.next',
  '.turbo',
  'test-results',
  'storybook-static',
]);
const sourceExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const testName = /\.(?:test|spec)\.[^.]+$/;
const testDirs = new Set(['test', 'tests', '__tests__']);
const focusedNames = new Set(['fit', 'fdescribe', 'xit', 'xtest', 'xdescribe']);
const testRunners = new Set(['test', 'it', 'describe', 'suite']);
const errors = [];
const servicePackages = new Map();
const serviceSources = [];
const configOptions = new Map();

function parts(path) {
  return relative(root, path).split(sep);
}

function serviceOf(path) {
  const [area, service] = parts(path);
  return area === 'services' ? service : undefined;
}

function* walk(directory) {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && !ignoredDirs.has(entry.name)) yield* walk(path);
    if (entry.isFile()) yield path;
  }
}

function compilerOptions(directory) {
  if (!configOptions.has(directory)) {
    const config = join(directory, 'tsconfig.json');
    const options = existsSync(config)
      ? ts.getParsedCommandLineOfConfigFile(
          config,
          {},
          {
            ...ts.sys,
            onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
              throw new Error(
                ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
              );
            },
          },
        ).options
      : directory === root
        ? {
            module: ts.ModuleKind.NodeNext,
            moduleResolution: ts.ModuleResolutionKind.NodeNext,
          }
        : compilerOptions(dirname(directory));
    configOptions.set(directory, options);
  }
  return configOptions.get(directory);
}

function moduleTarget(specifier, path) {
  const packageName = specifier.startsWith('@')
    ? specifier.split('/').slice(0, 2).join('/')
    : specifier.split('/')[0];
  if (servicePackages.has(packageName)) return servicePackages.get(packageName);
  if (specifier.startsWith('.') || isAbsolute(specifier)) {
    return resolve(dirname(path), specifier);
  }
  return ts.resolveModuleName(
    specifier,
    path,
    compilerOptions(dirname(path)),
    ts.sys,
    undefined,
    undefined,
    ts.ModuleKind.ESNext,
  ).resolvedModule?.resolvedFileName;
}

function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (
    ts.isElementAccessExpression(node) &&
    ts.isStringLiteralLike(node.argumentExpression)
  ) {
    return node.argumentExpression.text;
  }
  return undefined;
}

function dependency(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
    return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
    return node.argument.literal;
  if (!ts.isCallExpression(node)) return undefined;
  const callee = node.expression;
  if (
    callee.kind === ts.SyntaxKind.ImportKeyword ||
    callee.getText() === 'require' ||
    callee.getText() === 'require.resolve'
  )
    return node.arguments[0];
  return undefined;
}

function processReceivers(source) {
  const receivers = new Set([
    'process',
    'globalThis.process',
    'global.process',
  ]);
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteralLike(statement.moduleSpecifier) ||
      !['node:process', 'process'].includes(statement.moduleSpecifier.text)
    )
      continue;
    const clause = statement.importClause;
    if (clause?.name) receivers.add(clause.name.text);
    if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      receivers.add(clause.namedBindings.name.text);
    }
  }
  return receivers;
}

function inspect(path) {
  const segments = parts(path);
  const isProduct = productRoots.includes(segments[0]);
  const isTest =
    testName.test(segments.at(-1)) ||
    segments.slice(1, -1).some((part) => testDirs.has(part));
  if (!isProduct && !isTest) return;
  const source = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const checkEnv = isProduct && segments.at(-1) !== 'env.ts';
  const receivers = checkEnv ? processReceivers(source) : new Set();
  const service = serviceOf(path);
  const layerIndex =
    service && segments[2] === 'src'
      ? segments.findIndex(
          (part, index) =>
            index > 2 &&
            index < segments.length - 1 &&
            (part === 'domain' || part === 'application'),
        )
      : -1;
  const layer = segments[layerIndex];
  const moduleDir = layer
    ? join(root, ...segments.slice(0, layerIndex))
    : undefined;

  function report(position, message) {
    const { line, character } = source.getLineAndCharacterOfPosition(position);
    errors.push(
      `${segments.join('/')}:${line + 1}:${character + 1} ${message}`,
    );
  }

  function checkTarget(target, label, position) {
    const owner = target && serviceOf(target);
    if (owner && owner !== service) {
      report(
        position,
        `Không truy cập mã hoặc DB/migration của service khác (${label}). Dùng contracts hoặc sự kiện.`,
      );
      return;
    }
    if (!layer) return;
    const allowed = layer === 'domain' ? ['domain'] : ['domain', 'application'];
    // Các lớp phụ thuộc vào domain và cổng cùng module, kể cả khi chỉ import kiểu.
    const targetLayer = target && relative(moduleDir, target).split(sep)[0];
    if (!allowed.includes(targetLayer)) {
      report(position, `Lớp ${layer} không được phụ thuộc vào ${label}.`);
    }
  }

  if (isProduct) {
    for (const ref of source.referencedFiles) {
      checkTarget(resolve(dirname(path), ref.fileName), ref.fileName, ref.pos);
    }
  }

  function visit(node) {
    const name = memberName(node);
    const receiver = name === undefined ? undefined : node.expression.getText();
    const namedEnvImport =
      ts.isImportDeclaration(node) &&
      ts.isStringLiteralLike(node.moduleSpecifier) &&
      ['node:process', 'process'].includes(node.moduleSpecifier.text) &&
      node.importClause?.namedBindings &&
      ts.isNamedImports(node.importClause.namedBindings) &&
      node.importClause.namedBindings.elements.some(
        (item) => (item.propertyName ?? item.name).text === 'env',
      );
    const destructuredEnv =
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name) &&
      node.initializer &&
      receivers.has(node.initializer.getText()) &&
      node.name.elements.some(
        (item) => (item.propertyName ?? item.name).getText() === 'env',
      );
    if (
      checkEnv &&
      ((name === 'env' && receivers.has(receiver)) ||
        namedEnvImport ||
        destructuredEnv)
    ) {
      report(node.getStart(), 'Chỉ đọc process.env trong env.ts.');
    }
    if (
      ((isTest || testRunners.has(receiver)) &&
        ['skip', 'only', 'todo', 'skipIf', 'runIf'].includes(name)) ||
      (ts.isCallExpression(node) && focusedNames.has(node.expression.getText()))
    ) {
      report(node.getStart(), 'Không tắt hoặc chạy riêng test.');
    }
    if (isProduct) {
      const specifier = dependency(node);
      if (specifier && ts.isStringLiteralLike(specifier)) {
        checkTarget(
          moduleTarget(specifier.text, path),
          specifier.text,
          specifier.getStart(),
        );
      } else if (specifier && service) {
        report(
          specifier.getStart(),
          'Khai báo đường dẫn import bằng chuỗi tĩnh để kiểm tra ranh giới service.',
        );
      }
      // Các suite tích hợp nạp SQL bằng đường dẫn tương đối tới chính file suite.
      if (
        ts.isNewExpression(node) &&
        node.expression.getText() === 'URL' &&
        node.arguments?.[1]?.getText() === 'import.meta.url' &&
        ts.isStringLiteralLike(node.arguments[0]) &&
        node.arguments[0].text.startsWith('.')
      ) {
        const resource = node.arguments[0];
        checkTarget(
          resolve(dirname(path), resource.text),
          resource.text,
          resource.getStart(),
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

const manifests = [...walk(join(root, 'services'))].filter(
  (path) => parts(path).length === 3 && parts(path).at(-1) === 'package.json',
);
for (const path of manifests) {
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  if (manifest.name) servicePackages.set(manifest.name, dirname(path));
}
for (const area of productRoots) {
  for (const path of walk(join(root, area))) {
    if (sourceExtension.test(path)) inspect(path);
    const segments = parts(path);
    if (
      area === 'services' &&
      segments[2] === 'src' &&
      sourceExtension.test(path) &&
      !testName.test(path) &&
      !segments.slice(3).some((part) => testDirs.has(part))
    ) {
      serviceSources.push([segments.join('/'), readFileSync(path, 'utf8')]);
    }
    if (parts(path).length !== 3 || parts(path).at(-1) !== 'package.json')
      continue;
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    for (const section of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      for (const [name, version] of Object.entries(manifest[section] ?? {})) {
        const alias = /^(?:npm|workspace):((?:@[^/]+\/)?[^@/]+)@/.exec(
          version,
        )?.[1];
        const packageDir = servicePackages.get(alias ?? name);
        const linkedDir = /^(?:file|link|workspace):(\.\.?\/.*)$/.exec(
          version,
        )?.[1];
        const owner = packageDir
          ? serviceOf(packageDir)
          : linkedDir && serviceOf(resolve(dirname(path), linkedDir));
        if (owner && owner !== serviceOf(path)) {
          errors.push(
            `${parts(path).join('/')}: ${section} không được phụ thuộc service ${owner} (${name}).`,
          );
        }
      }
    }
  }
}
for (const path of walk(join(root, 'tools'))) {
  if (sourceExtension.test(path)) inspect(path);
}
errors.push(
  ...checkServiceOperationalLiterals(
    serviceSources,
    JSON.parse(
      readFileSync(
        join(root, 'tools/service-operational-exceptions.json'),
        'utf8',
      ),
    ),
  ),
);

if (errors.length > 0) {
  console.error(errors.sort().join('\n'));
  process.exitCode = 1;
} else {
  console.log('Kiểm tra kiến trúc đạt.');
}
