import type { PhrasingContent, Root } from "mdast";
import type {} from "remark-parse";
import type { Plugin } from "unified";

// Markdown strips paragraph indentation while parsing. Restore it only in prose,
// leaving list markers, quotes, tables and fenced code to the Markdown parser.
export const proseSpacing: Plugin<[], Root> = function () {
  const data = this.data();
  (data.micromarkExtensions ??= []).push({
    disable: { null: ["codeIndented"] },
  });

  return (tree, file) => {
    const lines = String(file).split(/\r\n?|\n/);
    const indent = (line: number) =>
      lines[line - 1]?.match(/^[ \t]+/)?.[0] ?? "";

    function restore(child: PhrasingContent): PhrasingContent {
      if (!child.position) return child;
      let line = child.position.start.line;
      if (child.type === "break")
        return { type: "text", value: "\n" + indent(line + 1) };
      if (child.type === "text") {
        child.value = child.value.replace(
          /\r\n?|\n/g,
          () => "\n" + indent(++line),
        );
      } else if ("children" in child) {
        child.children = child.children.map(restore);
      }
      return child;
    }

    for (const block of tree.children) {
      if (block.type !== "paragraph" || !block.position) continue;
      block.children = block.children.map(restore);
      const prefix = indent(block.position.start.line);
      if (prefix) block.children.unshift({ type: "text", value: prefix });
    }
  };
};
