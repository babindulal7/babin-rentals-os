import fs from 'node:fs'
import ts from 'typescript'

const file = '.worktrees/lane-b-card-e3/src/modules/rentals/BookingDetail.tsx'
const content = fs.readFileSync(file, 'utf8')
const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
const program = ts.createProgram([file], {
  noEmit: true,
  jsx: ts.JsxEmit.ReactJSX,
  target: ts.ScriptTarget.ES2022,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
})
const semDiags = program.getSemanticDiagnostics(program.getSourceFile(file))
console.log('Semantic diagnostics count:', semDiags.length)
semDiags.slice(0, 10).forEach(d => {
  if (d.file) {
    const { line, character } = d.file.getLineAndCharacterOfPosition(d.start)
    console.log(`Line ${line + 1}:${character + 1} - ${d.messageText}`)
  }
})
