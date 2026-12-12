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
1. Check `get_local_model_status` when starting a phase; select `qwen2.5-coder:3b`, `qwen3.5:4b`, `qwen3:8b`, or `qwen3.5:9b` based on task complexity and 4GB VRAM limits.
2. Analyze every task and Phase 1–6 checkpoint independently and proactively delegate suitable subtasks (analysis, duplicate detection, helpers, JSON configs/data, boilerplate, tests, performance suggestions, docs, and reviews) to `ask_local_qwen` or `review_code_locally`. Never skip Qwen just because a task is small or wait for the user to ask.
3. **Troubleshoot & Stop-and-Notify on Downtime**: If local Qwen / Ollama is unavailable, attempt to troubleshoot the existing connection; if still unavailable, report clearly instead of silently doing everything with Gemini or claiming Qwen was used.
4. Review, validate, and fix every Qwen output in Gemini before integrating into project files.
5. **Project Safety**: Never let Qwen directly overwrite important project files or execute arbitrary Python/Blender scripts. Preserve existing architecture, Blender MCP (port 9876), and gameplay functionality.
6. **Mandatory Usage Report**: Include the Qwen usage report table (Qwen used?, Model name, Delegated tasks, Qwen output, Gemini review, Integration, Time) at the end of every phase and every Phase 4 migration checkpoint, plus a combined 6-phase summary at project completion.
