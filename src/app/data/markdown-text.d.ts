/** Lets specs import repo docs as text (esbuild "text" loader for .md in angular.json) so doc-vs-code checks need no Node typings. */
declare module '*.md' {
  const content: string;
  export default content;
}
