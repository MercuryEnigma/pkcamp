import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const presentationAttributes = new Set([
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'aria-roledescription',
  'alt',
  'title',
  'placeholder',
  'label',
  'description',
  'page',
  'kicker',
  'progressLabel',
  'startLabel',
  'emptyMessage',
  'saveStatus',
  'romStatus',
  'note',
  'steps',
  'afterStartSteps',
  'caption',
])

// Exact exceptions only. These are product names or literal hardware labels,
// not a general exemption for capitalized words or short UI strings.
const exceptions = new Map([
  ['pkcamp', 'Product wordmark'],
  ['pkCamp', 'Product name'],
  ['PK Camp', 'Legacy product name'],
  ['Pokémon', 'Game terminology retained in this migration'],
  ['PKHeX', 'Project name'],
  ['pkhex-wasm', 'Project name'],
  ['GB-Link', 'Hardware/project name'],
  ['GB-Link Cart Doctor', 'Project name'],
  ['ESP32', 'Hardware name'],
  ['ESP32 board', 'Hardware name'],
  ['Switch', 'Console name'],
  ['Game Boy Advance', 'Console name'],
  ['GBA', 'Console abbreviation'],
  ['PC', 'In-game device name'],
  ['A', 'Controller button'],
  ['B', 'Controller button'],
  ['L', 'Controller button'],
  ['R', 'Controller button'],
])

function textCopy(value) {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return /\p{L}/u.test(normalized) && !exceptions.has(normalized)
}

/** Inspect JSX text and literals in presentation expressions without executing code. */
export function findHardcodedCopy(source, filename = 'screen.tsx') {
  const ast = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    filename.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
  const violations = []
  function report(node, text) {
    if (!textCopy(text)) return
    const { line, character } = ast.getLineAndCharacterOfPosition(
      node.getStart(ast)
    )
    violations.push({
      file: filename,
      line: line + 1,
      column: character + 1,
      text: text.trim(),
    })
  }
  function expression(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      report(node, node.text)
      return
    }
    if (ts.isTemplateExpression(node)) {
      report(
        node,
        [
          node.head.text,
          ...node.templateSpans.map((span) => span.literal.text),
        ].join(' ')
      )
      return
    }
    // Call arguments, identifiers, conditions and event handlers can carry
    // machine values. Their rendered JSX is still inspected by the main walk.
    if (
      ts.isCallExpression(node) ||
      ts.isFunctionLike(node) ||
      ts.isJsxElement(node) ||
      ts.isJsxSelfClosingElement(node) ||
      ts.isJsxFragment(node)
    )
      return
    if (ts.isConditionalExpression(node)) {
      expression(node.whenTrue)
      expression(node.whenFalse)
      return
    }
    if (ts.isBinaryExpression(node)) {
      if (
        [
          ts.SyntaxKind.AmpersandAmpersandToken,
          ts.SyntaxKind.BarBarToken,
          ts.SyntaxKind.QuestionQuestionToken,
        ].includes(node.operatorToken.kind)
      )
        expression(node.right)
      return
    }
    ts.forEachChild(node, expression)
  }
  function walk(node) {
    if (ts.isJsxText(node)) report(node, node.text)
    // Service errors can be surfaced directly in a dialog or status row.
    if (
      ts.isNewExpression(node) &&
      /^(Error|RangeError|TypeError|UnsupportedRomError)$/.test(
        node.expression.getText(ast)
      ) &&
      node.arguments?.[0]
    )
      expression(node.arguments[0])
    if (
      ts.isCallExpression(node) &&
      /^(?:window\.)?(?:alert|confirm|prompt|setError|setMessage)$/.test(
        node.expression.getText(ast)
      ) &&
      node.arguments[0]
    )
      expression(node.arguments[0])
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      /\.(textContent|innerText|title)$/.test(node.left.getText(ast))
    )
      expression(node.right)
    if (
      ts.isJsxAttribute(node) &&
      (presentationAttributes.has(node.name.getText(ast)) ||
        (node.name.getText(ast) === 'name' &&
          ts.isJsxAttributes(node.parent) &&
          ['TradeSidePanel', 'BoxNav'].includes(
            node.parent.parent.tagName.getText(ast)
          ))) &&
      node.initializer
    )
      expression(node.initializer)
    if (
      ts.isJsxExpression(node) &&
      !ts.isJsxAttribute(node.parent) &&
      node.expression
    )
      expression(node.expression)
    ts.forEachChild(node, walk)
  }
  walk(ast)
  return violations
}

export function checkFiles(root = 'src') {
  return fs
    .readdirSync(root, { recursive: true })
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !file.endsWith('.d.ts') &&
        !file.endsWith('mockBackend.ts') &&
        !/(^|\/)(vendor|generated)\/|\.(test|spec)\.tsx?$/.test(file)
    )
    .flatMap((file) => {
      const filename = path.join(root, file)
      return findHardcodedCopy(fs.readFileSync(filename, 'utf8'), filename)
    })
}

function catalogKeys(catalog, prefix = '') {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'object'
      ? catalogKeys(value, `${prefix}${key}.`)
      : [`${prefix}${key}`.replace(/_(one|other)$/, '')]
  )
}

/**
 * English keys no source file names. A key counts as used when a string
 * literal spells it (with or without its namespace) or a template literal's
 * static head is its prefix, as with `pokedex:evolutions.${method}`.
 */
export function findUnusedKeys(root = 'src') {
  const literals = new Set()
  const prefixes = []
  for (const file of fs.readdirSync(root, { recursive: true })) {
    if (
      !/\.(ts|tsx)$/.test(file) ||
      /(^|\/)(vendor|generated)\/|\.(test|spec)\.tsx?$|\.d\.ts$/.test(file)
    )
      continue
    const filename = path.join(root, file)
    const ast = ts.createSourceFile(
      filename,
      fs.readFileSync(filename, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    )
    ;(function visit(node) {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
        literals.add(node.text)
      // A bare `namespace:` head names no key; cache keys share that shape.
      else if (
        ts.isTemplateExpression(node) &&
        node.head.text &&
        !/^[\w-]+:$/.test(node.head.text)
      )
        prefixes.push(node.head.text)
      ts.forEachChild(node, visit)
    })(ast)
  }
  const catalogs = path.join(root, 'services/i18n')
  // Follow namespace-qualified i18next references in catalog strings too.
  const keys = []
  for (const namespace of fs.readdirSync(catalogs)) {
    const file = path.join(catalogs, namespace, 'en.json')
    if (!fs.existsSync(file)) continue
    const source = fs.readFileSync(file, 'utf8')
    for (const [, reference] of source.matchAll(/\$t\(([\w-]+:[\w.-]+)\)/g))
      literals.add(reference)
    for (const key of catalogKeys(JSON.parse(source)))
      keys.push({ namespace, key })
  }
  return keys.flatMap(({ namespace, key }) => {
    const full = `${namespace}:${key}`
    const used =
      literals.has(key) ||
      literals.has(full) ||
      prefixes.some(
        (prefix) => key.startsWith(prefix) || full.startsWith(prefix)
      )
    return used ? [] : [full]
  })
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const violations = checkFiles()
  for (const entry of violations)
    console.error(
      `${entry.file}:${entry.line}:${entry.column}: Untranslated UI copy: ${JSON.stringify(entry.text)}`
    )
  const unused = findUnusedKeys()
  for (const key of unused) console.error(`Unused catalog key: ${key}`)
  if (violations.length || unused.length) process.exitCode = 1
  else
    console.log(
      'PASS: JSX copy uses i18n catalogs, and every catalog key is used.'
    )
}
