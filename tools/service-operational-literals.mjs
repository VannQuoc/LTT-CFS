import ts from 'typescript';

const settingName =
  /(?:attempt|batch|depth|duration|enabled|limit|max|min|pause|poll|quota|rate|retention|retry|size|threshold|timeout|ttl|window)/i;
const settingCall =
  /^(?:setTimeout|setInterval|waitFor|delay|sleep|make_interval|\.limit|\.timeout|\.concurrency|\.cache)$/;
const sqlConstant =
  /\b(?:limit|offset)\s+\d+\b|\binterval\s+'\d+(?:\.\d+)?\s+[a-z]+'|\b(?:years|months|weeks|days|hours|mins|secs)\s*=>\s*\d+(?:\.\d+)?\b/gi;

function policyContext(node, source) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isPropertyAssignment(parent) || ts.isVariableDeclaration(parent)) {
      return settingName.test(parent.name.getText(source));
    }
    if (ts.isCallExpression(parent)) {
      const name = parent.expression.getText(source);
      return (
        settingCall.test(name) ||
        settingCall.test(name.slice(name.lastIndexOf('.')))
      );
    }
    if (ts.isStatement(parent)) break;
  }
  return false;
}

export function operationalLiterals(path, content) {
  const source = ts.createSourceFile(
    path,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const occurrences = [];
  function add(value, position, node) {
    let context = node.parent;
    while (
      context &&
      !ts.isStatement(context) &&
      !ts.isPropertyAssignment(context) &&
      !ts.isPropertyDeclaration(context)
    ) {
      context = context.parent;
    }
    const owner =
      context?.name?.getText(source) ??
      (context && ts.isVariableStatement(context)
        ? context.declarationList.declarations[0].name.getText(source)
        : context && ts.SyntaxKind[context.kind]);
    occurrences.push({
      key: `${owner ?? 'source'}: ${value}`,
      line: source.getLineAndCharacterOfPosition(position).line + 1,
    });
  }
  function visit(node) {
    const position = node.getStart(source);
    if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) {
      const value = node.getText(source).replaceAll('_', '');
      if (
        ts.isBigIntLiteral(node) ||
        Number(value) > 1 ||
        policyContext(node, source)
      ) {
        add(value, position, node);
      }
    }
    if (
      node.kind === ts.SyntaxKind.TrueKeyword ||
      node.kind === ts.SyntaxKind.FalseKeyword
    ) {
      if (policyContext(node, source))
        add(node.getText(source), position, node);
    }
    if (ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node)) {
      for (const match of node.getText(source).matchAll(sqlConstant)) {
        add(
          match[0].toLowerCase().replace(/\s+/g, ' '),
          position + match.index,
          node,
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return occurrences;
}

export function checkServiceOperationalLiterals(sources, exceptions) {
  const errors = [];
  const pending = new Map(Object.entries(exceptions));
  for (const [path, content] of sources) {
    const exception = pending.get(path);
    pending.delete(path);
    const counts = new Map(Object.entries(exception?.literals ?? {}));
    for (const { key, line } of operationalLiterals(path, content)) {
      const remaining = counts.get(key) ?? 0;
      if (remaining > 0) counts.set(key, remaining - 1);
      else
        errors.push(
          `${path}:${line}: đưa giá trị vận hành vào registry hoặc ghi lý do ngoại lệ (${key}).`,
        );
    }
    if (
      exception &&
      (!exception.reason?.trim() ||
        Object.keys(exception.literals).length === 0)
    ) {
      errors.push(`${path}: ngoại lệ phải có giá trị và lý do.`);
    }
    for (const [key, count] of counts) {
      if (count > 0) errors.push(`${path}: xóa ngoại lệ thừa (${key}).`);
    }
  }
  for (const path of pending.keys())
    errors.push(`${path}: xóa ngoại lệ của file đã bỏ.`);
  return errors;
}
