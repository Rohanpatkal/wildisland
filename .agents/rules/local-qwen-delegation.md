# WildLand Local Qwen Delegation Policy

## Role Split (Gemini + Local Qwen MCP)
- **Proactively Use Local Qwen (`local-qwen` MCP tools)** for small and repetitive tasks to minimize Gemini token usage:
  - Small, self-contained helper functions and small refactors
  - JSON config schemas and static data definitions (`config/*.json`, `data/*.json`)
  - Duplicate-code detection and static code reviews (`review_code_locally`)
  - Documentation, JSDoc comments, and concise architecture notes
  - Basic unit/regression test cases and code explanations
  - Generating Blender 5.2 Python (`bpy`/`bmesh`) low-poly asset scripts
- **Keep with Gemini**:
  - Task analysis, decomposition, and deciding what to delegate safely
  - Overall WildLand architecture, cross-module game design, and complex debugging
  - Reviewing all Qwen outputs, testing, and final project integration

## Automatic Delegation & Safety Rules
1. Analyze every task independently and proactively delegate suitable small/repetitive parts to `ask_local_qwen` or `review_code_locally` without waiting for the user to ask.
2. Prefer `qwen2.5-coder:3b` or `qwen3.5:4b` (fast 4GB VRAM fit on GTX 1650); use `qwen3:8b` or `qwen3.5:9b` only when needed.
3. **Stop-and-Notify on Downtime**: If local Qwen / Ollama is unavailable, immediately inform the user instead of silently doing everything with Gemini.
4. Review every Qwen output in Gemini. If incomplete or incorrect, retry once with a refined prompt; otherwise fix or complete it directly.
5. **Project Safety**: Never let Qwen directly modify important project files or automatically execute Qwen-generated Python/Blender scripts. Preserve existing architecture and gameplay functionality; inspect and confirm before applying changes.
