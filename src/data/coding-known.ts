// The languages the cell may name. A plugin can report any string as a language, so an unknown one,
// which could be a project or file name, is none: the cell then reads "coding". Add a name here to
// show it.
export const knownList =
  'Astro Bash C C# C++ CSS Clojure Dart Docker Elixir Elm Erlang F# Fish Go GraphQL Groovy HCL ' +
  'HTML Haskell Java JavaScript JSON JSX Julia Kotlin Lua Makefile Markdown Nix OCaml Objective-C ' +
  'PHP Perl PowerShell Python R Ruby Rust SCSS SQL Scala Shell Svelte Swift TOML TSX TypeScript ' +
  'Vue XML YAML Zig';

let cached: ReadonlySet<string> | undefined;

// Built lazily so importing coding.ts in client bundles never retains the list as a top-level
// side effect.
export function knownSet(): ReadonlySet<string> {
  cached ??= new Set(knownList.split(' '));
  return cached;
}
