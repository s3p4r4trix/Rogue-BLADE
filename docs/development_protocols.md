# Engineering Protocols & Guidelines: Rogue:BLADE

This document outlines coding standards and protocols for handling file complexity and modularization.

## 1. Monolithic File Refactoring Guidelines

To maintain code readability and keep the project maintainable, large or highly complex source files must be refactored into smaller, cohesive units.

### A. Trigger Criteria
A file must be prioritized for refactoring when both of the following conditions are met:
1.  **Single Responsibility Principle (SRP) Violation**: The class, service, or module handles multiple distinct concerns (e.g., mixing UI command inputs, physics mechanics, collision detection, and projectile updates in a single loop).
2.  **Size Threshold**: The file length exceeds **500 lines**.

### B. Architectural Pattern: The Orchestrator
When refactoring a monolithic class or service, default to the **Orchestrator Pattern**:
*   The original class/service remains as a thin orchestrator or coordinator.
*   The complex sub-tasks are delegated to dedicated, single-purpose sub-services.
*   The orchestrator injects these sub-services and coordinates the step-by-step pipeline.

### C. File Location & Naming Conventions
*   **Location**: Sub-services must be located in the same directory as the orchestrator to keep related logical domains cohesive.
*   **Naming**: Name the sub-services clearly, suffixed by their specific concern (e.g., `combat-engine.service.ts` delegates to `collision-resolver.service.ts` and `projectile-manager.service.ts` in `src/app/services/`).

---

## 2. Code Standards

*   **JSDoc Documentation**: Every method and complex logic block must have JSDoc comments explaining the **WHY** (design rationale, mathematical logic), not just the **WHAT**.
*   **Descriptive Naming**: Do not use short or ambiguous variable names. Use descriptive, meaningful, and self-documenting names.
*   **Language**: All text, comments, variable names, and documentation must be in English.
