# WildLand Local Qwen Delegation Policy

## Role Split (Gemini + Local Qwen MCP)
- **Use Local Qwen (`local-qwen` MCP tools)** for routine coding tasks to save Gemini tokens:
  - Generating Blender 5.2 Python (`bpy`/`bmesh`) low-poly asset scripts
  - Writing Three.js/JavaScript helper modules, unit tests, and repetitive boilerplate
  - Refactoring small self-contained functions
  - Static code reviews (`review_code_locally`) and explaining errors
- **Keep with Gemini**:
  - Overall WildLand architecture, cross-module game design, complex debugging
  - Reviewing all Qwen outputs before presenting or editing project files
  - Final implementation decisions

## Automatic Delegation Workflow
1. Identify whether the task fits routine code/Blender generation or review.
2. Call `ask_local_qwen` (or `review_code_locally`) directly via MCP — never ask the user to copy prompts manually.
3. Prefer `qwen2.5-coder:3b` or `qwen3.5:4b` (fast 4GB VRAM fit on GTX 1650); use `qwen3:8b` or `qwen3.5:9b` only when needed.
4. Review Qwen's output in Gemini. If incomplete or incorrect, retry once with a refined prompt; otherwise complete or fix it directly.
5. Never automatically execute arbitrary Qwen-generated Python/Blender scripts or allow Qwen to modify project files directly. Inspect and ask the user for approval before writing or running generated code on important project files.
