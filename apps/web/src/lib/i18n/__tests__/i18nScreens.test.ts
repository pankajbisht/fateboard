/**
 * Screens that are translated in full (roadmap "Next (2026-12-05)" item 6): no English string may be written
 * straight into them again. Add a folder or file here with the change that translates it.
 */
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SOURCES = import.meta.glob<string>(
    [
        '/src/components/organisms/page/*.{ts,tsx}',
        '/src/components/organisms/layer/*.{ts,tsx}',
        '/src/components/organisms/appearance/*.{ts,tsx}',
        '/src/components/molecules/color/HarmonyPicker.tsx',
        '/src/components/organisms/{FillShadowPanel,FillColorWheel,FillHarmony,ShadowControls,LayerEffectsSection}.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
);

/** Props and object keys whose value a person reads or a screen reader says. */
const READ =
    /^(title|label|placeholder|aria-label|alt|description|hint|heading|tooltip|message|confirmLabel)$/;
const WORDS = /[A-Za-z]{2}/;

/** String literals an expression can show: itself, either side of `?:`, `??`, `||`, `&&`, or a template. */
const shown = (node: ts.Node): string[] => {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isTemplateExpression(node))
        return [[node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ')];
    if (ts.isParenthesizedExpression(node)) return shown(node.expression);
    if (ts.isConditionalExpression(node))
        return [...shown(node.whenTrue), ...shown(node.whenFalse)];
    if (ts.isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        if (op === ts.SyntaxKind.AmpersandAmpersandToken) return shown(node.right);
        if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken)
            return [...shown(node.left), ...shown(node.right)];
    }
    return [];
};

const englishIn = (path: string, text: string) => {
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const add = (node: ts.Node, strings: string[]) => {
        const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
        for (const s of strings)
            if (WORDS.test(s)) found.push(`${path.split('/').pop()}:${line} ${s.trim()}`);
    };
    const visit = (node: ts.Node) => {
        if (ts.isJsxText(node)) add(node, [node.text]);
        else if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent))
            add(node, shown(node.expression));
        else if (
            ts.isJsxAttribute(node) &&
            READ.test(node.name.getText(file)) &&
            node.initializer
        ) {
            const value = ts.isJsxExpression(node.initializer)
                ? node.initializer.expression
                : node.initializer;
            if (value) add(node, shown(value));
        } else if (
            ts.isPropertyAssignment(node) &&
            READ.test(node.name.getText(file).replace(/['"]/g, ''))
        )
            add(node, shown(node.initializer));
        ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
};

describe('translated screens', () => {
    it('reads the screens it guards', () => {
        expect(Object.keys(SOURCES).length).toBeGreaterThan(15);
    });

    it('has no English written straight into them', () => {
        expect(Object.entries(SOURCES).flatMap(([path, text]) => englishIn(path, text))).toEqual(
            [],
        );
    });
});
